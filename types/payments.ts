/**
 * Charges on an event and their simulated payment (root docs/31 §4). No
 * money moves: a payment here is a simulation, and every screen says so.
 * Amounts are decimal strings, as the CRM sends them.
 */

export type ChargeState = 'pending' | 'paid' | 'cancelled';

export interface Charge {
  id: string;
  description: string;
  amount: string;
  currency: string | null;
  /** A day as the venue writes it (`YYYY-MM-DD`), or null. */
  due_on: string | null;
  state: ChargeState;
  /** Pending and due before today in the business's time zone; computed by the server. */
  overdue: boolean;
  paid_at: string | null;
  /** `portal`: a client's simulated payment; `manual`: marked paid by the business. */
  paid_via: 'portal' | 'manual' | null;
  reference: string | null;
}

export interface ChargeTotals {
  total: string;
  paid: string;
  outstanding: string;
  overdue: string;
}

export interface ChargesView {
  /** Always true in this version: the only provider is the simulation. */
  simulated: boolean;
  currency: string | null;
  charges: Charge[];
  totals: ChargeTotals;
}

export type SimulatedOutcome = 'succeed' | 'decline';

export interface PayResult {
  outcome: 'succeeded' | 'declined';
  reason?: string | null;
  charge: Charge;
  totals: ChargeTotals;
}
