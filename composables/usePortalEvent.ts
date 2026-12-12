import { ApiError } from '~/infrastructure/http/request';
import type { PlanSaveResult } from '~/services/PortalService';
import type { PlanDocument } from '~/types/plans';
import type { GuestDraft, PortalEventDetail, PortalGuest } from '~/types/portal';

/**
 * One event as its client sees it (docs/29 §5.7, §6 screen 4): the plan,
 * the guests and the seating. Every change refetches the event (or takes
 * the fresh one the server answers with), so the seat map and the counters
 * never drift from what was saved.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const usePortalEvent = () => {
  const { $services } = useNuxtApp();
  const describe = useErrorText();

  const tenant = ref('');
  const detail = ref<PortalEventDetail | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  /** The machine reason of the last refusal (`released`, `seat_taken`, …). */
  const code = ref<string | null>(null);
  const missing = ref(false);
  /** Why the event could not be loaded: a prospect's 403 `not_a_client` reads differently (root docs/32 §5.1). */
  const failure = ref<unknown>(null);

  const load = async (business: string, id: string): Promise<void> => {
    tenant.value = business;
    loading.value = true;
    error.value = null;
    missing.value = false;
    failure.value = null;
    try {
      detail.value = await $services.portal.event(business, id);
    } catch (e) {
      failure.value = e;
      if (e instanceof ApiError && (e.status === 404 || e.status === 403)) missing.value = true;
      error.value = describe(e);
    } finally {
      loading.value = false;
    }
  };

  const reload = async (): Promise<void> => {
    if (!detail.value) return;
    try {
      detail.value = await $services.portal.event(tenant.value, detail.value.id);
    } catch (e) {
      error.value = describe(e);
    }
  };

  /** Runs one change; null when the server refused, with its words in `error`. */
  const act = async <T>(action: () => Promise<T>): Promise<T | null> => {
    saving.value = true;
    error.value = null;
    code.value = null;
    try {
      return await action();
    } catch (e) {
      error.value = describe(e);
      code.value = e instanceof ApiError ? e.code : null;
      // The business switched this part off meanwhile (docs/30 §3.3): fetch the event, and with it the tabs.
      if (code.value === 'module_off') void reload();
      return null;
    } finally {
      saving.value = false;
    }
  };

  const eventId = () => detail.value!.id;

  const addGuests = async (guests: GuestDraft[]): Promise<PortalGuest[] | null> => {
    const created = await act(() => $services.portal.addGuests(tenant.value, eventId(), guests));
    if (created) await reload();
    return created;
  };

  const updateGuest = async (guestId: string, draft: GuestDraft): Promise<boolean> => {
    const updated = await act(() => $services.portal.updateGuest(tenant.value, guestId, draft));
    if (updated !== null) await reload();
    return updated !== null;
  };

  const removeGuest = async (guestId: string): Promise<boolean> => {
    const done = await act(async () => {
      await $services.portal.removeGuest(tenant.value, guestId);
      return true;
    });
    if (done) await reload();
    return done !== null;
  };

  /** Seats a guest, or (null) empties the seat. */
  const seat = async (seatId: string, guestId: string | null): Promise<boolean> => {
    const done = await act(async () => {
      const fresh = await $services.portal.seat(tenant.value, eventId(), seatId, guestId);
      return fresh ?? true;
    });
    if (done && typeof done === 'object') detail.value = done;
    else if (done) await reload();
    return done !== null;
  };

  const savePlan = async (baseVersion: number, document: PlanDocument, unseatConfirmed = false): Promise<PlanSaveResult> => {
    const structureVersion = detail.value?.structure?.version ?? null;
    saving.value = true;
    try {
      const result = await $services.portal.savePlan(tenant.value, eventId(), baseVersion, document, structureVersion, unseatConfirmed);
      if (result.ok) {
        if (result.detail) detail.value = result.detail;
        else await reload();
      }
      return result;
    } finally {
      saving.value = false;
    }
  };

  return {
    tenant, detail, loading, saving, error, code, missing, failure,
    load, reload, addGuests, updateGuest, removeGuest, seat, savePlan,
  };
};

export type PortalEventStore = ReturnType<typeof usePortalEvent>;
