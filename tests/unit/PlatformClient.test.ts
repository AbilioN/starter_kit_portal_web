import { describe, expect, it, vi } from 'vitest';
import { PlatformClient, REFRESH_MARGIN_MS } from '~/infrastructure/http/PlatformClient';
import { ApiError } from '~/infrastructure/http/request';
import { MemorySessionStore, type StoredSession } from '~/infrastructure/session/SessionStore';
import { fakeFetch, type Responder } from './fakeFetch';

const NOW = 1_800_000_000_000;

const session = (over: Partial<StoredSession> = {}): StoredSession => ({
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  expiresAt: NOW + 15 * 60_000,
  account: { id: 'acc_1', name: 'Ana', email: 'ana@example.test', email_verified: true, locale: 'en' },
  ...over,
});

const build = (respond: Responder, stored: StoredSession | null = session()) => {
  const store = new MemorySessionStore();
  if (stored) store.write(stored);
  const { fetch, calls } = fakeFetch(respond);
  const lost = vi.fn();
  const client = new PlatformClient({ baseUrl: 'http://platform.test', store, fetch, now: () => NOW, onSessionLost: lost });
  return { client, store, calls, lost };
};

const bearer = (call: { headers: Record<string, string> }) => call.headers.Authorization;

describe('PlatformClient', () => {
  it('sends the stored access token', async () => {
    const { client, calls } = build(() => ({ status: 200, body: { ok: true } }));
    await client.get('/v1/me');
    expect(bearer(calls[0]!)).toBe('Bearer access-1');
  });

  it('refreshes once on a 401, stores the rotated refresh token, and repeats the call', async () => {
    const { client, store, calls, lost } = build((call) => {
      if (call.url.endsWith('/v1/auth/refresh')) {
        return { status: 200, body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 900 } };
      }
      return bearer(call) === 'Bearer access-2' ? { status: 200, body: { name: 'Ana' } } : { status: 401, body: { message: 'expired', code: 'token_expired' } };
    });

    await expect(client.get('/v1/me')).resolves.toEqual({ name: 'Ana' });

    expect(calls.map(c => c.url.replace('http://platform.test', ''))).toEqual(['/v1/me', '/v1/auth/refresh', '/v1/me']);
    expect(calls[1]!.body).toEqual({ refresh_token: 'refresh-1' });
    expect(store.read()).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2', expiresAt: NOW + 900_000 });
    // The account survives a refresh that does not repeat it.
    expect(store.read()?.account?.name).toBe('Ana');
    expect(lost).not.toHaveBeenCalled();
  });

  it('signs out when the refresh token is refused', async () => {
    const { client, store, lost } = build((call) => (call.url.endsWith('/v1/auth/refresh')
      ? { status: 401, body: { message: 'revoked', code: 'invalid_refresh_token' } }
      : { status: 401, body: { message: 'expired' } }));

    await expect(client.get('/v1/me')).rejects.toBeInstanceOf(ApiError);
    expect(store.read()).toBeNull();
    expect(lost).toHaveBeenCalledOnce();
  });

  it('never refreshes twice for one call: a fresh token refused too ends the session', async () => {
    const { client, store, calls, lost } = build((call) => (call.url.endsWith('/v1/auth/refresh')
      ? { status: 200, body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 900 } }
      : { status: 401, body: { message: 'no' } }));

    await expect(client.get('/v1/me')).rejects.toMatchObject({ status: 401 });
    expect(calls.filter(c => c.url.endsWith('/v1/auth/refresh'))).toHaveLength(1);
    expect(store.read()).toBeNull();
    expect(lost).toHaveBeenCalledOnce();
  });

  it('keeps the session when the refresh fails for lack of a network', async () => {
    const store = new MemorySessionStore();
    store.write(session());
    const lost = vi.fn();
    const client = new PlatformClient({
      baseUrl: 'http://platform.test',
      store,
      now: () => NOW,
      onSessionLost: lost,
      fetch: async (input) => {
        if (String(input).endsWith('/v1/auth/refresh')) throw new TypeError('Failed to fetch');
        return new Response(JSON.stringify({ message: 'expired' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      },
    });

    await expect(client.get('/v1/me')).rejects.toMatchObject({ status: 401 });
    expect(store.read()?.refreshToken).toBe('refresh-1');
    expect(lost).not.toHaveBeenCalled();
  });

  it('shares one refresh between calls that fail at the same time', async () => {
    let refreshes = 0;
    const { client, calls } = build(async (call) => {
      if (call.url.endsWith('/v1/auth/refresh')) {
        refreshes++;
        await new Promise(resolve => setTimeout(resolve, 5));
        return { status: 200, body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 900 } };
      }
      return bearer(call) === 'Bearer access-2' ? { status: 200, body: {} } : { status: 401, body: {} };
    });

    await Promise.all([client.get('/v1/me'), client.get('/v1/businesses'), client.get('/v1/me')]);
    expect(refreshes).toBe(1);
    expect(calls.filter(c => c.url.endsWith('/v1/auth/refresh'))[0]!.body).toEqual({ refresh_token: 'refresh-1' });
  });

  it('uses what another tab already rotated instead of spending the old refresh token again', async () => {
    const store = new MemorySessionStore();
    store.write(session());
    const { fetch, calls } = fakeFetch((call) => {
      if (call.url.endsWith('/v1/auth/refresh')) return { status: 409, body: { message: 'reused' } };
      if (bearer(call) === 'Bearer access-1') {
        // Meanwhile, another tab refreshed and stored a newer pair.
        store.write(session({ accessToken: 'access-9', refreshToken: 'refresh-9' }));
        return { status: 401, body: {} };
      }
      return { status: 200, body: { ok: true } };
    });
    const lost = vi.fn();
    const client = new PlatformClient({ baseUrl: 'http://platform.test', store, fetch, now: () => NOW, onSessionLost: lost });

    await expect(client.get('/v1/me')).resolves.toEqual({ ok: true });
    expect(calls.some(c => c.url.endsWith('/v1/auth/refresh'))).toBe(false);
    expect(bearer(calls[1]!)).toBe('Bearer access-9');
    expect(lost).not.toHaveBeenCalled();
  });

  it('refreshes ahead of time when the access token is about to expire', async () => {
    const { client, calls } = build((call) => (call.url.endsWith('/v1/auth/refresh')
      ? { status: 200, body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 900 } }
      : { status: 200, body: {} }), session({ expiresAt: NOW + REFRESH_MARGIN_MS - 1 }));

    await client.get('/v1/me');
    expect(calls.map(c => c.url.replace('http://platform.test', ''))).toEqual(['/v1/auth/refresh', '/v1/me']);
    expect(bearer(calls[1]!)).toBe('Bearer access-2');
  });

  it('runs the refresh inside the cross-tab lock', async () => {
    const store = new MemorySessionStore();
    store.write(session());
    const order: string[] = [];
    const { fetch } = fakeFetch((call) => {
      if (call.url.endsWith('/v1/auth/refresh')) {
        order.push('refresh');
        return { status: 200, body: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 900 } };
      }
      return bearer(call) === 'Bearer access-2' ? { status: 200, body: {} } : { status: 401, body: {} };
    });
    const client = new PlatformClient({
      baseUrl: 'http://platform.test',
      store,
      fetch,
      now: () => NOW,
      lock: async (fn) => {
        order.push('lock');
        const result = await fn();
        order.push('unlock');
        return result;
      },
    });

    await client.get('/v1/me');
    expect(order).toEqual(['lock', 'refresh', 'unlock']);
  });

  it('sends no token to public endpoints, and refuses an authenticated call without a session', async () => {
    const { client, calls } = build(() => ({ status: 200, body: { data: [], meta: { page: 1, per_page: 20, total: 0 } } }), null);
    await client.get('/v1/directory', { auth: false });
    expect(bearer(calls[0]!)).toBeUndefined();
    await expect(client.get('/v1/me')).rejects.toMatchObject({ status: 401, code: 'unauthenticated' });
  });

  it('keeps the code and the data of a refusal', async () => {
    const { client } = build(() => ({ status: 403, body: { message: 'Verify first', code: 'email_not_verified' } }));
    await expect(client.post('/v1/directory/a/inquiries', { message: 'hi' })).rejects.toMatchObject({
      status: 403,
      code: 'email_not_verified',
      message: 'Verify first',
    });
  });
});
