import type { PlanDocument, PlanSummary } from '~/types/plans';
import type { Relationship } from '~/types/proposals';

/**
 * A business's portal API (root docs/29 §5.7), reached with a portal token.
 * Everything is self-scoped: a client sees only their own events.
 */

export interface PortalMe {
  name: string;
  email: string;
  locale: string;
  contact: { id: string; name: string };
  business: { name: string; logo_url: string | null; primary_color: string | null };
  /**
   * Root docs/32 §5.1: a `prospect` reaches only the home and the
   * proposals; a `client` reaches everything. Absent on an older CRM.
   */
  relationship?: Relationship;
}

/**
 * `GET /home`: the screens, in order (`events`, `proposals`). Unknown types
 * are skipped. A prospect's home lists only `proposals`, or nothing.
 */
export interface HomeSection {
  type: string;
  title?: string;
  count?: number;
}

export type EventState = 'held' | 'confirmed' | 'released';

export interface PortalEventRow {
  id: string;
  title: string | null;
  resource: { name: string | null };
  starts_at: string;
  ends_at: string;
  state: EventState;
  hold_expires_at: string | null;
  capacity_seated: number;
  guest_count: number;
  seated_count: number;
}

export const GUEST_TAGS = ['child', 'vegetarian', 'vegan', 'accessible_seat', 'high_chair'] as const;
export type GuestTag = typeof GUEST_TAGS[number];

export const GUEST_RSVP = ['pending', 'yes', 'no'] as const;
export type GuestRsvp = typeof GUEST_RSVP[number];

export interface PortalGuest {
  id: string;
  name: string;
  group_label: string | null;
  tags: GuestTag[];
  allergy_note: string | null;
  rsvp: GuestRsvp;
  seat_id: string | null;
}

export interface GuestDraft {
  name?: string;
  group_label?: string | null;
  tags?: GuestTag[];
  allergy_note?: string | null;
  rsvp?: GuestRsvp;
}

/** Who sits on a seat. A seat sold at the box office is only `taken`: the buyer is never named. */
export interface PortalSeat {
  guest_id?: string;
  guest_name?: string;
  taken?: boolean;
}

export interface PortalEventPlan {
  version: number;
  document: PlanDocument;
  summary: PlanSummary | null;
  extras_total: string | null;
  currency: string | null;
  sells_seats: boolean;
}

/**
 * One function the business switched on for this event (docs/30 §3.3), in
 * the order the server lists them. Clients draw the types they know and
 * skip the rest.
 */
export interface PortalModule {
  type: string;
  editable: boolean;
  /** `menu` only. */
  state?: 'draft' | 'submitted' | 'approved';
  closes_at?: string | null;
}

export interface PortalEventDetail extends PortalEventRow {
  /** Kept by the server for clients built before `modules` (docs/30 §3.3). */
  can: { guests: boolean; seat: boolean; rearrange: boolean };
  /** Absent on a server older than docs/30: then the tabs come from `can`. */
  modules?: PortalModule[];
  structure: { version: number; document: PlanDocument } | null;
  plan: PortalEventPlan | null;
  seats: Record<string, PortalSeat>;
  guests: PortalGuest[];
}

/** A guest a plan save would unseat: the person must agree first. */
export interface UnseatedGuest {
  guest_id: string;
  name: string | null;
  seat_id: string;
}
