import { SESSION_KEY } from '~/infrastructure/session/SessionStore';
import type { SessionService } from '~/services/SessionService';
import { LOCALES, type Account, type Locale } from '~/types/platform';

/**
 * Restores the session on page load: the account remembered beside the
 * tokens is shown at once, then refreshed from `/v1/me` in the background.
 * The account's language becomes the app's (docs/29 §6: "follow the
 * account's locale").
 *
 * Another tab signing in or out changes the stored session; the `storage`
 * event keeps this tab's state in step.
 */
export default defineNuxtPlugin(async (nuxtApp) => {
  // Typed by hand: a plugin cannot see the injections inferred from the
  // plugin list it belongs to.
  const { session } = nuxtApp.$services as { session: SessionService };
  const i18n = nuxtApp.$i18n as { locale: { value: string }; setLocale: (code: string) => Promise<void> };
  const account = useState<Account | null>('account', () => null);

  const followLocale = async (who: Account | null) => {
    const code = who?.locale;
    if (code && (LOCALES as readonly string[]).includes(code) && i18n.locale.value !== code) {
      await i18n.setLocale(code as Locale);
    }
  };

  account.value = session.storedAccount();
  await followLocale(account.value);

  if (session.hasSession()) {
    session.me()
      .then(async (fresh) => {
        account.value = fresh;
        await followLocale(fresh);
      })
      .catch(() => {
        // A refused session is handled by the client (signed out); a
        // network failure keeps what was remembered.
      });
  }

  window.addEventListener('storage', (event) => {
    if (event.key !== SESSION_KEY) return;
    account.value = session.storedAccount();
  });
});
