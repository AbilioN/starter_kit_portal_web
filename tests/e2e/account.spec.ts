import { expect, test } from '@playwright/test';
import { unique } from './support/env';
import { codeFor, mailbox } from './support/mailpit';
import { registerVerified } from './support/platform';
import { signIn } from './support/session';

/**
 * The account on the platform alone (root docs/29 §6, screens 1 and 5): a
 * wrong password, the account's language followed across sessions, signing
 * out, and a forgotten password reset with the code from Mailpit.
 */
test('a person signs in, changes name and language, and resets a forgotten password', async ({ page }) => {
  const person = await registerVerified(`Rita ${unique()}`);

  // A wrong password says so, and stays on the form.
  await page.goto('/auth/sign-in');
  await page.getByTestId('sign-in-email').locator('input').fill(person.email);
  await page.getByTestId('sign-in-password').locator('input').fill('not the password');
  await page.getByTestId('sign-in-submit').click();
  await expect(page.getByTestId('auth-error')).toHaveText('Wrong e-mail or password.');

  await signIn(page, person);
  await expect(page).toHaveURL(/\/businesses$/);
  await expect(page.getByTestId('businesses-empty')).toBeVisible();

  // Name and language: the portal speaks Portuguese from the save on.
  await page.goto('/account');
  await expect(page.getByTestId('account-email')).toHaveText(person.email);
  await page.getByTestId('account-name').locator('input').fill(`${person.name} Silva`);
  await page.getByTestId('account-locale').click();
  await page.locator('.v-overlay--active .v-list-item', { hasText: 'Português' }).click();
  await page.getByTestId('account-save').click();
  await expect(page.getByTestId('account-save')).toHaveText('Guardar');

  // Signing out and in again: the language is the account's, not the browser's.
  await page.getByTestId('account-sign-out').click();
  await expect(page).toHaveURL(/\/directory/);
  await signIn(page, person);
  await expect(page.getByTestId('businesses-empty')).toContainText('Ainda não contactou');

  // A forgotten password, as someone signed out would reset it.
  await page.getByTestId('account-menu').click();
  await page.getByTestId('sign-out').click();
  await page.goto('/auth/forgot');
  const before = await mailbox(person.email);
  await page.getByTestId('forgot-email').locator('input').fill(person.email);
  await page.getByTestId('forgot-submit').click();
  await expect(page).toHaveURL(/\/auth\/reset/);
  await page.getByTestId('reset-code').locator('input').fill(await codeFor(person.email, before));
  await page.getByTestId('reset-password').locator('input').fill('a brand new password');
  await page.getByTestId('reset-submit').click();
  await expect(page).toHaveURL(/\/auth\/sign-in/);

  await signIn(page, { ...person, password: 'a brand new password' });
  await expect(page).toHaveURL(/\/businesses$/);
});
