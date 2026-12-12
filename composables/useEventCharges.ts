import { ApiError } from '~/infrastructure/http/request';
import type { ChargesView, PayResult, SimulatedOutcome } from '~/types/payments';
import { applyPayResult } from '~/utils/payments';

export interface EventChargesOptions {
  /**
   * The event changed under the payments: the business switched them off
   * (403 `module_off`) or released the event (409 `released`). The event
   * screen reloads the event, and with it its tabs.
   */
  onEventChanged?: () => void;
}

/**
 * One event's charges and their simulated payment (root docs/31 §4.4, §6).
 * No money moves, and nothing here ever asks for card or bank data: a
 * payment is the person choosing which outcome to simulate.
 *
 * A decline is not an error: the server answers 200 with `outcome:
 * declined`, records the attempt and leaves the charge pending. Refusals,
 * each in this app's words:
 * - 409 `charge_closed`: paid or cancelled meanwhile; the list is reloaded;
 * - 409 `released`: the event is closed; the event is reloaded;
 * - 409 `payments_unavailable`: simulated payments are off on this server;
 * - 403 `module_off`: the business switched payments off.
 *
 * Explicit `load()`: nothing is fetched at call time.
 */
export const useEventCharges = (options: EventChargesOptions = {}) => {
  const { $services } = useNuxtApp();
  const { t } = useI18n();
  const describe = useErrorText();

  const tenant = ref('');
  const eventId = ref('');
  const view = ref<ChargesView | null>(null);
  const loading = ref(false);
  const paying = ref(false);
  const error = ref<string | null>(null);
  const code = ref<string | null>(null);

  const load = async (business: string, id: string): Promise<void> => {
    tenant.value = business;
    eventId.value = id;
    loading.value = true;
    error.value = null;
    try {
      view.value = await $services.portal.charges(business, id);
    } catch (e) {
      error.value = describe(e);
    } finally {
      loading.value = false;
    }
  };

  const reload = async (): Promise<void> => {
    if (!eventId.value) return;
    try {
      view.value = await $services.portal.charges(tenant.value, eventId.value);
    } catch (e) {
      error.value = describe(e);
    }
  };

  /** A simulated payment. Null when refused, with the reason in `error` and `code`. */
  const pay = async (chargeId: string, simulate: SimulatedOutcome): Promise<PayResult | null> => {
    paying.value = true;
    error.value = null;
    code.value = null;
    try {
      const result = await $services.portal.payCharge(tenant.value, eventId.value, chargeId, simulate);
      if (view.value) view.value = applyPayResult(view.value, result);
      return result;
    } catch (e) {
      code.value = e instanceof ApiError ? e.code : null;
      error.value = code.value && ['charge_closed', 'released', 'payments_unavailable', 'module_off'].includes(code.value)
        ? t(`errors.${code.value}`)
        : describe(e);
      if (code.value === 'module_off' || code.value === 'released') options.onEventChanged?.();
      // Awaited: `paying` holds the buttons until the list on screen is the fresh one.
      if (code.value === 'charge_closed' || code.value === 'released') await reload();
      return null;
    } finally {
      paying.value = false;
    }
  };

  return { tenant, eventId, view, loading, paying, error, code, load, reload, pay };
};

export type EventChargesStore = ReturnType<typeof useEventCharges>;
