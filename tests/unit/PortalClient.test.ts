import { describe, expect, it, vi } from 'vitest';
import { PORTAL_TOKEN_MARGIN_MS, PortalClient } from '~/infrastructure/http/PortalClient';
import { unwrapEnvelope, withTenantQuery } from '~/infrastructure/http/request';
import type { PortalToken } from '~/types/platform';
import { fakeFetch, type Responder } from './fakeFetch';

const NOW = 1_800_000_000_000;

const build = (respond: Responder, opts: { now?: () => number; localTenantQuery?: boolean; locale?: () => string | null } = {}) => {
  let n = 0;
  const mint = vi.fn(async (tenant: string): Promise<PortalToken> => {
    n++;
    return { token: `portal-${tenant}-${n}`, expires_in: 900, api_base_url: 'http://localhost:8006/api/portal/v1', tenant };
  });
  const { fetch, calls } = fakeFetch(respond);
  const client = new PortalClient({ mint, fetch, now: opts.now ?? (() => NOW), localTenantQuery: opts.localTenantQuery ?? true, locale: opts.locale });
  return { client, mint, calls };
};

describe('PortalClient', () => {
  it('mints a token per business, calls the CRM with it, and unwraps the CRM envelope', async () => {
    const { client, mint, calls } = build(() => ({ status: 200, body: { success: true, data: { name: 'Ana' } } }));

    await expect(client.get('tenant-a', '/me')).resolves.toEqual({ name: 'Ana' });
    expect(mint).toHaveBeenCalledWith('tenant-a');
    expect(calls[0]!.url).toBe('http://localhost:8006/api/portal/v1/me?tenant=tenant-a');
    expect(calls[0]!.headers.Authorization).toBe('Bearer portal-tenant-a-1');
  });

  it('sends the language chosen in the app as Accept-Language, read at each call (docs/31 §2.3)', async () => {
    let language = 'pt';
    const { client, calls } = build(() => ({ status: 200, body: [] }), { locale: () => language });

    await client.get('tenant-a', '/events');
    language = 'fr';
    await client.put('tenant-a', '/events/e1/menu', { base_version: 1 });
    await client.post('tenant-a', '/events/e1/charges/c1/pay', { simulate: 'decline' });

    expect(calls.map(c => c.headers['Accept-Language'])).toEqual(['pt', 'fr', 'fr']);
  });

  it('reuses a cached token until shortly before it expires', async () => {
    let now = NOW;
    const { client, mint } = build(() => ({ status: 200, body: [] }), { now: () => now });

    await client.get('tenant-a', '/events');
    await client.get('tenant-a', '/events');
    expect(mint).toHaveBeenCalledTimes(1);

    now = NOW + 900_000 - PORTAL_TOKEN_MARGIN_MS + 1;
    await client.get('tenant-a', '/events');
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it('keeps one token per business', async () => {
    const { client, mint, calls } = build(() => ({ status: 200, body: [] }));
    await client.get('tenant-a', '/events');
    await client.get('tenant-b', '/events');
    expect(mint).toHaveBeenCalledTimes(2);
    expect(calls[1]!.headers.Authorization).toBe('Bearer portal-tenant-b-2');
    expect(calls[1]!.url).toContain('tenant=tenant-b');
  });

  it('mints again once on a CRM 401 and repeats the call once', async () => {
    const { client, mint, calls } = build(call => (call.headers.Authorization === 'Bearer portal-tenant-a-1'
      ? { status: 401, body: { message: 'expired', code: 'token_expired' } }
      : { status: 200, body: { success: true, data: [] } }));

    await expect(client.get('tenant-a', '/events')).resolves.toEqual([]);
    expect(mint).toHaveBeenCalledTimes(2);
    expect(calls).toHaveLength(2);
  });

  it('gives up after one re-mint', async () => {
    const { client, mint, calls } = build(() => ({ status: 401, body: { message: 'no', code: 'wrong_tenant' } }));
    await expect(client.get('tenant-a', '/events')).rejects.toMatchObject({ status: 401, code: 'wrong_tenant' });
    expect(mint).toHaveBeenCalledTimes(2);
    expect(calls).toHaveLength(2);
  });

  it('does not retry a 403: access to the business has ended', async () => {
    const { client, mint } = build(() => ({ status: 403, body: { message: 'Not a client', code: 'not_a_client' } }));
    await expect(client.get('tenant-a', '/me')).rejects.toMatchObject({ status: 403, code: 'not_a_client' });
    expect(mint).toHaveBeenCalledTimes(1);
  });

  it('mints once for calls made at the same time', async () => {
    const { client, mint } = build(() => ({ status: 200, body: [] }));
    await Promise.all([client.get('tenant-a', '/home'), client.get('tenant-a', '/events'), client.get('tenant-a', '/me')]);
    expect(mint).toHaveBeenCalledTimes(1);
  });

  it('forgets every token on sign-out', async () => {
    const { client, mint } = build(() => ({ status: 200, body: [] }));
    await client.get('tenant-a', '/events');
    client.forgetAll();
    await client.get('tenant-a', '/events');
    expect(mint).toHaveBeenCalledTimes(2);
  });

  it('reads the public theme beside the portal API, without a token', async () => {
    const { client, calls } = build(() => ({ status: 200, body: { success: true, data: { primary_color: '#AA0000' } } }));
    await expect(client.publicGet('tenant-a', '/tenant/theme')).resolves.toEqual({ primary_color: '#AA0000' });
    expect(calls[0]!.url).toBe('http://localhost:8006/api/tenant/theme?tenant=tenant-a');
    expect(calls[0]!.headers.Authorization).toBeUndefined();
  });

  it('fetches a file as bytes with the portal token, and re-mints once on a 401 (root docs/32 §5.2)', async () => {
    const mint = vi.fn(async (tenant: string): Promise<PortalToken> => ({
      token: `portal-${tenant}-${mint.mock.calls.length}`, expires_in: 900, api_base_url: 'http://localhost:8006/api/portal/v1', tenant,
    }));
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = { ...(init?.headers as Record<string, string>) };
      seen.push({ url: String(input), headers });
      if (headers.Authorization === 'Bearer portal-tenant-b-1') {
        return new Response(JSON.stringify({ message: 'expired', code: 'token_expired' }), { status: 401 });
      }
      return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), { status: 200, headers: { 'Content-Type': 'application/pdf' } });
    }) as typeof fetch;
    const client = new PortalClient({ mint, fetch: fetchFn, now: () => NOW, localTenantQuery: true, locale: () => 'pt' });

    const blob = await client.blob('tenant-b', '/proposals/p1/pdf');
    expect(new TextDecoder().decode(await blob.arrayBuffer())).toBe('%PDF');
    expect(blob.type).toBe('application/pdf');
    expect(mint).toHaveBeenCalledTimes(2);
    expect(seen.map(s => s.headers.Authorization)).toEqual(['Bearer portal-tenant-b-1', 'Bearer portal-tenant-b-2']);
    expect(seen[1]!.url).toBe('http://localhost:8006/api/portal/v1/proposals/p1/pdf?tenant=tenant-b');
    expect(seen[1]!.headers.Accept).toContain('application/pdf');
    expect(seen[1]!.headers['Accept-Language']).toBe('pt');
  });

  it('reads a refused file as a refusal with its code', async () => {
    const { client } = build(() => ({ status: 403, body: { message: 'Not a client', code: 'not_a_client' } }));
    await expect(client.blob('tenant-a', '/proposals/p1/signed-pdf')).rejects.toMatchObject({ status: 403, code: 'not_a_client' });
  });
});

describe('withTenantQuery', () => {
  it('appends the tenant once, and never when the host names it', () => {
    expect(withTenantQuery('http://localhost:8006/api/portal/v1/me', 'a', true)).toBe('http://localhost:8006/api/portal/v1/me?tenant=a');
    expect(withTenantQuery('http://localhost:8006/x?tenant=a', 'a', true)).toBe('http://localhost:8006/x?tenant=a');
    expect(withTenantQuery('https://a.crm.example/api/portal/v1/me', 'a', true)).toBe('https://a.crm.example/api/portal/v1/me');
    expect(withTenantQuery('http://localhost:8006/x', 'a', false)).toBe('http://localhost:8006/x');
  });
});

describe('unwrapEnvelope', () => {
  it('takes data out of the CRM envelope and leaves anything else alone', () => {
    expect(unwrapEnvelope({ success: true, data: [1] })).toEqual([1]);
    expect(unwrapEnvelope({ data: { a: 1 } })).toEqual({ a: 1 });
    expect(unwrapEnvelope({ data: [], meta: { total: 0 } })).toEqual({ data: [], meta: { total: 0 } });
    expect(unwrapEnvelope([1, 2])).toEqual([1, 2]);
  });
});
