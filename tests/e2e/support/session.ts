import { expect, type Page } from '@playwright/test';
import type { Person } from './platform';

/** Signs the browser in through the form, as a person would. */
export const signIn = async (page: Page, person: Person, redirect?: string) => {
  await page.goto(redirect ? `/auth/sign-in?redirect=${encodeURIComponent(redirect)}` : '/auth/sign-in');
  await page.getByTestId('sign-in-email').locator('input').fill(person.email);
  await page.getByTestId('sign-in-password').locator('input').fill(person.password);
  await page.getByTestId('sign-in-submit').click();
  await expect(page).not.toHaveURL(/\/auth\/sign-in/);
};
