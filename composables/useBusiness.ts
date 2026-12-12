import { ApiError } from '~/infrastructure/http/request';
import { opensPortal, relationshipFromLevel } from '~/utils/business';
import { safeColor, safeImageUrl } from '~/utils/format';
import type { PortalMe } from '~/types/portal';
import type { Relationship } from '~/types/proposals';

export interface BusinessBrand {
  name: string;
  logoUrl: string | null;
  color: string | null;
}

/** `ok` once a portal token was minted; `not_client` / `ended` when the platform refuses one. */
export type BusinessAccess = 'loading' | 'ok' | 'not_client' | 'ended' | 'error';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * The business the person is inside (`/b/[tenant]`, docs/29 §6 screen 4):
 * its brand, whether the person may enter, and as what.
 *
 * The brand comes from the person's link (the directory fields), then the
 * portal's `/me`, then the CRM's public theme — the first that has a colour
 * and a logo. Access is decided by minting a portal token. A `client` gets
 * one, and since root docs/32 §5.1 so does an `interested` link the
 * platform gives a `portal`: a **prospect**, who reaches the home and the
 * proposals, and is refused anything else with 403 `not_a_client`.
 *
 * `relationship` starts from the link's level and is replaced by `/me`'s
 * as soon as it answers: the CRM decides, and the platform's link follows
 * it by webhook a few seconds late.
 */
export const useBusiness = () => {
  const { $services } = useNuxtApp();
  const mine = useMyBusinesses();
  const describe = useErrorText();

  const tenant = useState<string | null>('business-tenant', () => null);
  const brand = useState<BusinessBrand | null>('business-brand', () => null);
  const access = useState<BusinessAccess>('business-access', () => 'loading');
  const relationship = useState<Relationship | null>('business-relationship', () => null);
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

  /** Who the person is to the business, from the CRM. Quiet: the screens work without it. */
  const loadMe = async (name: string): Promise<void> => {
    try {
      const answer = await $services.portal.me(name);
      if (tenant.value !== name) return;
      me.value = answer;
      if (answer.relationship === 'client' || answer.relationship === 'prospect') relationship.value = answer.relationship;
      mergeBrand(answer.business);
    } catch {
      // The screens work without a greeting.
    }
  };

  /** Fills what the link did not say about the brand, quietly: a missing logo is no error. */
  const completeBrand = async (name: string) => {
    await loadMe(name);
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
    relationship.value = null;
    error.value = null;
    access.value = 'loading';

    await mine.load();
    let entry = mine.find(name);
    if (!entry || !opensPortal(entry)) entry = (await mine.load(true)).find(b => b.tenant === name) ?? null;
    if (entry) mergeBrand({ ...entry.business, name: entry.business?.name });

    if (entry && !opensPortal(entry)) {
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

    relationship.value = relationshipFromLevel(entry?.level);
    access.value = 'ok';
    void completeBrand(name);
  };

  /** A CRM refusal met inside the business: access ended while the person was here. */
  const lost = () => {
    access.value = 'ended';
  };

  /**
   * A CRM 403 `not_a_client` on a screen: for a prospect, the screen is for
   * clients only (`'gate'`, "available once you are a client"); for a
   * client, access ended while they were here (`'lost'`, and the business
   * screen says so). Anything else is not this refusal (`null`).
   */
  const refusedAsNotClient = (e: unknown): 'gate' | 'lost' | null => {
    if (!(e instanceof ApiError) || e.status !== 403 || e.code !== 'not_a_client') return null;
    if (relationship.value === 'client') {
      lost();
      return 'lost';
    }
    return 'gate';
  };

  /**
   * An accepted proposal made the person a client (docs/32 §8): the
   * business is reloaded at once from the CRM, and the platform's list of
   * businesses is polled briefly, since its link follows by webhook within
   * seconds. Resolves true once the link reads `client`.
   */
  const becameClient = async (name: string, tries = 12, everyMs = 1500): Promise<boolean> => {
    if (tenant.value === name) relationship.value = 'client';
    await loadMe(name);
    for (let i = 0; i < tries; i++) {
      const entry = (await mine.load(true)).find(b => b.tenant === name);
      if (entry?.level === 'client') return true;
      await sleep(everyMs);
    }
    return false;
  };

  return { tenant, brand, access, relationship, me, error, open, lost, refusedAsNotClient, becameClient };
};
