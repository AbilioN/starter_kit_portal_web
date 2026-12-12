import { describe, expect, it } from 'vitest';
import { normaliseCharges, normalisePayResult } from '~/services/PortalService';
import type { Charge, ChargesView } from '~/types/payments';
import { applyPayResult, canPay, chargeStatus } from '~/utils/payments';

const charge = (over: Partial<Charge> = {}): Charge => ({
  id: 'c1', description: 'Deposit', amount: '500.00', currency: 'EUR', due_on: '2027-01-10', state: 'pending',
  overdue: false, paid_at: null, paid_via: null, reference: null, ...over,
});

describe('chargeStatus', () => {
  it('reads paid, overdue and pending from the server\'s state and flag', () => {
    expect(chargeStatus(charge({ state: 'paid', overdue: true }))).toBe('paid');
    expect(chargeStatus(charge({ overdue: true }))).toBe('overdue');
    expect(chargeStatus(charge())).toBe('pending');
  });
});

describe('canPay', () => {
  it('offers Pay only on a pending charge of an open event', () => {
    expect(canPay(charge(), true)).toBe(true);
    expect(canPay(charge(), false)).toBe(false);
    expect(canPay(charge({ state: 'paid' }), true)).toBe(false);
  });
});

describe('applyPayResult', () => {
  it('replaces the charge and the totals with what the server answered', () => {
    const view: ChargesView = {
      simulated: true, currency: 'EUR',
      charges: [charge(), charge({ id: 'c2', description: 'Balance', amount: '1500.00' })],
      totals: { total: '2000.00', paid: '0.00', outstanding: '2000.00', overdue: '0.00' },
    };
    const paid = charge({ state: 'paid', paid_via: 'portal', reference: 'SIM-ABCDEF123456', paid_at: '2027-01-02T10:00:00+00:00' });
    const next = applyPayResult(view, { charge: paid, totals: { total: '2000.00', paid: '500.00', outstanding: '1500.00', overdue: '0.00' } });
    expect(next.charges.map(c => [c.id, c.state])).toEqual([['c1', 'paid'], ['c2', 'pending']]);
    expect(next.totals.outstanding).toBe('1500.00');
    expect(view.charges[0]!.state).toBe('pending'); // the old view is untouched
  });
});

describe('normalising the answers', () => {
  it('leaves cancelled charges out and fills defaults', () => {
    const view = normaliseCharges({
      currency: 'EUR',
      charges: [
        { id: 'a', description: 'Deposit', amount: 500, state: 'pending', overdue: 1 },
        { id: 'b', description: 'Old', amount: '10.00', state: 'cancelled' },
      ],
      totals: { total: '500.00' },
    } as unknown as ChargesView);
    expect(view.simulated).toBe(true);
    expect(view.charges.map(c => c.id)).toEqual(['a']);
    expect(view.charges[0]).toMatchObject({ amount: '500', overdue: false, due_on: null, paid_via: null, reference: null });
    expect(view.totals).toEqual({ total: '500.00', paid: '0.00', outstanding: '0.00', overdue: '0.00' });
  });

  it('keeps a decline\'s reason, which arrives in the person\'s language', () => {
    const result = normalisePayResult({ outcome: 'declined', reason: 'Recusa simulada', charge: charge(), totals: {} } as never);
    expect(result).toMatchObject({ outcome: 'declined', reason: 'Recusa simulada' });
    expect(normalisePayResult({ outcome: 'succeeded', charge: charge({ state: 'paid' }), totals: {} } as never).reason).toBeNull();
  });

  it('reads anything but succeeded as a decline', () => {
    const result = normalisePayResult({ outcome: 'weird', charge: charge(), totals: {} } as never);
    expect(result.outcome).toBe('declined');
  });
});
