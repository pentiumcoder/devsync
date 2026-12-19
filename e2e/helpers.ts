import { randomUUID } from 'node:crypto';
import { expect, type Browser, type Page } from '@playwright/test';

export const PASSWORD = 'correct horse battery';
export const uniqueEmail = (name: string) => `${name}-${randomUUID().slice(0, 8)}@example.test`;

export async function register(page: Page, name: string, email = uniqueEmail(name.toLowerCase())) {
  await page.goto('/register');
  await fillRegistration(page, name, email);
}

export async function fillRegistration(page: Page, name: string, email: string) {
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
}

export async function createOrganization(page: Page, name: string) {
  await page.getByLabel('Organization name').fill(name);
  await page.getByRole('button', { name: 'Create organization' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

export async function expectNoSidewaysScrolling(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
}

/** A separate browser profile, as if on another person's computer. */
export async function newPerson(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}
