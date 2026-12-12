/**
 * Proposals as the person reads them in the portal (root docs/32 §5.2). A
 * proposal is also the contract: accepting it is signing it (§1). Amounts
 * are decimal strings, as the CRM sends them; days are `YYYY-MM-DD` as the
 * business writes them.
 */

/** The states the portal shows. `expired` is computed by the server from `valid_until`. */
export const PROPOSAL_STATES = ['sent', 'accepted', 'declined', 'expired'] as const;
export type ProposalState = typeof PROPOSAL_STATES[number];

/** One row of `GET /proposals`, newest first. Drafts and withdrawn ones never reach the portal. */
export interface ProposalRow {
  id: string;
  /** `<prefix>-<year>-<0001>`; a new version keeps it. */
  number: string;
  version: number;
  title: string;
  state: ProposalState;
  total: string;
  currency: string | null;
  valid_until: string | null;
  sent_at: string | null;
  accepted_at: string | null;
}

export interface ProposalLine {
  /** `space`, `menu`, `extra`, `custom` or `discount` (whose total is negative). */
  kind: string;
  description: string;
  quantity: string;
  unit_price: string;
  total: string;
}

export interface ProposalEvent {
  space: string | null;
  starts_on: string | null;
  ends_on: string | null;
  guests_estimate: number | null;
}

/** A payment the plan will ask for once accepted (docs/31 plan rule: the balance absorbs the rest). */
export interface ProposalScheduleItem {
  description: string;
  amount: string;
  due_on: string | null;
}

export interface ProposalAcceptance {
  signer_name: string;
  /** `portal`: signed here; `staff`: recorded by the business (on paper, by phone). */
  via: 'portal' | 'staff';
  accepted_at: string | null;
}

export interface ProposalDetail extends ProposalRow {
  lines: ProposalLine[];
  subtotal: string;
  /** A positive number: what the discount lines take off. */
  discount_total: string;
  tax_rate: string | null;
  tax_total: string;
  event: ProposalEvent | null;
  schedule: ProposalScheduleItem[];
  terms: string | null;
  /** Present when the sent document exists. Never linked: it needs the portal token. */
  pdf_url: string | null;
  /** The SHA-256 of the document shown; accepting sends it back (409 `proposal_changed` otherwise). */
  pdf_sha256: string | null;
  /** Accepted proposals only. */
  signed_pdf_url: string | null;
  acceptance: ProposalAcceptance | null;
  can: { accept: boolean; decline: boolean };
  decline_reason: string | null;
}

/** What the person is to this business (`GET /me`, docs/32 §5.1). */
export type Relationship = 'prospect' | 'client';

/** `POST /proposals/{id}/accept`: the detail, and whether the acceptance made the person a client. */
export interface AcceptResult {
  proposal: ProposalDetail;
  relationship: Relationship | null;
}

export interface AcceptBody {
  signer_name: string;
  agree: true;
  document_sha256: string;
}
