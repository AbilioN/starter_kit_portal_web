import type { PlatformClient } from '~/infrastructure/http/PlatformClient';
import type { PortalClient } from '~/infrastructure/http/PortalClient';
import { AccountRepository, AuthRepository } from '~/infrastructure/repositories/PlatformRepository';
import type { Account, Locale, SessionTokens } from '~/types/platform';

/** `/v1/me` answers the account itself; an `{ account }` wrapper is accepted too. */
const accountOf = (answer: Account | { account: Account }): Account =>
  'account' in answer && answer.account ? answer.account : answer as Account;

/**
 * The person's account and session (root docs/29 §4.2, §6 screen 1).
 * Signing in, verifying the e-mail and refreshing all end with tokens in the
 * store; signing out forgets them and every business's portal token.
 */
export class SessionService {
  private readonly auth: AuthRepository;
  private readonly account: AccountRepository;

  constructor(private readonly platform: PlatformClient, private readonly portal: PortalClient) {
    this.auth = new AuthRepository(platform);
    this.account = new AccountRepository(platform);
  }

  /** The account remembered with the session, without asking anyone. */
  storedAccount(): Account | null {
    return this.platform.store.read()?.account ?? null;
  }

  hasSession(): boolean {
    return this.platform.store.read() !== null;
  }

  async signIn(email: string, password: string): Promise<Account> {
    return this.start(await this.auth.login(email.trim(), password));
  }

  async register(name: string, email: string, password: string, locale: Locale): Promise<Account> {
    return (await this.auth.register({ name: name.trim(), email: email.trim(), password, locale })).account;
  }

  async verify(email: string, code: string): Promise<Account> {
    return this.start(await this.auth.verify(email.trim(), code.trim()));
  }

  resend(email: string): Promise<void> {
    return this.auth.resend(email.trim());
  }

  forgot(email: string): Promise<void> {
    return this.auth.forgot(email.trim());
  }

  /** A reset revokes every refresh token, so a session on this device ends with it. */
  async reset(email: string, code: string, password: string): Promise<void> {
    await this.auth.reset(email.trim(), code.trim(), password);
    this.forget();
  }

  /** Revokes the refresh token on the platform when it can; forgets locally whatever happens. */
  async signOut(): Promise<void> {
    const refreshToken = this.platform.store.read()?.refreshToken;
    try {
      if (refreshToken) await this.auth.logout(refreshToken);
    } catch {
      // Signing out must work offline too: the local session goes regardless.
    } finally {
      this.forget();
    }
  }

  forget(): void {
    this.platform.endSession();
    this.portal.forgetAll();
  }

  async me(): Promise<Account> {
    return this.remember(accountOf(await this.account.me()));
  }

  async update(body: { name?: string; locale?: Locale }): Promise<Account> {
    return this.remember(accountOf(await this.account.update(body)));
  }

  private async start(tokens: SessionTokens): Promise<Account> {
    // Whoever was signed in before (a shared tablet) leaves nothing behind.
    this.forget();
    this.platform.startSession(tokens);
    return tokens.account ? this.remember(tokens.account) : this.me();
  }

  /** Keeps the latest account beside the tokens, for the next page load. */
  private remember(account: Account): Account {
    const session = this.platform.store.read();
    if (session) this.platform.store.write({ ...session, account });
    return account;
  }
}
