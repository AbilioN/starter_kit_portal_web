import type { PortalClient } from '~/infrastructure/http/PortalClient';
import type { PlanDocument, PlanElementType } from '~/types/plans';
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
}
