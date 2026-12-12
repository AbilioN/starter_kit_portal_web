import { expect, test, type Page } from '@playwright/test';
import { Crm } from './support/crm';
import { TENANT, unique } from './support/env';
import { solidPng } from './support/images';
import { BANQUET } from './support/plan';
import { becomesClient, inquire, listed, registerVerified, type Person } from './support/platform';
import { signIn } from './support/session';

/**
 * Root docs/31 §7 for the web portal: the menu read in a second language,
 * a dish's gallery, and the Payments tab, with a declined then a successful
 * simulated payment and the totals following.
 *
 * The business side is prepared through the CRM's admin API: a menu
 * written in English and Portuguese with two photos on one dish, the menu
 * and payments switched on for the event, and two charges (a deposit
 * already overdue and the balance).
 */
const run = unique();
let crm: Crm;
let person: Person;
let eventId: string;
let menuId: string;
let charges: { deposit: string; balance: string };

const pad = (n: number) => String(n).padStart(2, '0');
const day = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const chooseLanguage = async (page: Page, name: string) => {
  await page.getByTestId('language-menu').click();
  await page.locator('.v-overlay--active .v-list-item', { hasText: name }).click();
};

const adminCharges = async () => (await crm.call('GET', `/events/${eventId}/charges`)).data;

test.beforeAll(async () => {
  crm = await Crm.owner();
  await crm.publish({ name: `Casa ${run}`, kind: 'venues', city: 'Lisboa' });
  await listed(TENANT);

  person = await registerVerified(`Groom ${run}`);
  await inquire(person, TENANT, 'Our wedding, with a menu in two languages.');
  const contact = await crm.contactByEmail(person.email);
  if (!contact) throw new Error('the inquiry made no contact');
  const [deal] = await crm.dealsOf(contact.id);
  await crm.moveDeal(deal.id, (await crm.grantingStage()).id);
  await becomesClient(person, TENANT);

  // A menu in two languages (docs/31 §2.1): writes send the maps.
  const menu = (await crm.call('POST', '/menus', {
    names: { en: `Seaside ${run}`, pt: `Beira-mar ${run}` },
    descriptions: { en: 'Fish from the morning market.', pt: 'Peixe do mercado da manhã.' },
    price_per_person: '90.00',
    for_children: false,
    is_active: true,
    groups: [{
      names: { en: 'Starters', pt: 'Entradas' },
      min_choices: 1, max_choices: 2, per_guest: false,
      options: [
        { names: { en: 'Soup', pt: 'Sopa' }, descriptions: { en: 'Of the day.', pt: 'Do dia.' }, tags: ['vegan'], allergens: ['celery'], extra_price: null },
        { names: { en: 'Clams', pt: 'Amêijoas' }, descriptions: {}, tags: [], allergens: ['molluscs'], extra_price: '4.00' },
      ],
    }],
  })).data;
  menuId = menu.id;
  const soupId = menu.groups[0].options[0].id;
  // Two photos on the soup (docs/31 §3), uploaded once the dish exists.
  await crm.upload(`/menu-options/${soupId}/photos`, 'photo', { name: 'soup-1.png', type: 'image/png', bytes: solidPng([230, 160, 40]) });
  await crm.upload(`/menu-options/${soupId}/photos`, 'photo', { name: 'soup-2.png', type: 'image/png', bytes: solidPng([40, 120, 200]) });

  const { space, layout } = await crm.spaceWithLayout(`Terrace ${run}`, BANQUET);
  eventId = (await crm.call('POST', '/events', {
    resource_id: space.id, deal_id: deal.id, layout_id: layout.id, date: day(90), state: 'confirmed',
  })).data.id;
  await crm.call('PATCH', `/events/${eventId}/portal-modules`, { menu: true, payments: true });
  await crm.call('PATCH', `/events/${eventId}/menu/settings`, { offered_menu_ids: [menuId] });

  // Charges (docs/31 §4.5): a deposit already overdue, and the balance.
  charges = {
    deposit: (await crm.call('POST', `/events/${eventId}/charges`, { description: 'Deposit', amount: '500.00', due_on: day(-3) })).data.id,
    balance: (await crm.call('POST', `/events/${eventId}/charges`, { description: 'Balance', amount: '1500.00', due_on: day(60) })).data.id,
  };
});

test('the menu reads in the language chosen in the app, and a dish opens its photos', async ({ page }) => {
  await signIn(page, person, `/b/${TENANT}/events/${eventId}?tab=menu`);

  await page.getByTestId(`menu-choose-${menuId}`).click();
  const soup = page.getByTestId('menu-courses').locator('[data-dish="Soup"]');
  await expect(soup).toBeVisible();
  await soup.click();
  await expect(page.getByTestId('menu-dirty')).toBeVisible();

  // The first photo as a thumbnail; the gallery shows them all, with the dish's name.
  await expect(soup.getByTestId('dish-photo-count')).toHaveText('2');
  await soup.getByTestId('dish-photo').click();
  const gallery = page.getByTestId('dish-gallery');
  await expect(gallery).toBeVisible();
  await expect(gallery.getByTestId('dish-gallery-title')).toHaveText('Soup');
  await expect(gallery.getByTestId('dish-gallery-counter')).toHaveText('1 of 2');
  await page.keyboard.press('ArrowRight');
  await expect(gallery.getByTestId('dish-gallery-counter')).toHaveText('2 of 2');
  await gallery.getByTestId('dish-gallery-prev').click();
  await expect(gallery.getByTestId('dish-gallery-counter')).toHaveText('1 of 2');
  await page.keyboard.press('Escape');
  await expect(gallery).toBeHidden();

  // Portuguese: the business's words come back in it, and the unsaved choice stays.
  await chooseLanguage(page, 'Português');
  const sopa = page.getByTestId('menu-courses').locator('[data-dish="Sopa"]');
  await expect(sopa).toBeVisible();
  await expect(sopa).toHaveAttribute('data-picked', 'true');
  await expect(page.getByTestId(`menu-card-${menuId}`)).toContainText(`Beira-mar ${run}`);
  await expect(page.getByTestId('menu-courses').locator('[data-course="Entradas"]')).toBeVisible();
  await expect(page.getByTestId('menu-dirty')).toBeVisible();

  // Saved in Portuguese, and back to English.
  await page.getByTestId('menu-save').click();
  await expect(page.getByTestId('menu-dirty')).toBeHidden();
  await chooseLanguage(page, 'English');
  await expect(page.getByTestId('menu-courses').locator('[data-dish="Soup"]')).toHaveAttribute('data-picked', 'true');
});

test('a client pays a charge by simulation: declined first, then successful, with the totals following', async ({ page }) => {
  await signIn(page, person, `/b/${TENANT}/events/${eventId}?tab=payments`);

  // Said plainly: nothing here moves money.
  await expect(page.getByTestId('payments-banner')).toContainText('simulated');
  await expect(page.getByTestId('payments-total')).toHaveText('€2,000.00');
  await expect(page.getByTestId('payments-paid')).toHaveText('€0.00');
  await expect(page.getByTestId('payments-outstanding')).toHaveText('€2,000.00');
  const deposit = page.getByTestId('charge-row').filter({ hasText: 'Deposit' });
  await expect(deposit).toHaveAttribute('data-state', 'overdue');
  await expect(deposit.getByTestId('charge-amount')).toHaveText('€500.00');

  // The dialog: description, amount, the simulation line, two buttons, and no field at all.
  await deposit.getByTestId('charge-pay').click();
  const dialog = page.getByTestId('pay-dialog');
  await expect(dialog.getByTestId('pay-description')).toHaveText('Deposit');
  await expect(dialog.getByTestId('pay-amount')).toHaveText('€500.00');
  await expect(dialog.getByTestId('pay-simulated-note')).toContainText('Simulated payment: no money moves');
  await expect(dialog.locator('input, textarea, select')).toHaveCount(0);

  // Declined: said so, nothing paid.
  await dialog.getByTestId('pay-decline').click();
  await expect(dialog.getByTestId('pay-result')).toHaveAttribute('data-outcome', 'declined');
  await expect(dialog.getByTestId('pay-reason')).toContainText('Simulated decline');
  await expect(page.getByTestId('payments-paid')).toHaveText('€0.00');
  await expect(deposit).toHaveAttribute('data-state', 'overdue');

  // Successful: the reference, the line paid, the totals moved.
  await dialog.getByTestId('pay-succeed').click();
  await expect(dialog.getByTestId('pay-result')).toHaveAttribute('data-outcome', 'succeeded');
  await expect(dialog.getByTestId('pay-result')).toContainText('SIM-');
  await dialog.getByTestId('pay-close').click();
  await expect(dialog).toBeHidden();
  await expect(deposit).toHaveAttribute('data-state', 'paid');
  await expect(deposit.getByTestId('charge-reference')).toContainText('SIM-');
  await expect(deposit.getByTestId('charge-pay')).toHaveCount(0);
  await expect(page.getByTestId('payments-paid')).toHaveText('€500.00');
  await expect(page.getByTestId('payments-outstanding')).toHaveText('€1,500.00');

  // What the business sees: both attempts, by the client, simulated.
  const deposited = (await adminCharges()).charges.find((c: { id: string }) => c.id === charges.deposit);
  expect(deposited).toMatchObject({ state: 'paid', paid_via: 'portal' });
  type Attempt = { outcome: string; by: string; provider: string; created_at: string };
  const attempts = [...(deposited.attempts as Attempt[])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  expect(attempts.map(a => [a.outcome, a.by, a.provider])).toEqual([['declined', 'client', 'simulated'], ['succeeded', 'client', 'simulated']]);

  // The business marks the balance paid by hand while the client is about to pay it: refused, in our words, and reloaded.
  const balance = page.getByTestId('charge-row').filter({ hasText: 'Balance' });
  await balance.getByTestId('charge-pay').click();
  await crm.call('POST', `/charges/${charges.balance}/mark-paid`, { reference: `TRF-${run}` });
  await dialog.getByTestId('pay-succeed').click();
  await expect(dialog.getByTestId('pay-error')).toContainText('no longer open');
  await dialog.getByTestId('pay-close').click();
  await expect(balance).toHaveAttribute('data-state', 'paid');
  await expect(balance.getByTestId('charge-paid')).toContainText('Marked as paid by');
  await expect(page.getByTestId('payments-outstanding')).toHaveText('€0.00');
});
