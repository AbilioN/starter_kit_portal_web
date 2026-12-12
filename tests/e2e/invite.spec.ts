import { expect, test } from '@playwright/test';
import { Crm } from './support/crm';
import { TENANT, unique } from './support/env';
import { codeFor, invitationFor, mailbox } from './support/mailpit';
import { registerVerified } from './support/platform';
import { signIn } from './support/session';

/**
 * An invitation (root docs/29 §5.4, §6 screen 5): the business makes the
 * match for a contact who has no account yet, the platform e-mails them an
 * invitation, and they create an account from the link and land in the
 * business's portal. The same link then refuses anyone else.
 */
const run = unique();
const invitee = `invitee-${run}@example.test`;
const businessName = `Garden ${run}`;
let crm: Crm;
let token: string;

test.beforeAll(async () => {
  crm = await Crm.owner();
  await crm.publish({ name: businessName, kind: 'weddings' });

  const before = await mailbox(invitee);
  const contact = (await crm.call('POST', '/contacts', { name: `Invitee ${run}`, email: invitee })).data;
  const deal = (await crm.call('POST', '/deals', { contact_id: contact.id, title: `Wedding ${run}` })).data;
  await crm.moveDeal(deal.id, (await crm.grantingStage()).id);
  token = await invitationFor(invitee, before);
});

test('an invited contact creates an account from the link and lands in the portal', async ({ page }) => {
  await page.goto(`/invite/${token}`);
  await expect(page.getByTestId('invite-card')).toContainText(businessName);
  await page.getByTestId('invite-register').click();

  const before = await mailbox(invitee);
  await page.getByTestId('register-name').locator('input').fill(`Invitee ${run}`);
  await page.getByTestId('register-email').locator('input').fill(invitee);
  await page.getByTestId('register-password').locator('input').fill('correct horse battery');
  await page.getByTestId('register-submit').click();
  await page.getByTestId('verify-code').locator('input').fill(await codeFor(invitee, before));
  await page.getByTestId('verify-submit').click();

  // Back on the invitation, signed in: one button.
  await expect(page).toHaveURL(new RegExp(`/invite/${token}$`));
  await page.getByTestId('invite-accept').click();
  await expect(page).toHaveURL(new RegExp(`/b/${TENANT}$`));
  await expect(page.getByTestId('business-home-name')).toHaveText(businessName);
});

test('an accepted invitation refuses another account, and an unknown one says it does not exist', async ({ page }) => {
  const someoneElse = await registerVerified();
  await signIn(page, someoneElse);

  await page.goto(`/invite/${token}`);
  await expect(page.getByTestId('invite-used')).toBeVisible();
  await expect(page.getByTestId('invite-accept')).toHaveCount(0);

  await page.goto(`/invite/${'x'.repeat(43)}`);
  await expect(page.getByTestId('invite-missing')).toBeVisible();
});
