import type { ProposalDetail, ProposalRow, ProposalState } from '~/types/proposals';

/**
 * What the proposal screens show (root docs/32 §8). The server decides
 * every state, total and permission; these helpers only read them.
 */

/** The chip per state: "Waiting for you", "Accepted", "Declined", "Expired". */
export const PROPOSAL_CHIP: Record<ProposalState, { color: string; icon: string }> = {
  sent: { color: 'warning', icon: 'mdi-clock-outline' },
  accepted: { color: 'success', icon: 'mdi-check-decagram-outline' },
  declined: { color: 'grey', icon: 'mdi-close-circle-outline' },
  expired: { color: 'grey', icon: 'mdi-calendar-remove-outline' },
};

/** Proposals waiting for the person's answer: the home counts them. */
export const waitingCount = (rows: Pick<ProposalRow, 'state'>[]): number => rows.filter(row => row.state === 'sent').length;

/** May the person accept or decline it now? The server's `can`, and only while it is sent. */
export const canAnswer = (detail: Pick<ProposalDetail, 'state' | 'can'>) => ({
  accept: detail.state === 'sent' && detail.can.accept,
  decline: detail.state === 'sent' && detail.can.decline,
});

/** The longest name a signature keeps (`proposal_acceptances.signer_name`). */
export const SIGNER_NAME_MAX = 160;
/** The longest reason a decline keeps. */
export const DECLINE_REASON_MAX = 500;

/** "Accept and sign" is enabled only with a name and the box ticked. */
export const signReady = (name: string, agreed: boolean): boolean => {
  const trimmed = name.trim();
  return agreed && trimmed.length > 0 && trimmed.length <= SIGNER_NAME_MAX;
};

/**
 * The 409s an answer can meet (docs/32 §5.2). Each one reloads the
 * proposal: what was on screen is no longer what the business holds.
 */
export const PROPOSAL_REFUSALS = ['proposal_changed', 'proposal_expired', 'proposal_closed', 'date_taken'] as const;
export type ProposalRefusal = typeof PROPOSAL_REFUSALS[number];

export const isProposalRefusal = (code: string | null | undefined): code is ProposalRefusal =>
  !!code && (PROPOSAL_REFUSALS as readonly string[]).includes(code);

/** A decimal quantity as people write it: `1`, `120`, `2.5`. */
export const formatQuantity = (value: string | number | null | undefined, locale: string): string => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n.toLocaleString(locale, { maximumFractionDigits: 2 }) : String(value ?? '');
};

/** A rate as written, without trailing zeros: `23.00` → `23`, `6.50` → `6.5`. */
export const formatRate = (value: string | null | undefined, locale: string): string => formatQuantity(value, locale);

/** The tax row is shown only when there is a tax. */
export const hasTax = (detail: Pick<ProposalDetail, 'tax_rate' | 'tax_total'>): boolean =>
  Number(detail.tax_rate ?? 0) > 0 || Number(detail.tax_total ?? 0) > 0;

/** The discount row is shown only when there is a discount. */
export const hasDiscount = (detail: Pick<ProposalDetail, 'discount_total'>): boolean => Number(detail.discount_total ?? 0) > 0;

/** A short form of a document's SHA-256, for people to compare by eye: the first and last 8 characters. */
export const shortHash = (hash: string | null | undefined): string =>
  !hash ? '' : hash.length <= 20 ? hash : `${hash.slice(0, 8)}…${hash.slice(-8)}`;

/** The terms as paragraphs: blank lines split them, single line breaks stay inside one. */
export const termsParagraphs = (terms: string | null | undefined): string[] =>
  (terms ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
