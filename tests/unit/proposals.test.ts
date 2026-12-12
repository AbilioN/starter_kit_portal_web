import { describe, expect, it } from 'vitest';
import { normaliseAcceptResult, normaliseProposal, normaliseProposals } from '~/services/PortalService';
import type { ProposalDetail } from '~/types/proposals';
import { opensPortal, relationshipFromLevel } from '~/utils/business';
import {
  canAnswer, formatQuantity, hasDiscount, hasTax, isProposalRefusal, shortHash, signReady, SIGNER_NAME_MAX,
  termsParagraphs, waitingCount,
} from '~/utils/proposals';

const SHA = 'a'.repeat(56) + '0123abcd';

/** A detail as the CRM sends it (root docs/32 §5.2). */
const raw = (over: Record<string, unknown> = {}) => ({
  id: 'p1', number: 'P-2027-0001', version: 2, title: 'Wedding at the terrace', state: 'sent', total: '2952.00', currency: 'EUR',
  valid_until: '2027-02-01', sent_at: '2027-01-15T10:00:00+00:00', accepted_at: null,
  lines: [
    { kind: 'space', description: 'Terrace', quantity: '1.00', unit_price: '2000.00', total: '2000.00' },
    { kind: 'menu', description: 'Seaside menu', quantity: '10.00', unit_price: '60.00', total: '600.00' },
    { kind: 'discount', description: 'Early booking', quantity: '1.00', unit_price: '-200.00', total: '-200.00' },
  ],
  subtotal: '2600.00', discount_total: '200.00', tax_rate: '23.00', tax_total: '552.00',
  event: { space: 'Terrace', starts_on: '2027-06-12', ends_on: '2027-06-12', guests_estimate: 10 },
  schedule: [
    { description: 'Deposit (30%)', amount: '885.60', due_on: '2027-01-22' },
    { description: 'Balance', amount: '2066.40', due_on: '2027-05-13' },
  ],
  terms: 'Payment as scheduled.\n\nCancellation: the deposit is kept.',
  pdf_url: 'http://localhost:8006/api/portal/v1/proposals/p1/pdf', pdf_sha256: SHA, signed_pdf_url: null,
  acceptance: null, can: { accept: true, decline: true }, decline_reason: null,
  ...over,
});

describe('normaliseProposals', () => {
  it('keeps the four states the portal shows, in the server\'s order, and drops drafts, withdrawn and unknown ones', () => {
    const rows = normaliseProposals([
      raw({ id: 'a' }), raw({ id: 'b', state: 'draft' }), raw({ id: 'c', state: 'withdrawn' }),
      raw({ id: 'd', state: 'expired' }), raw({ id: 'e', state: 'something_new' }), raw({ id: 'f', state: 'accepted' }),
    ]);
    expect(rows.map(r => [r.id, r.state])).toEqual([['a', 'sent'], ['d', 'expired'], ['f', 'accepted']]);
  });

  it('reads a wrapped list too', () => {
    expect(normaliseProposals({ proposals: [raw()] })).toHaveLength(1);
    expect(normaliseProposals(null)).toEqual([]);
  });
});

describe('normaliseProposal', () => {
  it('fills every part and keeps the discount as a positive total', () => {
    const p = normaliseProposal(raw({ discount_total: '-200.00' }) as unknown as ProposalDetail);
    expect(p.lines.map(l => [l.kind, l.total])).toEqual([['space', '2000.00'], ['menu', '600.00'], ['discount', '-200.00']]);
    expect(p.discount_total).toBe('200.00');
    expect(p.event).toEqual({ space: 'Terrace', starts_on: '2027-06-12', ends_on: '2027-06-12', guests_estimate: 10 });
    expect(p.schedule).toHaveLength(2);
    expect(p.pdf_sha256).toBe(SHA);
    expect(p.can).toEqual({ accept: true, decline: true });
  });

  it('reads a space given as an object, and no event when the proposal names none', () => {
    expect(normaliseProposal(raw({ event: { space: { id: 'r1', name: 'Hall' }, starts_on: null, ends_on: null, guests_estimate: null } }) as unknown as ProposalDetail).event)
      .toEqual({ space: 'Hall', starts_on: null, ends_on: null, guests_estimate: null });
    expect(normaliseProposal(raw({ event: null }) as unknown as ProposalDetail).event).toBeNull();
    expect(normaliseProposal(raw({ event: { space: null, starts_on: null, ends_on: null, guests_estimate: null } }) as unknown as ProposalDetail).event).toBeNull();
  });

  it('offers the signed copy only once accepted, and reads the acceptance', () => {
    const sent = normaliseProposal(raw({ signed_pdf_url: 'http://x/signed-pdf' }) as unknown as ProposalDetail);
    expect(sent.signed_pdf_url).toBeNull();
    const accepted = normaliseProposal(raw({
      state: 'accepted', accepted_at: '2027-01-16T09:30:00+00:00', signed_pdf_url: 'http://x/signed-pdf',
      acceptance: { signer_name: 'Ana Lopes', via: 'portal', accepted_at: '2027-01-16T09:30:00+00:00' },
      can: { accept: false, decline: false },
    }) as unknown as ProposalDetail);
    expect(accepted.signed_pdf_url).toBe('http://x/signed-pdf');
    expect(accepted.acceptance).toEqual({ signer_name: 'Ana Lopes', via: 'portal', accepted_at: '2027-01-16T09:30:00+00:00' });
  });

  it('falls back to the state when `can` is missing', () => {
    expect(normaliseProposal(raw({ can: undefined }) as unknown as ProposalDetail).can).toEqual({ accept: true, decline: true });
    expect(normaliseProposal(raw({ can: undefined, state: 'expired' }) as unknown as ProposalDetail).can).toEqual({ accept: false, decline: false });
  });

  it('refuses a proposal the portal never shows as not found', () => {
    expect(() => normaliseProposal(raw({ state: 'withdrawn' }) as unknown as ProposalDetail)).toThrow(expect.objectContaining({ status: 404 }));
  });
});

describe('normaliseAcceptResult', () => {
  it('reads the detail with `relationship` beside it, or wrapped', () => {
    const flat = normaliseAcceptResult({ ...raw({ state: 'accepted', can: { accept: false, decline: false } }), relationship: 'client' });
    expect(flat.relationship).toBe('client');
    expect(flat.proposal.state).toBe('accepted');
    const wrapped = normaliseAcceptResult({ proposal: raw({ state: 'accepted' }), relationship: 'prospect' });
    expect(wrapped.relationship).toBe('prospect');
    expect(normaliseAcceptResult(raw({ state: 'accepted' })).relationship).toBeNull();
  });
});

describe('what the proposal screen offers', () => {
  const p = normaliseProposal(raw() as unknown as ProposalDetail);

  it('lets the person answer only a sent proposal the server says they may', () => {
    expect(canAnswer(p)).toEqual({ accept: true, decline: true });
    expect(canAnswer({ ...p, can: { accept: false, decline: true } })).toEqual({ accept: false, decline: true });
    expect(canAnswer({ ...p, state: 'expired' })).toEqual({ accept: false, decline: false });
  });

  it('enables "Accept and sign" only with a name and the box ticked', () => {
    expect(signReady('Ana Lopes', true)).toBe(true);
    expect(signReady('Ana Lopes', false)).toBe(false);
    expect(signReady('   ', true)).toBe(false);
    expect(signReady('x'.repeat(SIGNER_NAME_MAX + 1), true)).toBe(false);
  });

  it('knows the four refusals that reload the proposal', () => {
    expect(['proposal_changed', 'proposal_expired', 'proposal_closed', 'date_taken'].every(isProposalRefusal)).toBe(true);
    expect(isProposalRefusal('not_a_client')).toBe(false);
    expect(isProposalRefusal(null)).toBe(false);
  });

  it('shows tax and discount rows only when there is one', () => {
    expect(hasTax(p)).toBe(true);
    expect(hasTax({ tax_rate: null, tax_total: '0.00' })).toBe(false);
    expect(hasDiscount(p)).toBe(true);
    expect(hasDiscount({ discount_total: '0.00' })).toBe(false);
  });

  it('writes quantities without trailing zeros', () => {
    expect(formatQuantity('1.00', 'en')).toBe('1');
    expect(formatQuantity('120.00', 'en')).toBe('120');
    expect(formatQuantity('2.50', 'en')).toBe('2.5');
    expect(formatQuantity('2.50', 'fr')).toBe('2,5');
  });

  it('shortens a hash for the eye, keeping both ends', () => {
    expect(shortHash(SHA)).toBe(`${SHA.slice(0, 8)}…0123abcd`);
    expect(shortHash(null)).toBe('');
  });

  it('splits the terms into paragraphs on blank lines', () => {
    expect(termsParagraphs('One.\r\nStill one.\n\n\nTwo.\n')).toEqual(['One.\nStill one.', 'Two.']);
    expect(termsParagraphs(null)).toEqual([]);
  });

  it('counts the proposals waiting for an answer', () => {
    expect(waitingCount([{ state: 'sent' }, { state: 'accepted' }, { state: 'sent' }, { state: 'expired' }])).toBe(2);
  });
});

describe('prospect mode (root docs/32 §5.1)', () => {
  const portal = { api_base_url: 'http://localhost:8006/api/portal/v1', tenant: 'tenant-b' };

  it('opens a business for a client, and for an interested link only when the platform gives a portal', () => {
    expect(opensPortal({ level: 'client', portal })).toBe(true);
    expect(opensPortal({ level: 'interested', portal })).toBe(true);
    expect(opensPortal({ level: 'interested', portal: null })).toBe(false);
    expect(opensPortal({ level: 'ended', portal })).toBe(false);
  });

  it('reads the relationship from the link until the CRM says it', () => {
    expect(relationshipFromLevel('client')).toBe('client');
    expect(relationshipFromLevel('interested')).toBe('prospect');
    expect(relationshipFromLevel('ended')).toBeNull();
    expect(relationshipFromLevel(undefined)).toBeNull();
  });
});
