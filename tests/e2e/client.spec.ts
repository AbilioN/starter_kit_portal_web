import { expect, test } from '@playwright/test';
import { Crm } from './support/crm';
import { TENANT, unique } from './support/env';
import { BANQUET, clickElement, clickSeat, seatState } from './support/plan';
import { becomesClient, inquire, listed, registerVerified, type Person } from './support/platform';
import { signIn } from './support/session';

/**
 * Flow 2 (root docs/29 §6, screen 4): a client inside the business's portal.
 *
 * Prepared the way it happens for real: the person writes to the business
 * through the platform, the business moves the deal to a stage that grants
 * the portal (the match, docs/29 §5.4), books its hall for the deal and sells
 * one seat at the box office. Then, in the browser, the client pastes a
 * guest list, seats one guest by typing a seat label and one by tapping the
 * plan, and sees the sold seat as taken, without a name.
 */
const run = unique();
let crm: Crm;
let person: Person;
let eventId: string;
let dealId: string;

const pad = (n: number) => String(n).padStart(2, '0');
const inAMonth = () => {
  const d = new Date(Date.now() + 30 * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

test.beforeAll(async () => {
  crm = await Crm.owner();
  await crm.publish({ name: `Hall ${run}`, kind: 'venues', city: 'Porto' });
  await listed(TENANT);

  person = await registerVerified(`Client ${run}`);
  await inquire(person, TENANT, 'A dinner for our team, please.');

  const contact = await crm.contactByEmail(person.email);
  if (!contact) throw new Error('the inquiry made no contact');
  const [deal] = await crm.dealsOf(contact.id);
  dealId = deal.id;
  await crm.moveDeal(deal.id, (await crm.grantingStage()).id);
  await becomesClient(person, TENANT);

  const { space, layout } = await crm.spaceWithLayout(`Banquet hall ${run}`, BANQUET);
  const event = (await crm.call('POST', '/events', {
    resource_id: space.id, deal_id: deal.id, layout_id: layout.id, date: inAMonth(), state: 'confirmed', sells_seats: true,
  })).data;
  eventId = event.id;

  // The box office sells B3 to someone else.
  await crm.call('PUT', `/events/${eventId}/prices`, { prices: [{ section: '', price: 30 }] });
  const buyer = (await crm.call('POST', '/contacts', { name: `Walk-in ${run}` })).data;
  await crm.call('POST', `/events/${eventId}/sales`, { contact_id: buyer.id, seat_ids: ['rowB.s3'] });
});

test('a client pastes guests, seats one by label and one on the plan, and sees a sold seat as taken', async ({ page }) => {
  await signIn(page, person);

  // My businesses: a client now, and the portal opens.
  await page.goto('/businesses');
  await expect(page.getByTestId(`business-level-${TENANT}`)).toContainText('Client');
  await page.getByTestId(`business-open-${TENANT}`).click();
  await expect(page.getByTestId('business-home')).toBeVisible();
  await expect(page.getByTestId('home-section-events')).toBeVisible();
  await page.getByTestId(`event-card-${eventId}`).click();
  await expect(page).toHaveURL(new RegExp(`/b/${TENANT}/events/${eventId}`));

  // The plan is the venue's to arrange: this hall is not adaptable.
  await expect(page.getByTestId('plan-readonly')).toBeVisible();

  // Guests: a pasted list, one name per line.
  await page.getByTestId('tab-guests').click();
  await page.getByTestId('guest-paste').click();
  await page.getByTestId('paste-text').locator('textarea').fill(`Ana ${run}\nBruno ${run}\n\nCarla ${run}\n`);
  await expect(page.getByTestId('paste-count')).toContainText('3');
  await page.getByTestId('paste-save').click();
  await expect(page.getByTestId('guest-row')).toHaveCount(3);

  // Seating: the sold seat is taken and names nobody.
  await page.getByTestId('tab-seating').click();
  await expect.poll(() => seatState(page, 'rowB.s3')).toEqual({ state: 'taken', fill: '#94A3B8' });
  await expect.poll(() => seatState(page, 'rowA.s1')).toEqual({ state: 'free', fill: '#FFFFFF' });

  // Ana by typing a label.
  await page.getByTestId('seating-row').filter({ hasText: `Ana ${run}` }).getByTestId('guest-seat').click();
  await page.getByTestId('seat-label-input').locator('input').fill('7 · 4');
  await page.getByTestId('seat-label-save').click();
  await expect(page.getByTestId('seat-label-form')).toBeHidden();
  await expect(page.getByTestId('seating-row').filter({ hasText: `Ana ${run}` })).toContainText('7 · 4');
  await expect.poll(() => seatState(page, 't7.s4')).toEqual({ state: 'mine', fill: '#16A34A' });

  // A label that is sold is refused before anything is sent.
  await page.getByTestId('seating-row').filter({ hasText: `Carla ${run}` }).getByTestId('guest-seat').click();
  await page.getByTestId('seat-label-input').locator('input').fill('B3');
  await page.getByTestId('seat-label-save').click();
  await expect(page.getByTestId('seat-label-error')).toContainText('B3');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('seat-label-form')).toBeHidden();

  // Bruno by tapping a seat on the plan.
  await clickSeat(page, 'rowA.s2');
  await expect(page.getByTestId('seat-card-title')).toContainText('A2');
  await page.getByTestId('seat-card-guest').click();
  await page.locator('.v-overlay--active .v-list-item', { hasText: `Bruno ${run}` }).first().click();
  await page.getByTestId('seat-card-assign').click();
  await expect(page.getByTestId('seat-card')).toBeHidden();
  await expect.poll(() => seatState(page, 'rowA.s2')).toEqual({ state: 'mine', fill: '#16A34A' });

  // Tapping the sold seat says it is taken and offers nothing.
  await clickSeat(page, 'rowB.s3');
  await expect(page.getByTestId('seat-card-taken')).toBeVisible();
  await expect(page.getByTestId('seat-card-assign')).toHaveCount(0);

  // What the business sees in its CRM.
  const seats = (await crm.call('GET', `/events/${eventId}`)).data.seats;
  expect(seats['t7.s4']?.guest_name).toBe(`Ana ${run}`);
  expect(seats['rowA.s2']?.guest_name).toBe(`Bruno ${run}`);
});

test('on an adaptable hall the client rearranges the furniture, is asked before unseating a guest, and cannot remove a sold seat', async ({ page }) => {
  const { space, layout } = await crm.spaceWithLayout(`Adaptable hall ${run}`, BANQUET, true);
  const event = (await crm.call('POST', '/events', {
    resource_id: space.id, deal_id: dealId, layout_id: layout.id, date: inAMonth(), state: 'confirmed', sells_seats: true,
  })).data;
  await crm.call('PUT', `/events/${event.id}/prices`, { prices: [{ section: '', price: 30 }] });
  const buyer = (await crm.call('POST', '/contacts', { name: `Early bird ${run}` })).data;
  await crm.call('POST', `/events/${event.id}/sales`, { contact_id: buyer.id, seat_ids: ['rowB.s3'] });
  const [dora] = (await crm.call('POST', `/events/${event.id}/guests`, { guests: [{ name: `Dora ${run}` }] })).data;
  await crm.call('PUT', `/events/${event.id}/seats/t7.s4`, { guest_id: dora.id });
  const version = async () => (await crm.call('GET', `/events/${event.id}`)).data.plan.current_version as number;
  const before = await version();

  await signIn(page, person, `/b/${TENANT}/events/${event.id}`);
  await page.getByTestId('plan-edit').click();
  await expect(page.getByTestId('furniture-editor')).toBeVisible();

  // A piece from the business's own catalogue.
  await page.getByTestId('editor-add').click();
  await page.getByTestId('editor-palette').locator('[data-testid^="palette-"]:not([data-testid="palette-filter"])').first().click();
  await expect(page.getByTestId('editor-dirty')).toBeVisible();
  await page.getByTestId('editor-save').click();
  await expect(page.getByTestId('editor-dirty')).toBeHidden();
  expect(await version()).toBe(before + 1);

  // Row B holds a sold seat: refused, and the refusal names it.
  await clickElement(page, 'rowB');
  await page.getByTestId('editor-delete').click();
  await page.getByTestId('editor-save').click();
  await expect(page.getByTestId('editor-error')).toContainText('B3');
  expect(await version()).toBe(before + 1);
  await page.getByTestId('editor-undo').click();

  // Table 7 seats Dora: asked first; keeping her saves nothing.
  await clickElement(page, 't7');
  await page.getByTestId('editor-delete').click();
  await page.getByTestId('editor-save').click();
  await expect(page.getByTestId('unseat-dialog')).toContainText(`Dora ${run}`);
  await page.getByTestId('unseat-cancel').click();
  await expect(page.getByTestId('editor-error')).toBeVisible();
  expect(await version()).toBe(before + 1);

  // Asked again and confirmed: saved, and Dora no longer has a seat.
  await page.getByTestId('editor-save').click();
  await page.getByTestId('unseat-confirm').click();
  await expect(page.getByTestId('editor-dirty')).toBeHidden();
  const after = (await crm.call('GET', `/events/${event.id}`)).data;
  expect(after.plan.current_version).toBe(before + 2);
  expect(after.seats['t7.s4']).toBeUndefined();
  expect(after.seats['rowB.s3']).toBeTruthy();
});
