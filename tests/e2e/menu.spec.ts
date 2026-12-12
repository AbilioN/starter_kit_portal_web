import { expect, test, type Page } from '@playwright/test';
import { Crm } from './support/crm';
import { TENANT, unique } from './support/env';
import { BANQUET } from './support/plan';
import { becomesClient, inquire, listed, registerVerified, type Person } from './support/platform';
import { signIn } from './support/session';
import { formatDeadline } from '../../utils/format';

/**
 * The event's menu (root docs/30 §6, §7): a client chooses a menu, saves,
 * changes a guest's dish, sends it to the business, and sees it locked once
 * the business approves it.
 *
 * The business side is prepared through the CRM's admin API, as its panel
 * would: two menus (a classic one whose main course lets guests choose,
 * and a children's one), the menu switched on for this event, and three
 * guests (a vegetarian, someone with no needs, and a child).
 */
const run = unique();
let crm: Crm;
let person: Person;
let eventId: string;
let classic: { id: string; groups: { id: string; name: string; options: { id: string; name: string }[] }[] };
let kids: { id: string };

const pad = (n: number) => String(n).padStart(2, '0');
const inTwoMonths = () => {
  const d = new Date(Date.now() + 60 * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const adminMenu = async () => (await crm.call('GET', `/events/${eventId}/menu`)).data;
const groupId = (name: string) => classic.groups.find(g => g.name === name)!.id;
const optionId = (group: string, name: string) =>
  classic.groups.find(g => g.name === group)!.options.find(o => o.name === name)!.id;
/** The catalogue's texts are per-language maps (root docs/31 §2.1): these menus are written in English. */
const en = (text: string | null) => (text ? { en: text } : {});
const guestRow = (page: Page, name: string) => page.getByTestId('guest-row').filter({ hasText: `${name} ${run}` });

test.beforeAll(async () => {
  crm = await Crm.owner();
  await crm.publish({ name: `Quinta ${run}`, kind: 'venues', city: 'Braga' });
  await listed(TENANT);

  person = await registerVerified(`Bride ${run}`);
  await inquire(person, TENANT, 'Our wedding dinner, please.');
  const contact = await crm.contactByEmail(person.email);
  if (!contact) throw new Error('the inquiry made no contact');
  const [deal] = await crm.dealsOf(contact.id);
  await crm.moveDeal(deal.id, (await crm.grantingStage()).id);
  await becomesClient(person, TENANT);

  classic = (await crm.call('POST', '/menus', {
    names: en(`Classic ${run}`),
    descriptions: en('Our wedding menu.'),
    price_per_person: '85.00',
    for_children: false,
    is_active: true,
    groups: [
      {
        names: en('Starters'), min_choices: 2, max_choices: 2, per_guest: false,
        options: [
          { names: en('Soup'), descriptions: en('Of the day.'), tags: ['vegan'], allergens: ['celery'], extra_price: null },
          { names: en('Salad'), descriptions: en(null), tags: ['vegetarian'], allergens: ['mustard'], extra_price: null },
          { names: en('Ham'), descriptions: en(null), tags: [], allergens: [], extra_price: null },
        ],
      },
      {
        names: en('Main course'), min_choices: 1, max_choices: 2, per_guest: true,
        options: [
          { names: en('Veal'), descriptions: en(null), tags: [], allergens: ['milk'], extra_price: null },
          { names: en('Risotto'), descriptions: en(null), tags: ['vegetarian', 'gluten_free'], allergens: ['milk'], extra_price: null },
        ],
      },
    ],
  })).data;
  kids = (await crm.call('POST', '/menus', {
    names: en(`Little ones ${run}`),
    descriptions: en(null),
    price_per_person: '30.00',
    for_children: true,
    is_active: true,
    groups: [{
      names: en('Kids main'), min_choices: 1, max_choices: 1, per_guest: false,
      options: [{ names: en('Pasta'), descriptions: en(null), tags: ['vegetarian'], allergens: ['gluten', 'eggs'], extra_price: null }],
    }],
  })).data;

  const space = (await crm.call('POST', '/resources', { name: `Garden hall ${run}` })).data;
  const layout = (await crm.call('POST', `/resources/${space.id}/layouts`, { name: 'Banquet' })).data;
  await crm.call('PUT', `/space-layouts/${layout.id}/document`, { base_version: 0, document: BANQUET });
  eventId = (await crm.call('POST', '/events', {
    resource_id: space.id, deal_id: deal.id, layout_id: layout.id, date: inTwoMonths(), state: 'confirmed',
  })).data.id;

  // The menu is off unless switched on; only this run's two menus are offered.
  await crm.call('PATCH', `/events/${eventId}/portal-modules`, { menu: true });
  await crm.call('PATCH', `/events/${eventId}/menu/settings`, { offered_menu_ids: [classic.id, kids.id], closes_at: null });

  await crm.call('POST', `/events/${eventId}/guests`, {
    guests: [
      { name: `Ana ${run}`, tags: ['vegetarian'] },
      { name: `Bruno ${run}` },
      { name: `Kiko ${run}`, tags: ['child'] },
    ],
  });
});

test('a client chooses a menu, changes a guest\'s dish, sends it, and sees it locked once approved', async ({ page }) => {
  await signIn(page, person, `/b/${TENANT}/events/${eventId}`);

  // The tabs are the event's modules: the menu is one of them.
  await expect(page.getByTestId('tab-menu')).toBeVisible();
  await page.getByTestId('tab-menu').click();
  await expect(page.getByTestId('menu-state')).toHaveAttribute('data-state', 'draft');
  // The deadline in the venue's wall-clock time; at 00:00 it reads as the day before.
  const { closes_at: closesAt } = await adminMenu();
  await expect(page.getByTestId('menu-deadline')).toHaveText(`You can change it until ${formatDeadline(closesAt, 'en')}.`);

  // The offered menus as cards; choosing one opens its courses.
  const card = page.getByTestId(`menu-card-${classic.id}`);
  await expect(card).toContainText(`Classic ${run}`);
  await expect(card).toContainText('per person');
  await page.getByTestId(`menu-choose-${classic.id}`).click();
  const starters = page.getByTestId('menu-courses').locator('[data-course="Starters"]');
  await expect(starters.getByTestId('menu-course-rule')).toHaveText('Choose 2');
  const soup = starters.locator('[data-dish="Soup"]');
  await expect(soup.getByTestId('dish-tag-vegan')).toHaveText('Vegan');
  await expect(soup.getByTestId('dish-allergens')).toContainText('Celery');

  // Sending an incomplete menu says which courses are missing, and sends nothing.
  await soup.click();
  await page.getByTestId('menu-submit').click();
  const problems = page.getByTestId('menu-problems');
  await expect(problems).toContainText('Starters: Choose 2.');
  await expect(problems).toContainText('Main course: Choose 1 to 2.');
  expect((await adminMenu()).state).toBe('draft');

  // Each line goes once its course is right.
  await starters.locator('[data-dish="Salad"]').click();
  await expect(problems).not.toContainText('Starters');
  const mains = page.getByTestId('menu-courses').locator('[data-course="Main course"]');
  await mains.locator('[data-dish="Veal"]').click();
  await expect(problems).toHaveCount(0);
  await mains.locator('[data-dish="Risotto"]').click();

  // Kiko is a child, so the children's menu is offered.
  await expect(page.getByTestId('menu-children')).toBeVisible();
  await page.getByTestId(`menu-child-${kids.id}`).locator('input').check();
  await page.getByTestId('menu-child-courses').locator('[data-dish="Pasta"]').click();

  // Save keeps a draft.
  await expect(page.getByTestId('menu-dirty')).toBeVisible();
  await page.getByTestId('menu-save').click();
  await expect(page.getByTestId('menu-dirty')).toBeHidden();
  const saved = await adminMenu();
  expect(saved.state).toBe('draft');
  expect(saved.selection.menu_id).toBe(classic.id);
  expect(saved.selection.child_menu_id).toBe(kids.id);
  expect([...saved.selection.options[groupId('Main course')]].sort()).toEqual([optionId('Main course', 'Veal'), optionId('Main course', 'Risotto')].sort());

  // Guests: each one's main course. Ana is vegetarian, so the risotto is suggested; Bruno gets the veal.
  await page.getByTestId('tab-guests').click();
  const ana = guestRow(page, 'Ana').getByTestId('guest-dish');
  await expect(ana).toHaveAttribute('data-dish', 'Risotto');
  await expect(ana.getByTestId('guest-dish-suggested')).toBeVisible();
  const bruno = guestRow(page, 'Bruno').getByTestId('guest-dish');
  await expect(bruno).toHaveAttribute('data-dish', 'Veal');
  await expect(guestRow(page, 'Kiko').getByTestId('guest-dish')).toHaveCount(0);

  // Bruno would rather have the risotto.
  await bruno.getByTestId('guest-dish-select').click();
  await page.locator('.v-overlay--active .v-list-item', { hasText: 'Risotto' }).first().click();
  await expect(bruno).toHaveAttribute('data-dish', 'Risotto');
  await expect(bruno).toHaveAttribute('data-suggested', 'false');
  const brunoInCrm = (await adminMenu()).guests.find((g: { name: string }) => g.name === `Bruno ${run}`);
  expect(brunoInCrm.dishes[groupId('Main course')]).toEqual({ option_id: optionId('Main course', 'Risotto'), suggested: false });

  // The totals: two adults, one child, two risottos, and an estimate labelled as one.
  await page.getByTestId('tab-menu').click();
  await expect(page.getByTestId('menu-totals-adults')).toHaveText('2');
  await expect(page.getByTestId('menu-totals-children')).toHaveText('1');
  await expect(page.getByTestId('menu-plate').filter({ hasText: 'Risotto' }).getByTestId('menu-plate-count')).toHaveText('2');
  await expect(page.getByTestId('menu-totals-estimate')).toContainText('200');
  await expect(page.getByTestId('menu-totals')).toContainText('Estimated total');

  // Staff saved meanwhile: sending answers a version conflict, the menu reloads, and the client is told.
  const current = await adminMenu();
  await crm.call('PUT', `/events/${eventId}/menu`, {
    base_version: current.version,
    menu_id: current.selection.menu_id,
    child_menu_id: current.selection.child_menu_id,
    options: current.selection.options,
  });
  await page.getByTestId('menu-submit').click();
  await expect(page.getByTestId('menu-error')).toContainText('Someone else changed the menu');

  // Sent again: it waits for the business.
  await page.getByTestId('menu-submit').click();
  await expect(page.getByTestId('menu-state')).toHaveAttribute('data-state', 'submitted');
  await expect(page.getByTestId('menu-submitted')).toContainText('waiting for their approval');
  expect((await adminMenu()).state).toBe('submitted');

  // The business approves it in its panel.
  await crm.call('POST', `/events/${eventId}/menu/approve`, { base_version: (await adminMenu()).version });

  // Approved: read-only, and it says why.
  await page.reload();
  await page.getByTestId('tab-menu').click();
  await expect(page.getByTestId('menu-state')).toHaveAttribute('data-state', 'approved');
  await expect(page.getByTestId('menu-readonly')).toHaveAttribute('data-reason', 'approved');
  await expect(page.getByTestId('menu-actions')).toHaveCount(0);
  // Only what was chosen: the other dishes are gone, the chosen ones cannot be tapped.
  await expect(page.getByTestId('menu-courses').locator('[data-dish="Ham"]')).toHaveCount(0);
  await expect(page.getByTestId('menu-courses').locator('[data-dish="Soup"]')).not.toHaveClass(/v-list-item--link/);

  // The dishes are still shown, no longer changeable.
  await page.getByTestId('tab-guests').click();
  const brunoLocked = guestRow(page, 'Bruno').getByTestId('guest-dish');
  await expect(brunoLocked.getByTestId('guest-dish-name')).toHaveText('Risotto');
  await expect(page.getByTestId('guest-dish-select')).toHaveCount(0);
});
