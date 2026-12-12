import { ApiError, sendJson, type FetchFn, type HttpMethod } from '~/infrastructure/http/request';
import { toStoredSession, type SessionStore, type StoredSession } from '~/infrastructure/session/SessionStore';
import type { SessionTokens } from '~/types/platform';

/**
 * The platform's API (root docs/29 §4.2), with the session's tokens.
 *
 * - Every authenticated call carries the access token, read from the store
 *   when it is sent.
 * - An access token about to expire is refreshed first, which saves a
 *   round trip that would only answer 401.
 * - A 401 is answered by refreshing once and repeating the call once. A
 *   request never refreshes twice: if the fresh token is refused too, the
 *   session is over and the person is signed out.
 * - The refresh token is rotated on every use, and reusing an old one
 *   revokes the whole chain (theft detection). So the NEW refresh token is
 *   stored every time, and refreshes are serialised: within a tab by
 *   sharing one in-flight refresh, across tabs by `lock` (the Web Locks
 *   API). Inside the lock the store is read again: when another tab has
 *   already rotated the token, its result is used instead of spending the
 *   old token a second time.
 * - Only the platform's refusal of the refresh token ends the session. A
 *   network failure while refreshing keeps it, so a phone going through a
 *   tunnel does not sign anyone out.
 */
export interface PlatformClientOptions {
  baseUrl: string;
  store: SessionStore;
  fetch?: FetchFn;
  now?: () => number;
  /** Runs `fn` while no other tab is refreshing. Defaults to running it at once. */
  lock?: <T>(fn: () => Promise<T>) => Promise<T>;
  /** Called once the session is gone for good (refused refresh, or a fresh token refused). */
  onSessionLost?: () => void;
  /** The UI language, sent as Accept-Language. */
  locale?: () => string | null;
}

export interface PlatformRequest {
  body?: unknown;
  /** Public endpoints send no token. Default true. */
  auth?: boolean;
  headers?: Record<string, string>;
}

/** Refresh this long before the access token expires. */
export const REFRESH_MARGIN_MS = 30_000;

type RefreshOutcome = 'ok' | 'lost' | 'error';

export class PlatformClient {
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;
  private readonly lock: <T>(fn: () => Promise<T>) => Promise<T>;
  private inflight: Promise<RefreshOutcome> | null = null;

  constructor(private readonly options: PlatformClientOptions) {
    this.fetchFn = options.fetch ?? ((...args) => fetch(...args));
    this.now = options.now ?? (() => Date.now());
    this.lock = options.lock ?? (fn => fn());
  }

  get store(): SessionStore {
    return this.options.store;
  }

  get<T>(path: string, request: PlatformRequest = {}): Promise<T> {
    return this.request<T>('GET', path, request);
  }

  post<T>(path: string, body?: unknown, request: PlatformRequest = {}): Promise<T> {
    return this.request<T>('POST', path, { ...request, body });
  }

  patch<T>(path: string, body?: unknown, request: PlatformRequest = {}): Promise<T> {
    return this.request<T>('PATCH', path, { ...request, body });
  }

  async request<T>(method: HttpMethod, path: string, request: PlatformRequest = {}): Promise<T> {
    if (request.auth === false) return this.send<T>(method, path, request, null);

    let session = this.store.read();
    if (!session) throw new ApiError('Not signed in.', 401, 'unauthenticated');

    let refreshed = false;
    if (session.expiresAt - REFRESH_MARGIN_MS <= this.now()) {
      session = await this.refreshOrLose(session, null);
      refreshed = true;
    }

    try {
      return await this.send<T>(method, path, request, session.accessToken);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e;
      if (refreshed) {
        this.lose();
        throw e;
      }
      session = await this.refreshOrLose(session, e);
    }

    try {
      return await this.send<T>(method, path, request, session.accessToken);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) this.lose();
      throw e;
    }
  }

  /** Stores a session the platform just issued (verify, login). */
  startSession(tokens: SessionTokens): StoredSession {
    const session = toStoredSession(tokens, this.now(), this.store.read()?.account ?? null);
    this.store.write(session);
    return session;
  }

  /** Forgets the session locally, without calling anyone. */
  endSession(): void {
    this.store.clear();
  }

  /**
   * Refreshes, and answers the session to use. A refused refresh signs the
   * person out and throws `cause` (or a 401); a network failure throws
   * without signing out.
   */
  private async refreshOrLose(session: StoredSession, cause: ApiError | null): Promise<StoredSession> {
    const outcome = await this.refresh(session.refreshToken);
    const fresh = this.store.read();
    if (outcome === 'ok' && fresh) return fresh;
    if (outcome === 'error') throw cause ?? new ApiError('Network error.', 0, 'network');
    this.lose();
    throw cause ?? new ApiError('Session expired.', 401, 'session_expired');
  }

  private refresh(used: string): Promise<RefreshOutcome> {
    if (this.inflight) return this.inflight;
    this.inflight = this.lock(async (): Promise<RefreshOutcome> => {
      const current = this.store.read();
      if (!current) return 'lost';
      // Someone (another tab, or a call that finished first) already
      // rotated it: what is stored now is newer than what was refused.
      if (current.refreshToken !== used) return 'ok';
      try {
        const tokens = await this.send<SessionTokens>('POST', '/v1/auth/refresh', { body: { refresh_token: used } }, null);
        this.store.write(toStoredSession(tokens, this.now(), current.account));
        return 'ok';
      } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) return 'lost';
        return 'error';
      }
    }).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private lose(): void {
    this.store.clear();
    this.options.onSessionLost?.();
  }

  private send<T>(method: HttpMethod, path: string, request: PlatformRequest, token: string | null): Promise<T> {
    const locale = this.options.locale?.();
    return sendJson<T>(this.fetchFn, {
      method,
      url: `${this.options.baseUrl.replace(/\/+$/, '')}${path}`,
      body: request.body,
      token,
      headers: { ...(locale ? { 'Accept-Language': locale } : {}), ...request.headers },
    });
  }
}
