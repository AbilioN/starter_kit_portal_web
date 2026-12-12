import type { Account, SessionTokens } from '~/types/platform';

/**
 * The person's session with the platform (root docs/29 §3.1, §6): a
 * 15-minute access token and a 30-day refresh token that is rotated on
 * every use. Kept in localStorage so a link opened from an e-mail in a new
 * tab is already signed in.
 *
 * Always read at the moment a request is sent, never captured once: another
 * tab may have rotated the refresh token since (a lesson from the admin
 * panel, whose realtime client kept the token it saw at boot).
 */
export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  /** When the access token expires, in ms since the epoch. */
  expiresAt: number;
  account: Account | null;
}

export interface SessionStore {
  read(): StoredSession | null;
  write(session: StoredSession): void;
  clear(): void;
}

export const SESSION_KEY = 'portal.session';

/** Turns a token answer into what is stored; `account` falls back to the one already known. */
export const toStoredSession = (tokens: SessionTokens, now: number, previous?: Account | null): StoredSession => ({
  accessToken: tokens.access_token,
  refreshToken: tokens.refresh_token,
  expiresAt: now + Math.max(0, Number(tokens.expires_in ?? 0)) * 1000,
  account: tokens.account ?? previous ?? null,
});

const isStoredSession = (value: unknown): value is StoredSession => {
  const v = value as StoredSession | null;
  return !!v && typeof v.accessToken === 'string' && typeof v.refreshToken === 'string' && typeof v.expiresAt === 'number';
};

/** The browser's store. `storage` is injectable for tests. */
export class LocalSessionStore implements SessionStore {
  constructor(private readonly storage: Storage, private readonly key = SESSION_KEY) {}

  read(): StoredSession | null {
    const raw = this.storage.getItem(this.key);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isStoredSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  write(session: StoredSession): void {
    this.storage.setItem(this.key, JSON.stringify(session));
  }

  clear(): void {
    this.storage.removeItem(this.key);
  }
}

/** For tests and for a browser that refuses localStorage. */
export class MemorySessionStore implements SessionStore {
  private session: StoredSession | null = null;

  read(): StoredSession | null {
    return this.session ? { ...this.session } : null;
  }

  write(session: StoredSession): void {
    this.session = { ...session };
  }

  clear(): void {
    this.session = null;
  }
}
