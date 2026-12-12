import { ApiError } from '~/infrastructure/http/request';
import type { PortalClient } from '~/infrastructure/http/PortalClient';
import { PortalRepository } from '~/infrastructure/repositories/PortalRepository';
import { normaliseDocument } from '~/utils/plans/geometry';
import type { PlanConflict, PlanDocument, PlanElementType } from '~/types/plans';
import type {
  GuestDraft, HomeSection, PortalEventDetail, PortalEventRow, PortalGuest, PortalMe, UnseatedGuest,
} from '~/types/portal';

/** What a plan save can come back with (docs/28 §15.6, docs/29 §5.7). */
export type PlanSaveResult =
  | { ok: true; detail: PortalEventDetail | null }
  | { ok: false; kind: 'version'; conflict: PlanConflict | null; message: string }
  | { ok: false; kind: 'unseat'; guests: UnseatedGuest[]; message: string }
  | { ok: false; kind: 'sold'; seats: string[]; message: string }
  | { ok: false; kind: 'refused'; code: string | null; message: string }
  | { ok: false; kind: 'invalid'; errors: Record<string, string[]>; message: string };

export interface BusinessTheme {
  name?: string | null;
  primary_color?: string | null;
  logo_url?: string | null;
}

type RawPlan = Partial<PortalEventDetail['plan']> & { current_version?: number };

/** The event with every part filled in, so the tabs may rely on them. */
export const normaliseEvent = (raw: PortalEventDetail): PortalEventDetail => {
  const plan = raw.plan as RawPlan | null;
  return {
    ...raw,
    resource: raw.resource ?? { name: null },
    can: {
      guests: !!raw.can?.guests,
      seat: !!raw.can?.seat,
      rearrange: !!raw.can?.rearrange,
    },
    plan: plan
      ? {
          version: Number(plan.version ?? plan.current_version ?? 0),
          document: normaliseDocument(plan.document),
          summary: plan.summary ?? null,
          extras_total: plan.extras_total ?? plan.summary?.extras_total ?? null,
          currency: plan.currency ?? null,
          sells_seats: !!plan.sells_seats,
        }
      : null,
    structure: raw.structure
      ? { version: Number(raw.structure.version ?? 0), document: normaliseDocument(raw.structure.document) }
      : null,
    seats: { ...(raw.seats ?? {}) },
    guests: (raw.guests ?? []).map(g => ({
      ...g,
      group_label: g.group_label ?? null,
      tags: g.tags ?? [],
      allergy_note: g.allergy_note ?? null,
      rsvp: g.rsvp ?? 'pending',
      seat_id: g.seat_id ?? null,
    })),
  };
};

/** A write that answers with the whole event (as the panel's do) is used as is; anything else is refetched. */
const asEvent = (answer: unknown): PortalEventDetail | null => {
  const v = answer as Partial<PortalEventDetail> | null;
  return v && typeof v === 'object' && typeof v.id === 'string' && 'guests' in v && 'seats' in v
    ? normaliseEvent(v as PortalEventDetail)
    : null;
};

/**
 * One business's portal (root docs/29 §5.7): the client's events, guests,
 * seating and — on an adaptable space — the furniture.
 */
export class PortalService {
  private readonly repository: PortalRepository;

  constructor(private readonly portal: PortalClient) {
    this.repository = new PortalRepository(portal);
  }

  /** Mints (or reuses) the business's token: how the screens learn whether the person is still a client. */
  async open(tenant: string): Promise<void> {
    await this.portal.token(tenant);
  }

  me(tenant: string): Promise<PortalMe> {
    return this.repository.me(tenant);
  }

  /** The business's public branding from its CRM, for when the directory has none. */
  theme(tenant: string): Promise<BusinessTheme> {
    return this.portal.publicGet<BusinessTheme>(tenant, '/tenant/theme');
  }

  async home(tenant: string): Promise<HomeSection[]> {
    const answer = await this.repository.home(tenant);
    const sections = Array.isArray(answer) ? answer : answer?.sections;
    return Array.isArray(sections) ? sections : [];
  }

  async events(tenant: string): Promise<PortalEventRow[]> {
    const answer = await this.repository.events(tenant);
    return Array.isArray(answer) ? answer : [];
  }

  async event(tenant: string, id: string): Promise<PortalEventDetail> {
    return normaliseEvent(await this.repository.event(tenant, id));
  }

  async addGuests(tenant: string, eventId: string, guests: GuestDraft[]): Promise<PortalGuest[]> {
    const answer = await this.repository.addGuests(tenant, eventId, guests);
    return Array.isArray(answer) ? answer : answer?.guests ?? [];
  }

  updateGuest(tenant: string, guestId: string, draft: GuestDraft): Promise<PortalGuest> {
    return this.repository.updateGuest(tenant, guestId, draft);
  }

  removeGuest(tenant: string, guestId: string): Promise<void> {
    return this.repository.removeGuest(tenant, guestId);
  }

  /** Seats a guest, or (null) empties the seat. The fresh event when the server sends it. */
  async seat(tenant: string, eventId: string, seatId: string, guestId: string | null): Promise<PortalEventDetail | null> {
    return asEvent(await this.repository.seat(tenant, eventId, seatId, guestId));
  }

  /** The furniture palette. Everything it lists is furniture; anything else is left out. */
  async elementTypes(tenant: string): Promise<PlanElementType[]> {
    const answer = await this.repository.elementTypes(tenant);
    return (Array.isArray(answer) ? answer : [])
      .filter(type => !type.layer || type.layer === 'furniture')
      .map(type => ({ ...type, layer: 'furniture' as const }));
  }

  /**
   * Saves the furniture. The three refusals an event plan has come back as
   * values, not exceptions: a version conflict (someone saved in between),
   * guests who would lose their seat (ask, then repeat with
   * `unseatConfirmed`), and sold seats the drawing removes (refused).
   */
  async savePlan(
    tenant: string,
    eventId: string,
    baseVersion: number,
    document: PlanDocument,
    structureVersion: number | null,
    unseatConfirmed = false,
  ): Promise<PlanSaveResult> {
    try {
      const answer = await this.repository.savePlan(tenant, eventId, {
        base_version: baseVersion,
        document,
        ...(structureVersion !== null ? { structure_version: structureVersion } : {}),
        ...(unseatConfirmed ? { unseat_confirmed: true } : {}),
      });
      return { ok: true, detail: asEvent(answer) };
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      const data = (e.data ?? {}) as Record<string, unknown>;
      if (e.status === 409) {
        if (e.code === 'unseat_required') {
          return { ok: false, kind: 'unseat', guests: (data.guests as UnseatedGuest[] | undefined) ?? [], message: e.message };
        }
        if (e.code === 'sold_seat') {
          return { ok: false, kind: 'sold', seats: (data.seats as string[] | undefined) ?? [], message: e.message };
        }
        if (e.code === 'released' || e.code === 'no_plan') {
          return { ok: false, kind: 'refused', code: e.code, message: e.message };
        }
        // `version_conflict`. Any other 409 on a plan save is read as one
        // too: reloading is the safe answer.
        return { ok: false, kind: 'version', conflict: (e.data as PlanConflict | null) ?? null, message: e.message };
      }
      if (e.status === 422) return { ok: false, kind: 'invalid', errors: e.errors, message: e.message };
      if (e.status === 403) return { ok: false, kind: 'refused', code: e.code, message: e.message };
      throw e;
    }
  }
}
