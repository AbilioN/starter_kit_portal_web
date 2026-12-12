import { LOCALES, type Account, type Locale } from '~/types/platform';

/**
 * The signed-in person, as the screens see them (root docs/29 §6 screen 1).
 * State lives in `useState('account')`; nothing is fetched or changed when
 * this is called — only by the actions it returns.
 */
export const useSession = () => {
  const { $services, $i18n } = useNuxtApp();
  const i18n = $i18n as { locale: { value: string }; setLocale: (code: string) => Promise<void> };
  const account = useState<Account | null>('account', () => null);
  const businesses = useState<unknown>('my-businesses', () => null);

  const signedIn = computed(() => account.value !== null);
  const verified = computed(() => !!account.value?.email_verified);

  /** The UI language as an account locale: what a new account is created with. */
  const uiLocale = (): Locale => {
    const code = i18n.locale.value;
    return (LOCALES as readonly string[]).includes(code) ? code as Locale : 'en';
  };

  const followLocale = async (who: Account | null) => {
    const code = who?.locale;
    if (code && (LOCALES as readonly string[]).includes(code) && i18n.locale.value !== code) {
      await i18n.setLocale(code);
    }
  };

  const signIn = async (email: string, password: string): Promise<Account> => {
    const who = await $services.session.signIn(email, password);
    account.value = who;
    businesses.value = null;
    await followLocale(who);
    return who;
  };

  const register = (name: string, email: string, password: string): Promise<Account> =>
    $services.session.register(name, email, password, uiLocale());

  const verify = async (email: string, code: string): Promise<Account> => {
    const who = await $services.session.verify(email, code);
    account.value = who;
    businesses.value = null;
    await followLocale(who);
    return who;
  };

  const signOut = async (): Promise<void> => {
    await $services.session.signOut();
    account.value = null;
    businesses.value = null;
  };

  const refresh = async (): Promise<Account> => {
    const who = await $services.session.me();
    account.value = who;
    return who;
  };

  const update = async (body: { name?: string; locale?: Locale }): Promise<Account> => {
    const who = await $services.session.update(body);
    account.value = who;
    await followLocale(who);
    return who;
  };

  return {
    account, signedIn, verified, uiLocale,
    signIn, register, verify, signOut, refresh, update,
    resend: (email: string) => $services.session.resend(email),
    forgot: (email: string) => $services.session.forgot(email),
    reset: async (email: string, code: string, password: string) => {
      await $services.session.reset(email, code, password);
      account.value = null;
      businesses.value = null;
    },
    hasSession: () => $services.session.hasSession(),
  };
};
