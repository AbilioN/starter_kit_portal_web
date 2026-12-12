import { expect, test } from '@playwright/test';
import { Crm } from './support/crm';
import { TENANT, unique } from './support/env';
import { codeFor, mailbox } from './support/mailpit';
import { listed } from './support/platform';

/**
 * Flow 1 (root docs/29 §6, screens 1–2), on a phone: someone finds a
 * business in the directory, creates an account to write to it, confirms
 * their e-mail with the code from Mailpit, and sends their message. The
 * business sees it as a contact and a deal in its CRM.
 */
const run = unique();
const businessName = `Quinta ${run}`;
let crm: Crm;

test.beforeAll(async () => {
  crm = await Crm.owner();
  await crm.publish({ name: businessName, kind: 'weddings', city: 'Sintra', description: 'Weddings in a garden by the hills.' });
  await listed(TENANT);
});

test('a visitor creates an account, confirms the e-mail and writes to a business from the directory', async ({ page }) => {
  const email = `visitor-${run}@example.test`;
  const message = `We are planning a wedding for 120 guests next June (${run}).`;

  // The directory: search, filter by kind, open the business.
  await page.goto('/');
  await expect(page).toHaveURL(/\/directory/);
  await page.getByTestId('kind-weddings').click();
  await page.getByTestId('directory-search').locator('input').fill(run);
  const card = page.getByTestId(`directory-card-${TENANT}`);
  await expect(card).toContainText(businessName);
  await card.click();
  await expect(page.getByTestId('business-name')).toHaveText(businessName);

  // Signed out, the inquiry card asks for an account first.
  await expect(page.getByTestId('inquiry-signed-out')).toBeVisible();
  await page.getByTestId('inquiry-register').click();

  const before = await mailbox(email);
  await page.getByTestId('register-name').locator('input').fill(`Visitor ${run}`);
  await page.getByTestId('register-email').locator('input').fill(email);
  await page.getByTestId('register-password').locator('input').fill('correct horse battery');
  await page.getByTestId('register-submit').click();

  // The code from the e-mail; back on the business afterwards.
  await expect(page).toHaveURL(/\/auth\/verify/);
  await expect(page.getByTestId('verify-sent')).toBeVisible();
  await page.getByTestId('verify-code').locator('input').fill(await codeFor(email, before));
  await page.getByTestId('verify-submit').click();
  await expect(page).toHaveURL(new RegExp(`/directory/${TENANT}$`));

  await page.getByTestId('inquiry-message').locator('textarea').first().fill(message);
  await page.getByTestId('inquiry-phone').locator('input').fill('+351 912 345 678');
  await page.getByTestId('inquiry-send').click();
  await expect(page.getByTestId('inquiry-sent')).toBeVisible();

  // My businesses: a request sent, not yet a client.
  await page.goto('/businesses');
  await expect(page.getByTestId(`business-${TENANT}`)).toContainText(businessName);
  await expect(page.getByTestId(`business-level-${TENANT}`)).toContainText('Request sent');

  // The business has the person as a contact, with a deal.
  const contact = await crm.contactByEmail(email);
  expect(contact, 'the inquiry made a contact in the CRM').toBeTruthy();
  expect(await crm.dealsOf(contact!.id)).toHaveLength(1);
});
