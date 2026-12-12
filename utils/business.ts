import type { LinkLevel, MyBusiness } from '~/types/platform';
import type { Relationship } from '~/types/proposals';

/**
 * Whether a business opens for the person, from their link (root docs/32
 * §5.1): always at `client`; at `interested` when the platform gives it a
 * `portal` (prospect mode, an older platform gives none); never at `ended`.
 */
export const opensPortal = (link: Pick<MyBusiness, 'level' | 'portal'>): boolean =>
  link.level === 'client' || (link.level === 'interested' && !!link.portal);

/**
 * What the person is to the business before the CRM says it (`GET /me`
 * wins once it answers): the link's level, which follows the CRM by
 * webhook a few seconds late.
 */
export const relationshipFromLevel = (level: LinkLevel | null | undefined): Relationship | null =>
  level === 'client' ? 'client' : level === 'interested' ? 'prospect' : null;
