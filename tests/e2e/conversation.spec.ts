import { expect, test } from '@playwright/test';
import { Crm } from './support/crm';
import { TENANT, unique } from './support/env';
import { inquire, listed, registerVerified } from './support/platform';
import { signIn } from './support/session';

/**
 * Root docs/36 for the web portal: a prospect (someone who wrote to the
 * business from the directory) reads the business's answer from the home's
 * Messages card, writes back, and sees the next answer and the read ticks
 * arrive without a reload, through the business's Pusher app.
 *
 * The business side is played through the CRM's admin API (§6).
 */
const run = unique();
let crm: Crm;

test.beforeAll(async () => {
  crm = await Crm.owner();
  await crm.publish({ name: `Quinta ${run}`, kind: 'weddings', city: 'Sintra' });
  await listed(TENANT);
});

test('a prospect converses with the business, live both ways', async ({ page }) => {
  const person = await registerVerified(`Writer ${run}`);
  await inquire(person, TENANT, `Is 12 June free? (${run})`);
  const contact = await crm.contactByEmail(person.email);
  if (!contact) throw new Error('the inquiry made no contact');
  const staff = (path = '') => `/contacts/${contact.id}/messages${path}`;

  // The business answered before the person came back: the home says so.
  await crm.call('POST', staff(), { body: `Yes, it is free. Welcome! (${run})` });
  await signIn(page, person, `/b/${TENANT}`);
  await expect(page.getByTestId('home-section-messages')).toBeVisible();
  await expect(page.getByTestId('home-messages-unread')).toHaveText('1');

  // The thread, from the inquiry on; opening it reads the answer.
  // Bubbles are found by their text, not their place: messages written in
  // the same second are ordered by a time-ordered id, and this machine's
  // clock can step backwards (docs/36 §9).
  await page.getByTestId('home-messages-open').click();
  await expect(page).toHaveURL(new RegExp(`/b/${TENANT}/messages$`));
  const bubbles = page.getByTestId('conversation-message');
  const bubble = (text: string) => bubbles.filter({ hasText: text });
  const row = async (body: string) =>
    ((await crm.call('GET', staff())).data.messages as Array<Record<string, unknown>>).find(m => m.body === body);
  await expect(bubbles).toHaveCount(2);
  await expect(bubble(`Is 12 June free? (${run})`)).toHaveAttribute('data-mine', 'yes');
  await expect(bubble(`Yes, it is free. Welcome! (${run})`)).toHaveAttribute('data-mine', 'no');
  await expect.poll(async () => (await row(`Yes, it is free. Welcome! (${run})`))?.read_at).toBeTruthy();

  // Live through Pusher, not the 30-second timer.
  await expect(page.getByTestId('conversation')).toHaveAttribute('data-mode', 'live', { timeout: 20_000 });

  // The person writes; the business has it, from the portal.
  await page.getByTestId('conversation-input').locator('textarea').first().fill(`We would be 120 guests (${run}).`);
  await page.getByTestId('conversation-send').click();
  await expect(bubbles).toHaveCount(3);
  await expect(page.getByTestId('conversation-input').locator('textarea').first()).toHaveValue('');
  await expect(bubble(`We would be 120 guests (${run}).`)).toHaveAttribute('data-mine', 'yes');
  expect(await row(`We would be 120 guests (${run}).`)).toMatchObject({ direction: 'in', via: 'portal' });

  // The business answers: on screen without a reload.
  await crm.call('POST', staff(), { body: `120 fits well (${run}).` });
  await expect(bubbles).toHaveCount(4, { timeout: 20_000 });
  await expect(bubble(`120 fits well (${run}).`)).toHaveAttribute('data-mine', 'no');

  // The business reads: both of the person's messages get their tick, live.
  await expect(page.getByTestId('conversation-read')).toHaveCount(0);
  await crm.call('POST', staff('/read'));
  await expect(page.getByTestId('conversation-read')).toHaveCount(2, { timeout: 20_000 });

  // Back home, nothing unread: the answer was read on screen.
  await page.goto(`/b/${TENANT}`);
  await expect(page.getByTestId('home-section-messages')).toBeVisible();
  await expect(page.getByTestId('home-messages-unread')).toHaveCount(0);
});
