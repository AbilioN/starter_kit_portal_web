import { ApiError } from '~/infrastructure/http/request';
import { safeColor, safeImageUrl } from '~/utils/format';
import type { PortalMe } from '~/types/portal';

export interface BusinessBrand {
  name: string;
  logoUrl: string | null;
  color: string | null;
}

/** `ok` once a portal token was minted; `not_client` / `ended` when the platform refuses one. */
export type BusinessAccess = 'loading' | 'ok' | 'not_client' | 'ended' | 'error';

/**
 * The business the person is inside (`/b/[tenant]`, docs/29 §6 screen 4):
 * its brand and whether the person may enter.
 *
 * The brand comes from the person's link (the directory fields), then the
 * portal's `/me`, then the CRM's public theme — the first that has a colour
 * and a logo. Access is decided by minting a portal token: only a `client`
 * gets one (403 `not_a_client` otherwise).
 */
export const useBusiness = () => {
  const { $services } = useNuxtApp();
  const mine = useMyBusinesses();
  const describe = useErrorText();

  const tenant = useState<string | null>('business-tenant', () => null);
  const brand = useState<BusinessBrand | null>('business-brand', () => null);
  const access = useState<BusinessAccess>('business-access', () => 'loading');
  const me = useState<PortalMe | null>('business-me', () => null);
  const error = useState<string | null>('business-error', () => null);

  const mergeBrand = (from: { name?: string | null; logo_url?: string | null; primary_color?: string | null } | null | undefined) => {
    if (!from) return;
    const current = brand.value ?? { name: '', logoUrl: null, color: null };
    brand.value = {
      name: current.name || from.name || '',
      logoUrl: current.logoUrl ?? safeImageUrl(from.logo_url),
      color: current.color ?? safeColor(from.primary_color),
    };
  };

  /** Fills what the link did not say about the brand, quietly: a missing logo is no error. */
  const completeBrand = async (name: string) => {
    try {
      me.value = await $services.portal.me(name);
      mergeBrand(me.value.business);
    } catch {
      // The screens work without a greeting.
    }
    if (brand.value?.color && brand.value.logoUrl) return;
    try {
      mergeBrand(await $services.portal.theme(name));
    } catch {
      // Branding is a courtesy.
    }
  };

  const open = async (name: string): Promise<void> => {
    if (tenant.value === name && access.value === 'ok') return;
    tenant.value = name;
    brand.value = null;
    me.value = null;
    error.value = null;
    access.value = 'loading';

    await mine.load();
    let entry = mine.find(name);
    if (!entry) entry = (await mine.load(true)).find(b => b.tenant === name) ?? null;
    if (entry) mergeBrand({ ...entry.business, name: entry.business?.name });

    if (entry && entry.level !== 'client') {
      access.value = entry.level === 'ended' ? 'ended' : 'not_client';
      return;
    }

    try {
      await $services.portal.open(name);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
        access.value = entry?.level === 'ended' ? 'ended' : 'not_client';
      } else {
        access.value = 'error';
        error.value = describe(e);
      }
      return;
    }

    access.value = 'ok';
    void completeBrand(name);
  };

  /** A CRM refusal met inside the business: access ended while the person was here. */
  const lost = () => {
    access.value = 'ended';
  };

  return { tenant, brand, access, me, error, open, lost };
};
