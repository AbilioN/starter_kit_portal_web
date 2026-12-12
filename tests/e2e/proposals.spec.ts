import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { formatMoney } from '../../utils/format';
import { Crm } from './support/crm';
import { TENANT, unique } from './support/env';
import { becomesClient, inquire, links, listed, registerVerified, type Person } from './support/platform';
import { signIn } from './support/session';

/**
 * Root docs/32 §9 for the web portal: a prospect (someone who wrote to the
 * business from the directory) opens the business in prospect mode, reads
 * the proposal the business sent, accepts and signs it, and becomes a
 * client with the event. A second prospect meets a proposal replaced while
 * they were signing it, and declines the new version with a reason.
 *
 * The business side is prepared through the CRM's admin API (§5.3): a
 * space, a draft with a space line, a per-guest line and a discount, a tax
 * rate, payment terms and terms, then Send, which places a hold on the
 * date and snapshots the PDF.
 */
const run = unique();
let crm: Crm;

const pad = (n: number) => String(n).padStart(2, '0');
const day = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

type Json = Record<string, any>;

/** A prospect: an account that wrote to the business, with the deal the inquiry made. */
const prospect = async (name: string): Promise<{ person: Person; dealId: string }> => {
  const person = await registerVerified(name);
  await inquire(person, TENANT, `Could you send us a proposal? (${run})`);
  const contact = await crm.contactByEmail(person.email);
  if (!contact) throw new Error('the inquiry made no contact');
  const [deal] = await crm.dealsOf(contact.id);
  return { person, dealId: deal.id };
};

/** A sent proposal (§4.1): a draft, its lines and terms, then Send. */
const sentProposal = async (dealId: string, header: Json, lines: Json[]): Promise<Json> => {
  const draft = (await crm.call('POST', `/deals/${dealId}/proposals`, header)).data;
  await crm.call('PATCH', `/proposals/${draft.id}`, {
    tax_rate: '23.00',
    payment_terms: { deposit_percent: 30, deposit_due_days: 7, instalments: 0, balance_due_days_before: 30 },
    terms: `Payment as scheduled below.\n\nCancellation: the deposit is kept (${run}).`,
    lines,
  });
  await crm.call('POST', `/proposals/${draft.id}/send`);
  return (await crm.call('GET', `/proposals/${draft.id}`)).data;
};

test.beforeAll(async () => {
  crm = await Crm.owner();
  await crm.publish({ name: `Villa ${run}`, kind: 'weddings', city: 'Cascais' });
  await listed(TENANT);
  // Where an accepted deal goes when the pipeline names no stage (§4.4).
  await crm.grantingStage();
});

test('a prospect opens the business, reads the proposal, accepts and signs it, and becomes a client with the event', async ({ page }) => {
  const { person, dealId } = await prospect(`Prospect ${run}`);
  const space = (await crm.call('POST', '/resources', { name: `Terrace ${run}` })).data;
  const proposal = await sentProposal(dealId, {
    title: `Wedding ${run}`, resource_id: space.id, starts_on: day(120), ends_on: day(120), guests_estimate: 80,
  }, [
    { kind: 'space', ref: space.id, description: 'The terrace for the day', quantity: '1', unit_price: '2000.00', per_guest: false },
    { kind: 'custom', description: 'Welcome drink', quantity: '1', unit_price: '5.00', per_guest: true },
    { kind: 'discount', description: 'Early booking', quantity: '1', unit_price: '200.00', per_guest: false },
  ]);
  // 2000 + 80 × 5 = 2400; less 200 = 2200; 23% tax = 506; total 2706.
  expect(Number(proposal.total)).toBe(2706);
  // Send placed a hold on the date (§4.1); the booking is the client's event once accepted.
  expect(proposal.booking, 'Send placed a hold on the date').toMatchObject({ state: 'held' });
  const eventId: string = proposal.booking.id;
  const money = (amount: string | number) => formatMoney(amount, proposal.currency, 'en');

  // The platform opens the business for an interested link (docs/32 §5.1).
  const link = (await links(person)).find(l => l.tenant === TENANT);
  expect(link).toMatchObject({ level: 'interested' });
  expect(link?.portal).toBeTruthy();

  await signIn(page, person);
  await page.goto('/businesses');
  await expect(page.getByTestId(`business-level-${TENANT}`)).toContainText('Request sent');
  await page.getByTestId(`business-open-${TENANT}`).click();

  // Prospect mode: only what the server lists, here the proposals.
  await expect(page.getByTestId('business-home')).toBeVisible();
  await expect(page.getByTestId('prospect-intro')).toBeVisible();
  await expect(page.getByTestId('home-section-proposals')).toBeVisible();
  await expect(page.getByTestId('home-section-events')).toHaveCount(0);
  const row = page.getByTestId('home-section-proposals').getByTestId('proposal-row');
  await expect(row).toHaveAttribute('data-state', 'sent');
  await expect(row).toContainText('Waiting for you');
  await expect(row.getByTestId('proposal-row-total')).toHaveText(money(proposal.total));

  // Anything else is for clients: said so, with the way back to the proposals.
  await page.goto(`/b/${TENANT}/events`);
  await expect(page.getByTestId('not-yet-client')).toContainText('Available once you are a client');
  await page.getByTestId('not-yet-client-proposals').click();
  await page.getByTestId('proposal-row').first().click();
  await expect(page).toHaveURL(new RegExp(`/b/${TENANT}/proposals/${proposal.id}$`));

  // The proposal: lines, totals, the event, the payment schedule and the terms.
  await expect(page.getByTestId('proposal-title')).toHaveText(`Wedding ${run}`);
  await expect(page.getByTestId('proposal-number')).toContainText(`${proposal.number} · version 1`);
  await expect(page.getByTestId('proposal-line')).toHaveCount(3);
  await expect(page.getByTestId('proposal-line').filter({ hasText: 'Welcome drink' }).getByTestId('proposal-line-total')).toHaveText(money(400));
  await expect(page.getByTestId('proposal-subtotal')).toHaveText(money(2400));
  await expect(page.getByTestId('proposal-discount')).toHaveText(money(-200));
  await expect(page.getByTestId('proposal-tax')).toHaveText(money(506));
  await expect(page.getByTestId('proposal-total')).toHaveText(money(2706));
  await expect(page.getByTestId('proposal-event-space')).toHaveText(`Terrace ${run}`);
  await expect(page.getByTestId('proposal-event-guests')).toHaveText('80 guests');
  await expect(page.getByTestId('proposal-schedule-row')).toHaveCount(2);
  await expect(page.getByTestId('proposal-terms')).toContainText(`Cancellation: the deposit is kept (${run}).`);

  // The PDF comes from the portal API with the portal token, and opens from memory in a new tab.
  // Headless Chromium downloads a PDF instead of showing it, so the bytes are read from that
  // download (Playwright reports an empty body for this chunked response read as a blob).
  const popup = page.waitForEvent('popup');
  const pdf = page.waitForResponse(r => r.url().includes(`/proposals/${proposal.id}/pdf`) && r.request().method() === 'GET');
  await page.getByTestId('proposal-pdf').click();
  const answer = await pdf;
  expect(answer.status()).toBe(200);
  expect(answer.headers()['content-type']).toContain('application/pdf');
  expect(answer.request().headers().authorization).toMatch(/^Bearer /);
  const tab = await popup;
  const download = await tab.waitForEvent('download');
  expect(readFileSync(await download.path()).subarray(0, 5).toString()).toBe('%PDF-');
  await tab.close();
  await expect(page.getByTestId('proposal-pdf-error')).toHaveCount(0);

  // Accept and sign: the account's name, the box, and the hash of the document shown.
  await page.getByTestId('proposal-accept').click();
  const dialog = page.getByTestId('accept-dialog');
  await expect(dialog.getByTestId('accept-name').locator('input')).toHaveValue(person.name);
  await expect(dialog.getByTestId('accept-sign')).toBeDisabled();
  await expect(dialog.getByTestId('accept-fingerprint')).toHaveAttribute('data-sha', proposal.pdf_sha256);
  const signer = `${person.name} Lopes`;
  await dialog.getByTestId('accept-name').locator('input').fill(signer);
  await dialog.getByTestId('accept-agree').locator('input').check();
  const sent = page.waitForRequest(r => r.url().includes(`/proposals/${proposal.id}/accept`) && r.method() === 'POST');
  await dialog.getByTestId('accept-sign').click();
  expect((await sent).postDataJSON()).toEqual({ signer_name: signer, agree: true, document_sha256: proposal.pdf_sha256 });

  // Signed, and a client now.
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('proposal-state')).toHaveAttribute('data-state', 'accepted');
  await expect(page.getByTestId('proposal-accepted')).toContainText(`Accepted and signed by ${signer}`);
  await expect(page.getByTestId('proposal-now-client')).toBeVisible();
  await expect(page.getByTestId('proposal-accept')).toHaveCount(0);
  await expect(page.getByTestId('proposal-signed-pdf')).toBeVisible();

  // The home now has the event, booked for the date of the proposal.
  await page.getByTestId('proposal-go-home').click();
  await expect(page.getByTestId('home-section-events')).toBeVisible();
  await expect(page.getByTestId('prospect-intro')).toHaveCount(0);
  await page.getByTestId(`event-card-${eventId}`).click();
  await expect(page).toHaveURL(new RegExp(`/b/${TENANT}/events/${eventId}`));
  await expect(page.getByTestId('event-title')).toBeVisible();

  // The platform's link follows by webhook; My businesses says Client.
  await becomesClient(person, TENANT);
  await page.goto('/businesses');
  await expect(page.getByTestId(`business-level-${TENANT}`)).toContainText('Client');

  // What the business holds: the evidence, the deal moved, the date confirmed, the payment plan.
  const accepted = (await crm.call('GET', `/proposals/${proposal.id}`)).data;
  expect(accepted.state).toBe('accepted');
  expect(accepted.acceptance).toMatchObject({ signer_name: signer, via: 'portal' });
  expect(accepted.acceptance.document_sha256).toBe(proposal.pdf_sha256);
  expect(accepted.booking).toMatchObject({ id: eventId, state: 'confirmed' });
  expect(accepted.files.signed_pdf).toBeTruthy();
  // The payment plan, because the proposal held a date (§11.3 item 10): deposit and balance.
  const charges = (await crm.call('GET', `/events/${eventId}/charges`)).data;
  expect(charges.charges).toHaveLength(2);
  expect(Number(charges.totals.total)).toBe(2706);

  // The signed copy, as the person finds it later.
  await page.goto(`/b/${TENANT}/proposals/${proposal.id}`);
  const signed = page.waitForResponse(r => r.url().includes(`/proposals/${proposal.id}/signed-pdf`) && r.request().method() === 'GET');
  const signedTab = page.waitForEvent('popup');
  await page.getByTestId('proposal-signed-pdf').click();
  expect((await signed).status()).toBe(200);
  await (await signedTab).close();
});

test('a proposal replaced while being signed is refused in our words, and the new version is declined with a reason', async ({ page }) => {
  const { person, dealId } = await prospect(`Second prospect ${run}`);
  const first = await sentProposal(dealId, { title: `Corporate dinner ${run}`, guests_estimate: 40 }, [
    { kind: 'custom', description: 'Dinner service', quantity: '1', unit_price: '45.00', per_guest: true },
  ]);

  // The link in the CRM's e-mail (§4.1) opens the proposal, through sign-in.
  await signIn(page, person, `/b/${TENANT}/proposals/${first.id}`);
  await expect(page.getByTestId('proposal-title')).toHaveText(`Corporate dinner ${run}`);

  // The business sends a new version while the person is signing: the first is withdrawn.
  await page.getByTestId('proposal-accept').click();
  const dialog = page.getByTestId('accept-dialog');
  await dialog.getByTestId('accept-agree').locator('input').check();
  const second = (await crm.call('POST', `/proposals/${first.id}/new-version`)).data;
  await crm.call('POST', `/proposals/${second.id}/send`);
  await dialog.getByTestId('accept-sign').click();

  // Refused (a withdrawn proposal is a 404 in the portal), and the page shows what is true now: this one is gone.
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('proposal-missing')).toBeVisible();
  await expect(page.getByTestId('proposal-accept')).toHaveCount(0);
  expect((await crm.call('GET', `/proposals/${first.id}`)).data.state).toBe('withdrawn');

  // The new version waits in the list, with the same number.
  await page.getByTestId('back-to-proposals').click();
  const row = page.getByTestId('proposal-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(`${first.number} · version 2`);
  await expect(row).toHaveAttribute('data-state', 'sent');
  await row.click();

  // Declined, with a reason the business reads.
  const reason = `We found another venue (${run}).`;
  await page.getByTestId('proposal-decline').click();
  await page.getByTestId('decline-reason').locator('textarea').first().fill(reason);
  await page.getByTestId('decline-confirm').click();
  await expect(page.getByTestId('decline-dialog')).toBeHidden();
  await expect(page.getByTestId('proposal-state')).toHaveAttribute('data-state', 'declined');
  await expect(page.getByTestId('proposal-decline-reason')).toContainText(reason);
  await expect(page.getByTestId('proposal-accept')).toHaveCount(0);

  const declined = (await crm.call('GET', `/proposals/${second.id}`)).data;
  expect(declined).toMatchObject({ state: 'declined', decline_reason: reason });
});
