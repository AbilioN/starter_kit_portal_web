import type { Charge, ChargesView, PayResult } from '~/types/payments';

/**
 * What the Payments tab shows (root docs/31 §4.4, §6). The server decides
 * every state and total; these helpers only read them.
 */

/** The state to show: a pending charge past its due date reads as overdue. */
export type ChargeStatus = 'paid' | 'overdue' | 'pending' | 'cancelled';

export const chargeStatus = (charge: Pick<Charge, 'state' | 'overdue'>): ChargeStatus => {
  if (charge.state === 'paid') return 'paid';
  if (charge.state === 'cancelled') return 'cancelled';
  return charge.overdue ? 'overdue' : 'pending';
};

/** Whether the client may pay it: pending, on an event whose payments are open. */
export const canPay = (charge: Pick<Charge, 'state'>, editable: boolean): boolean => editable && charge.state === 'pending';

/** The view after a payment attempt: the charge and the totals the server answered, in place. */
export const applyPayResult = (view: ChargesView, result: Pick<PayResult, 'charge' | 'totals'>): ChargesView => ({
  ...view,
  charges: view.charges.map(charge => (charge.id === result.charge.id ? result.charge : charge)),
  totals: result.totals,
});

/** A positive amount: the overdue total is shown only then. */
export const isPositive = (amount: string | null | undefined): boolean => Number(amount ?? 0) > 0;
