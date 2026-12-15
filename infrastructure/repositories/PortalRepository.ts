import type { PortalClient } from '~/infrastructure/http/PortalClient';
import type { MenuSaveBody, MenuView } from '~/types/menu';
import type { ChargesView, PayResult, SimulatedOutcome } from '~/types/payments';
import type { PlanDocument, PlanElementType } from '~/types/plans';
import type { AcceptBody, ProposalDetail, ProposalRow, Relationship } from '~/types/proposals';
import type { ConversationMessage, ConversationPage, RealtimeConfig } from '~/types/conversation';
import type { GuestDraft, HomeSection, PortalEventDetail, PortalEventRow, PortalGuest, PortalMe } from '~/types/portal';

/**
 * One business's portal API (root docs/29 §5.7). Every call names the
 * business (`tenant`): the client finds its token and address.
 */

const seg = (value: string) => encodeURIComponent(value);

export interface PlanSaveBody {
  base_version: number;
  document: PlanDocument;
  structure_version?: number;
  unseat_confirmed?: boolean;
}

export class PortalRepository {
  constructor(private readonly http: PortalClient) {}

  me(tenant: string) {
    return this.http.get<PortalMe>(tenant, '/me');
  }

  home(tenant: string) {
    return this.http.get<{ sections: HomeSection[] } | HomeSection[]>(tenant, '/home');
  }

  events(tenant: string) {
    return this.http.get<PortalEventRow[]>(tenant, '/events');
  }

  event(tenant: string, id: string) {
    return this.http.get<PortalEventDetail>(tenant, `/events/${seg(id)}`);
  }

  addGuests(tenant: string, eventId: string, guests: GuestDraft[]) {
    return this.http.post<PortalGuest[] | { guests: PortalGuest[] }>(tenant, `/events/${seg(eventId)}/guests`, { guests });
  }

  updateGuest(tenant: string, guestId: string, draft: GuestDraft) {
    return this.http.patch<PortalGuest>(tenant, `/guests/${seg(guestId)}`, draft);
  }

  removeGuest(tenant: string, guestId: string) {
    return this.http.delete<void>(tenant, `/guests/${seg(guestId)}`);
  }

  seat(tenant: string, eventId: string, seatId: string, guestId: string | null) {
    return this.http.put<unknown>(tenant, `/events/${seg(eventId)}/seats/${seg(seatId)}`, { guest_id: guestId });
  }

  elementTypes(tenant: string) {
    return this.http.get<PlanElementType[]>(tenant, '/element-types');
  }

  savePlan(tenant: string, eventId: string, body: PlanSaveBody) {
    return this.http.put<unknown>(tenant, `/events/${seg(eventId)}/plan`, body);
  }

  /* The event's menu (root docs/30 §4.6). Every answer is the menu view. */

  menu(tenant: string, eventId: string) {
    return this.http.get<MenuView>(tenant, `/events/${seg(eventId)}/menu`);
  }

  saveMenu(tenant: string, eventId: string, body: MenuSaveBody) {
    return this.http.put<MenuView>(tenant, `/events/${seg(eventId)}/menu`, body);
  }

  submitMenu(tenant: string, eventId: string, baseVersion: number) {
    return this.http.post<MenuView>(tenant, `/events/${seg(eventId)}/menu/submit`, { base_version: baseVersion });
  }

  /* Charges and their simulated payment (root docs/31 §4.4). */

  charges(tenant: string, eventId: string) {
    return this.http.get<ChargesView>(tenant, `/events/${seg(eventId)}/charges`);
  }

  /** A simulation: `simulate` says which outcome to pretend. No card or bank data exists anywhere. */
  payCharge(tenant: string, eventId: string, chargeId: string, simulate: SimulatedOutcome) {
    return this.http.post<PayResult>(tenant, `/events/${seg(eventId)}/charges/${seg(chargeId)}/pay`, { simulate });
  }

  /* Proposals, which are also the contract (root docs/32 §5.2). A prospect reaches these and nothing else. */

  /* ── the conversation (root docs/36 §5) ── */

  messages(tenant: string, before?: string | null) {
    return this.http.get<ConversationPage>(tenant, before ? `/messages?before=${seg(before)}` : '/messages');
  }

  sendMessage(tenant: string, body: string) {
    return this.http.post<ConversationMessage>(tenant, '/messages', { body });
  }

  markMessagesRead(tenant: string) {
    return this.http.post<{ unread: number }>(tenant, '/messages/read', {});
  }

  realtime(tenant: string) {
    return this.http.get<RealtimeConfig>(tenant, '/realtime');
  }

  /** Pusher's signature for the person's own channel; the CRM refuses any other. */
  broadcastAuth(tenant: string, socketId: string, channelName: string) {
    return this.http.post<{ auth: string }>(tenant, '/broadcasting/auth', { socket_id: socketId, channel_name: channelName });
  }

  proposals(tenant: string) {
    return this.http.get<ProposalRow[] | { proposals: ProposalRow[] }>(tenant, '/proposals');
  }

  proposal(tenant: string, id: string) {
    return this.http.get<ProposalDetail>(tenant, `/proposals/${seg(id)}`);
  }

  acceptProposal(tenant: string, id: string, body: AcceptBody) {
    return this.http.post<ProposalDetail & { relationship?: Relationship }>(tenant, `/proposals/${seg(id)}/accept`, body);
  }

  declineProposal(tenant: string, id: string, reason: string | null) {
    return this.http.post<ProposalDetail>(tenant, `/proposals/${seg(id)}/decline`, reason ? { reason } : {});
  }

  /** The document as sent (`pdf`) or with its acceptance page (`signed-pdf`), as bytes. */
  proposalPdf(tenant: string, id: string, which: 'pdf' | 'signed-pdf') {
    return this.http.blob(tenant, `/proposals/${seg(id)}/${which}`);
  }

  /** `{ <group_id>: <option_id> | null }`: null goes back to the suggestion. */
  setGuestDishes(tenant: string, eventId: string, guestId: string, dishes: Record<string, string | null>) {
    return this.http.put<MenuView>(tenant, `/events/${seg(eventId)}/guests/${seg(guestId)}/dishes`, dishes);
  }
}
