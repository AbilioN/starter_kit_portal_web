import type { PlatformClient } from '~/infrastructure/http/PlatformClient';
import type {
  Account, DirectoryBusiness, DirectoryPage, Invitation, Link, Locale, MyBusiness, PortalToken, SessionTokens,
} from '~/types/platform';

/**
 * The platform's endpoints (root docs/29 §4.2), one method each. Paths and
 * bodies live here; tokens, retries and errors live in PlatformClient.
 */

const seg = (value: string) => encodeURIComponent(value);

export class AuthRepository {
  constructor(private readonly http: PlatformClient) {}

  register(body: { name: string; email: string; password: string; locale?: Locale }) {
    return this.http.post<{ account: Account }>('/v1/auth/register', body, { auth: false });
  }

  verify(email: string, code: string) {
    return this.http.post<SessionTokens>('/v1/auth/verify', { email, code }, { auth: false });
  }

  resend(email: string) {
    return this.http.post<void>('/v1/auth/resend', { email }, { auth: false });
  }

  login(email: string, password: string) {
    return this.http.post<SessionTokens>('/v1/auth/login', { email, password }, { auth: false });
  }

  logout(refreshToken: string) {
    return this.http.post<void>('/v1/auth/logout', { refresh_token: refreshToken });
  }

  forgot(email: string) {
    return this.http.post<void>('/v1/auth/forgot', { email }, { auth: false });
  }

  reset(email: string, code: string, password: string) {
    return this.http.post<void>('/v1/auth/reset', { email, code, password }, { auth: false });
  }
}

export class AccountRepository {
  constructor(private readonly http: PlatformClient) {}

  me() {
    return this.http.get<Account | { account: Account }>('/v1/me');
  }

  update(body: { name?: string; locale?: Locale }) {
    return this.http.patch<Account | { account: Account }>('/v1/me', body);
  }
}

export class DirectoryRepository {
  constructor(private readonly http: PlatformClient) {}

  list(params: { q?: string; kind?: string; page?: number }) {
    const query = new URLSearchParams();
    if (params.q) query.set('q', params.q);
    if (params.kind) query.set('kind', params.kind);
    if (params.page && params.page > 1) query.set('page', String(params.page));
    const qs = query.toString();
    return this.http.get<DirectoryPage>(`/v1/directory${qs ? `?${qs}` : ''}`, { auth: false });
  }

  get(tenant: string) {
    return this.http.get<DirectoryBusiness | { data: DirectoryBusiness }>(`/v1/directory/${seg(tenant)}`, { auth: false });
  }

  inquire(tenant: string, body: { message: string; phone?: string }, idempotencyKey: string) {
    return this.http.post<{ link: Link }>(`/v1/directory/${seg(tenant)}/inquiries`, body, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }
}

export class BusinessRepository {
  constructor(private readonly http: PlatformClient) {}

  list() {
    return this.http.get<MyBusiness[] | { data: MyBusiness[] }>('/v1/businesses');
  }

  portalToken(tenant: string) {
    return this.http.post<PortalToken>(`/v1/businesses/${seg(tenant)}/portal-token`);
  }
}

export class InvitationRepository {
  constructor(private readonly http: PlatformClient) {}

  get(token: string) {
    return this.http.get<Invitation>(`/v1/invitations/${seg(token)}`, { auth: false });
  }

  accept(token: string) {
    return this.http.post<{ link: Link }>(`/v1/invitations/${seg(token)}/accept`);
  }
}
