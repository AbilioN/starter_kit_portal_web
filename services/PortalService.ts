import { ApiError } from '~/infrastructure/http/request';
import type { PortalClient } from '~/infrastructure/http/PortalClient';
import { PortalRepository } from '~/infrastructure/repositories/PortalRepository';
import { normaliseDocument } from '~/utils/plans/geometry';
import type { PlanConflict, PlanDocument, PlanElementType } from '~/types/plans';
import type { MenuDef, MenuPhoto, MenuSaveBody, MenuView } from '~/types/menu';
import type { Charge, ChargeTotals, ChargesView, PayResult, SimulatedOutcome } from '~/types/payments';
import { safeImageUrl } from '~/utils/format';
import { normaliseMessages } from '~/utils/conversation';
import type { ConversationMessage, ConversationPage, RealtimeConfig } from '~/types/conversation';
import {
  PROPOSAL_STATES,
  type AcceptResult, type ProposalAcceptance, type ProposalDetail, type ProposalEvent, type ProposalLine,
  type ProposalRow, type ProposalScheduleItem, type ProposalState, type Relationship,
} from '~/types/proposals';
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
    // Absent on a server older than docs/30: the tabs then come from `can`.
    modules: Array.isArray(raw.modules) ? raw.modules.filter(m => m && typeof m.type === 'string') : undefined,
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

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : []);
const text = (value: unknown): string | null => (value === null || value === undefined || value === '' ? null : String(value));

/** The menu view with every part filled in (root docs/30 §4.8), so the tabs may rely on them. */
export const normaliseMenu = (raw: MenuView): MenuView => ({
  state: raw.state === 'submitted' || raw.state === 'approved' ? raw.state : 'draft',
  version: Number(raw.version ?? 0),
  editable: raw.editable === true,
  closes_at: text(raw.closes_at),
  locked: raw.locked === true,
  submitted_at: text(raw.submitted_at),
  approved_at: text(raw.approved_at),
  currency: text(raw.currency),
  menus: list<MenuDef>(raw.menus).map(menu => ({
    ...menu,
    description: text(menu.description),
    photo_url: text(menu.photo_url),
    price_per_person: text(menu.price_per_person),
    for_children: menu.for_children === true,
    is_active: menu.is_active !== false,
    groups: list<MenuDef['groups'][number]>(menu.groups).map(group => ({
      ...group,
      min_choices: Number(group.min_choices ?? 0),
      max_choices: Math.max(1, Number(group.max_choices ?? 1)),
      per_guest: group.per_guest === true,
      is_active: group.is_active !== false,
      options: list<MenuDef['groups'][number]['options'][number]>(group.options).map(option => ({
        ...option,
        description: text(option.description),
        tags: list<string>(option.tags),
        allergens: list<string>(option.allergens),
        extra_price: text(option.extra_price),
        is_active: option.is_active !== false,
        // Only http(s) addresses reach an <img>.
        photos: list<MenuPhoto>(option.photos)
          .map(photo => ({ id: String(photo?.id ?? ''), url: safeImageUrl(photo?.url) ?? '' }))
          .filter(photo => photo.url !== ''),
      })),
    })),
  })),
  selection: {
    menu_id: text(raw.selection?.menu_id),
    child_menu_id: text(raw.selection?.child_menu_id),
    // PHP answers an empty map as [].
    options: raw.selection?.options && !Array.isArray(raw.selection.options) ? raw.selection.options : {},
  },
  guests: list<MenuView['guests'][number]>(raw.guests).map(guest => ({
    ...guest,
    child: guest.child === true,
    menu_id: text(guest.menu_id),
    dishes: guest.dishes && !Array.isArray(guest.dishes) ? guest.dishes : {},
  })),
  summary: {
    adults: Number(raw.summary?.adults ?? 0),
    children: Number(raw.summary?.children ?? 0),
    plates: list<MenuView['summary']['plates'][number]>(raw.summary?.plates),
    estimated_total: text(raw.summary?.estimated_total),
  },
});

const money = (value: unknown): string => (value === null || value === undefined || value === '' ? '0.00' : String(value));

const normaliseCharge = (raw: Charge): Charge => ({
  ...raw,
  description: String(raw.description ?? ''),
  amount: money(raw.amount),
  currency: text(raw.currency),
  due_on: text(raw.due_on),
  state: raw.state === 'paid' || raw.state === 'cancelled' ? raw.state : 'pending',
  overdue: raw.overdue === true,
  paid_at: text(raw.paid_at),
  paid_via: raw.paid_via === 'portal' || raw.paid_via === 'manual' ? raw.paid_via : null,
  reference: text(raw.reference),
});

const normaliseTotals = (raw: Partial<ChargeTotals> | null | undefined): ChargeTotals => ({
  total: money(raw?.total),
  paid: money(raw?.paid),
  outstanding: money(raw?.outstanding),
  overdue: money(raw?.overdue),
});

/** The charges with every part filled in (root docs/31 §4.4). Cancelled ones never reach the screen. */
export const normaliseCharges = (raw: ChargesView): ChargesView => ({
  simulated: raw.simulated !== false,
  currency: text(raw.currency),
  charges: list<Charge>(raw.charges).map(normaliseCharge).filter(charge => charge.state !== 'cancelled'),
  totals: normaliseTotals(raw.totals),
});

export const normalisePayResult = (raw: PayResult): PayResult => ({
  outcome: raw.outcome === 'succeeded' ? 'succeeded' : 'declined',
  reason: text(raw.reason),
  charge: normaliseCharge(raw.charge),
  totals: normaliseTotals(raw.totals),
});

const isProposalState = (value: unknown): value is ProposalState =>
  typeof value === 'string' && (PROPOSAL_STATES as readonly string[]).includes(value);

const day = (value: unknown): string | null => {
  const v = text(value);
  return v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : v;
};

/**
 * One proposal row (root docs/32 §5.2), or null for one the portal never
 * shows: a draft, a withdrawn one, or a state this app does not know.
 */
export const normaliseProposalRow = (raw: Partial<ProposalRow> | null | undefined): ProposalRow | null => {
  if (!raw || typeof raw.id !== 'string' || !isProposalState(raw.state)) return null;
  return {
    id: raw.id,
    number: String(raw.number ?? ''),
    version: Math.max(1, Number(raw.version ?? 1)),
    title: String(raw.title ?? ''),
    state: raw.state,
    total: money(raw.total),
    currency: text(raw.currency),
    valid_until: day(raw.valid_until),
    sent_at: text(raw.sent_at),
    accepted_at: text(raw.accepted_at),
  };
};

export const normaliseProposals = (raw: unknown): ProposalRow[] => {
  const rows = Array.isArray(raw) ? raw : list<ProposalRow>((raw as { proposals?: unknown } | null)?.proposals);
  return rows.map(row => normaliseProposalRow(row as Partial<ProposalRow>)).filter((row): row is ProposalRow => row !== null);
};

const normaliseEventOfProposal = (raw: unknown): ProposalEvent | null => {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  // The space by its name; an object with a name is read too.
  const space = typeof v.space === 'object' && v.space !== null ? text((v.space as { name?: unknown }).name) : text(v.space);
  const guests = v.guests_estimate === null || v.guests_estimate === undefined || v.guests_estimate === '' ? null : Number(v.guests_estimate);
  const event: ProposalEvent = {
    space,
    starts_on: day(v.starts_on),
    ends_on: day(v.ends_on),
    guests_estimate: guests !== null && Number.isFinite(guests) ? guests : null,
  };
  return event.space || event.starts_on || event.guests_estimate !== null ? event : null;
};

/** The proposal with every part filled in, so the screen may rely on them. */
export const normaliseProposal = (raw: ProposalDetail): ProposalDetail => {
  const row = normaliseProposalRow(raw);
  if (!row) throw new ApiError('This proposal cannot be shown.', 404, 'not_found');
  const acceptance = raw.acceptance as Partial<ProposalAcceptance> | null | undefined;
  return {
    ...row,
    lines: list<ProposalLine>(raw.lines).map(line => ({
      kind: String(line?.kind ?? 'custom'),
      description: String(line?.description ?? ''),
      quantity: text(line?.quantity) ?? '1',
      unit_price: money(line?.unit_price),
      total: money(line?.total),
    })),
    subtotal: money(raw.subtotal),
    discount_total: money(raw.discount_total).replace(/^-/, ''),
    tax_rate: text(raw.tax_rate),
    tax_total: money(raw.tax_total),
    event: normaliseEventOfProposal(raw.event),
    schedule: list<ProposalScheduleItem>(raw.schedule).map(item => ({
      description: String(item?.description ?? ''),
      amount: money(item?.amount),
      due_on: day(item?.due_on),
    })),
    terms: text(raw.terms),
    pdf_url: text(raw.pdf_url),
    pdf_sha256: text(raw.pdf_sha256),
    signed_pdf_url: row.state === 'accepted' ? text(raw.signed_pdf_url) : null,
    acceptance: acceptance && typeof acceptance.signer_name === 'string'
      ? { signer_name: acceptance.signer_name, via: acceptance.via === 'staff' ? 'staff' : 'portal', accepted_at: text(acceptance.accepted_at) ?? row.accepted_at }
      : null,
    // Without `can` (it should always come), the state decides.
    can: {
      accept: raw.can ? raw.can.accept === true : row.state === 'sent',
      decline: raw.can ? raw.can.decline === true : row.state === 'sent',
    },
    decline_reason: text(raw.decline_reason),
  };
};

const relationshipOf = (value: unknown): Relationship | null =>
  value === 'client' || value === 'prospect' ? value : null;

/** `accept` answers the detail plus `relationship`; an envelope `{ proposal, relationship }` is read too. */
export const normaliseAcceptResult = (raw: unknown): AcceptResult => {
  const v = (raw ?? {}) as Record<string, unknown>;
  const inner = v.proposal && typeof v.proposal === 'object' ? v.proposal as ProposalDetail : v as unknown as ProposalDetail;
  return { proposal: normaliseProposal(inner), relationship: relationshipOf(v.relationship) };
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

  /* ── the menu (root docs/30 §4.6). Refusals are ApiErrors; useEventMenu reads their codes. ── */

  async menu(tenant: string, eventId: string): Promise<MenuView> {
    return normaliseMenu(await this.repository.menu(tenant, eventId));
  }

  async saveMenu(tenant: string, eventId: string, body: MenuSaveBody): Promise<MenuView> {
    return normaliseMenu(await this.repository.saveMenu(tenant, eventId, body));
  }

  async submitMenu(tenant: string, eventId: string, baseVersion: number): Promise<MenuView> {
    return normaliseMenu(await this.repository.submitMenu(tenant, eventId, baseVersion));
  }

  async setGuestDish(tenant: string, eventId: string, guestId: string, groupId: string, optionId: string | null): Promise<MenuView> {
    return normaliseMenu(await this.repository.setGuestDishes(tenant, eventId, guestId, { [groupId]: optionId }));
  }

  /* ── charges (root docs/31 §4.4). A decline is a 200 with `outcome: declined`, not an error. ── */

  async charges(tenant: string, eventId: string): Promise<ChargesView> {
    return normaliseCharges(await this.repository.charges(tenant, eventId));
  }

  async payCharge(tenant: string, eventId: string, chargeId: string, simulate: SimulatedOutcome): Promise<PayResult> {
    return normalisePayResult(await this.repository.payCharge(tenant, eventId, chargeId, simulate));
  }

  /* ── the conversation (root docs/36 §5). Prospects and clients alike. ── */

  async messages(tenant: string, before?: string | null): Promise<ConversationPage> {
    const answer = await this.repository.messages(tenant, before);
    return {
      data: normaliseMessages(answer?.data),
      has_more: answer?.has_more === true,
      unread: Number(answer?.unread ?? 0) || 0,
    };
  }

  async sendMessage(tenant: string, body: string): Promise<ConversationMessage> {
    const [message] = normaliseMessages([await this.repository.sendMessage(tenant, body)]);
    if (!message) throw new Error('The message was sent but the answer was empty.');
    return message;
  }

  async markMessagesRead(tenant: string): Promise<void> {
    await this.repository.markMessagesRead(tenant);
  }

  async realtime(tenant: string): Promise<RealtimeConfig> {
    const answer = await this.repository.realtime(tenant);
    return answer?.driver === 'pusher' && answer.key && answer.channel ? answer : { driver: null };
  }

  broadcastAuth(tenant: string, socketId: string, channelName: string): Promise<{ auth: string }> {
    return this.repository.broadcastAuth(tenant, socketId, channelName);
  }

  /* ── proposals (root docs/32 §5.2). Refusals are ApiErrors; useProposal reads their codes. ── */

  async proposals(tenant: string): Promise<ProposalRow[]> {
    return normaliseProposals(await this.repository.proposals(tenant));
  }

  async proposal(tenant: string, id: string): Promise<ProposalDetail> {
    return normaliseProposal(await this.repository.proposal(tenant, id));
  }

  /** Signs it: the name typed, the box ticked, and the SHA-256 of the document that was shown. */
  async acceptProposal(tenant: string, id: string, signerName: string, documentSha256: string): Promise<AcceptResult> {
    return normaliseAcceptResult(await this.repository.acceptProposal(tenant, id, {
      signer_name: signerName.trim(),
      agree: true,
      document_sha256: documentSha256,
    }));
  }

  async declineProposal(tenant: string, id: string, reason: string | null): Promise<ProposalDetail> {
    const trimmed = reason?.trim() ?? '';
    return normaliseProposal(await this.repository.declineProposal(tenant, id, trimmed === '' ? null : trimmed));
  }

  proposalPdf(tenant: string, id: string, signed: boolean): Promise<Blob> {
    return this.repository.proposalPdf(tenant, id, signed ? 'signed-pdf' : 'pdf');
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
