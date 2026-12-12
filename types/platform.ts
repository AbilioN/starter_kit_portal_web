/**
 * The platform's API as a client sees it (root docs/29 §4.2): the person's
 * account, the directory of businesses, their links and invitations.
 */

export const LOCALES = ['en', 'pt', 'es', 'fr'] as const;
export type Locale = typeof LOCALES[number];

export interface Account {
  id: string;
  name: string;
  email: string;
  email_verified: boolean;
  locale: Locale;
}

/** What `verify`, `login` and `refresh` answer. */
export interface SessionTokens {
  access_token: string;
  refresh_token: string;
  /** Seconds the access token lives. */
  expires_in: number;
  account?: Account;
}

/** A listed business, as the directory shows it. */
export interface DirectoryBusiness {
  tenant: string;
  name: string;
  kind: string | null;
  description: string | null;
  city: string | null;
  logo_url: string | null;
  primary_color: string | null;
}

export interface DirectoryPage {
  data: DirectoryBusiness[];
  meta: { page: number; per_page: number; total: number };
}

export type LinkLevel = 'interested' | 'client' | 'ended';

export interface Link {
  tenant: string;
  level: LinkLevel;
  contact_ref?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** One of the person's businesses (`GET /v1/businesses`). */
export interface MyBusiness {
  tenant: string;
  level: LinkLevel;
  business: Partial<DirectoryBusiness> & { name: string };
  /**
   * Present when the business's portal opens for this person: at `client`,
   * and since root docs/32 §5.1 at `interested` too (prospect mode: only
   * the proposals). Never at `ended`.
   */
  portal: { api_base_url: string; tenant: string } | null;
}

export interface PortalToken {
  token: string;
  expires_in: number;
  api_base_url: string;
  tenant: string;
}

export interface Invitation {
  business: { name: string; logo_url: string | null; primary_color: string | null };
  email: string;
  name: string | null;
  expired: boolean;
  accepted: boolean;
}

/** The kinds a business picks from (docs/29 §5.6); any other text is shown as written. */
export const KNOWN_KINDS = ['weddings', 'corporate_events', 'concerts', 'venues', 'other'] as const;
