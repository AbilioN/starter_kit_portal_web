import { ApiError, sendForBlob, sendJson, unwrapEnvelope, withTenantQuery, type FetchFn, type HttpMethod } from '~/infrastructure/http/request';
import type { PortalToken } from '~/types/platform';

/**
 * A business's portal API, on its own CRM (root docs/29 §3.1, §5.7).
 *
 * The platform mints a portal token per business (`POST
 * /v1/businesses/{tenant}/portal-token`, 15 minutes), together with the
 * address to call. Tokens are cached per business until shortly before they
 * expire. A CRM 401 means the token is no longer accepted (expired early,
 * keys rotated): it is minted again once and the call repeated once.
 *
 * A 403 `not_a_client` is not retried. For a client it means access to
 * that business has ended; for a prospect (root docs/32 §5.1) it means the
 * screen is only for clients. The screen says which.
 */
export interface PortalClientOptions {
  /** Asks the platform for a token (goes through the session's own refresh). */
  mint: (tenant: string) => Promise<PortalToken>;
  fetch?: FetchFn;
  now?: () => number;
  /** Append ?tenant=<subdomain> to URLs whose host has no tenant subdomain. */
  localTenantQuery: boolean;
  locale?: () => string | null;
}

export interface CachedPortalToken {
  token: string;
  apiBaseUrl: string;
  tenant: string;
  expiresAt: number;
}

/** Use a token only while it has at least this long to live. */
export const PORTAL_TOKEN_MARGIN_MS = 30_000;

export class PortalClient {
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;
  private readonly cache = new Map<string, CachedPortalToken>();
  private readonly minting = new Map<string, Promise<CachedPortalToken>>();

  constructor(private readonly options: PortalClientOptions) {
    this.fetchFn = options.fetch ?? ((...args) => fetch(...args));
    this.now = options.now ?? (() => Date.now());
  }

  /** A usable token for this business, minted when there is none or it is about to expire. */
  async token(tenant: string, force = false): Promise<CachedPortalToken> {
    const cached = this.cache.get(tenant);
    if (!force && cached && cached.expiresAt - PORTAL_TOKEN_MARGIN_MS > this.now()) return cached;

    const pending = this.minting.get(tenant);
    if (pending) return pending;

    const minted = this.options.mint(tenant)
      .then((answer): CachedPortalToken => {
        const entry: CachedPortalToken = {
          token: answer.token,
          apiBaseUrl: answer.api_base_url.replace(/\/+$/, ''),
          tenant: answer.tenant || tenant,
          expiresAt: this.now() + Math.max(0, Number(answer.expires_in ?? 0)) * 1000,
        };
        this.cache.set(tenant, entry);
        return entry;
      })
      .finally(() => this.minting.delete(tenant));
    this.minting.set(tenant, minted);
    return minted;
  }

  /** Drops every cached token: on sign-out, so the next person starts clean. */
  forgetAll(): void {
    this.cache.clear();
  }

  forget(tenant: string): void {
    this.cache.delete(tenant);
  }

  get<T>(tenant: string, path: string): Promise<T> {
    return this.request<T>(tenant, 'GET', path);
  }

  post<T>(tenant: string, path: string, body?: unknown): Promise<T> {
    return this.request<T>(tenant, 'POST', path, body);
  }

  put<T>(tenant: string, path: string, body?: unknown): Promise<T> {
    return this.request<T>(tenant, 'PUT', path, body);
  }

  patch<T>(tenant: string, path: string, body?: unknown): Promise<T> {
    return this.request<T>(tenant, 'PATCH', path, body);
  }

  delete<T>(tenant: string, path: string): Promise<T> {
    return this.request<T>(tenant, 'DELETE', path);
  }

  request<T>(tenant: string, method: HttpMethod, path: string, body?: unknown): Promise<T> {
    return this.withToken(tenant, token => this.send<T>(token, method, path, body));
  }

  /**
   * A file from the portal API (a proposal's PDF, root docs/32 §5.2), with
   * the portal token, as bytes. The screens open it from memory: the raw
   * address needs the token, so a plain link to it would be refused.
   */
  blob(tenant: string, path: string, accept = 'application/pdf'): Promise<Blob> {
    return this.withToken(tenant, token => sendForBlob(this.fetchFn, {
      url: this.url(token, path),
      token: token.token,
      accept,
      headers: this.languageHeader(),
    }));
  }

  /** Runs a call with the business's token; a CRM 401 mints again once and repeats it once. */
  private async withToken<T>(tenant: string, call: (token: CachedPortalToken) => Promise<T>): Promise<T> {
    let token = await this.token(tenant);
    try {
      return await call(token);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e;
      this.cache.delete(tenant);
      token = await this.token(tenant, true);
    }
    return call(token);
  }

  /**
   * A public CRM endpoint of this business, outside the portal API, such as
   * `/tenant/theme`. Its address is derived from the portal API's
   * (`…/api/portal/v1` → `…/api`); no token is sent.
   */
  async publicGet<T>(tenant: string, path: string): Promise<T> {
    const token = await this.token(tenant);
    const root = token.apiBaseUrl.replace(/\/portal\/v1$/, '');
    const answer = await sendJson<unknown>(this.fetchFn, {
      method: 'GET',
      url: withTenantQuery(`${root}${path}`, token.tenant, this.options.localTenantQuery),
    });
    return unwrapEnvelope<T>(answer);
  }

  url(token: CachedPortalToken, path: string): string {
    return withTenantQuery(`${token.apiBaseUrl}${path}`, token.tenant, this.options.localTenantQuery);
  }

  private languageHeader(): Record<string, string> {
    const locale = this.options.locale?.();
    return locale ? { 'Accept-Language': locale } : {};
  }

  private async send<T>(token: CachedPortalToken, method: HttpMethod, path: string, body?: unknown): Promise<T> {
    const answer = await sendJson<unknown>(this.fetchFn, {
      method,
      url: this.url(token, path),
      body,
      token: token.token,
      headers: this.languageHeader(),
    });
    return unwrapEnvelope<T>(answer);
  }
}
