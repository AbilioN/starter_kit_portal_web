import { PlatformClient } from '~/infrastructure/http/PlatformClient';
import { PortalClient } from '~/infrastructure/http/PortalClient';
import { LocalSessionStore, MemorySessionStore, type SessionStore } from '~/infrastructure/session/SessionStore';
import { BusinessService } from '~/services/BusinessService';
import { PortalService } from '~/services/PortalService';
import { SessionService } from '~/services/SessionService';
import type { Account, PortalToken } from '~/types/platform';

/**
 * The two API clients and the services over them, built once per page load
 * and provided as `$services` (root docs/29 §6, "Tokens on the client").
 *
 * When the platform ends the session (a refused refresh), the account state
 * is cleared and a person on a screen that needs a session is sent to sign
 * in, with the way back remembered.
 */

/** Serialises token refreshes across tabs: a rotated refresh token spent twice revokes the session. */
const crossTabLock = <T>(fn: () => Promise<T>): Promise<T> => {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? locks.request('portal-session-refresh', fn) as Promise<T> : fn();
};

const browserStore = (): SessionStore => {
  try {
    const probe = '__portal_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return new LocalSessionStore(window.localStorage);
  } catch {
    // Private browsing on some phones refuses localStorage: the session
    // then lasts as long as the tab.
    return new MemorySessionStore();
  }
};

const needsSession = (middleware: unknown): boolean =>
  middleware === 'auth' || (Array.isArray(middleware) && middleware.includes('auth'));

export default defineNuxtPlugin((nuxtApp) => {
  const config = useRuntimeConfig().public;
  const router = useRouter();
  const account = useState<Account | null>('account', () => null);
  const locale = () => (nuxtApp.$i18n as { locale: { value: string } }).locale.value;

  let portal: PortalClient | null = null;

  const platform = new PlatformClient({
    baseUrl: String(config.platformUrl),
    store: browserStore(),
    lock: crossTabLock,
    locale,
    onSessionLost: () => {
      account.value = null;
      portal?.forgetAll();
      const route = router.currentRoute.value;
      if (needsSession(route.meta.middleware)) {
        void router.push({ path: '/auth/sign-in', query: { redirect: route.fullPath, expired: '1' } });
      }
    },
  });

  portal = new PortalClient({
    mint: tenant => platform.post<PortalToken>(`/v1/businesses/${encodeURIComponent(tenant)}/portal-token`),
    // Nuxt parses NUXT_PUBLIC_LOCAL_TENANT_QUERY, so an override arrives as a boolean.
    localTenantQuery: config.localTenantQuery === true,
    locale,
  });

  const services = {
    session: new SessionService(platform, portal),
    businesses: new BusinessService(platform),
    portal: new PortalService(portal),
  };

  return {
    provide: { services },
  };
});
