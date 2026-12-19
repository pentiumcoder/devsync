import { expect, test } from '@playwright/test';
import {
  createOrganization,
  expectNoSidewaysScrolling,
  fillRegistration,
  newPerson,
  PASSWORD,
  register,
  uniqueEmail,
} from './helpers.js';

test('register, sign out and sign back in', async ({ page }) => {
  const email = uniqueEmail('asha');
  await register(page, 'Asha', email);
  await createOrganization(page, 'Session Co');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('main').getByText('Session Co')).toBeVisible();

  // The next person on this computer must not be sent to the last user's page.
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Create an account' }).click();
  await fillRegistration(page, 'Ben', uniqueEmail('ben'));
  await expect(page.getByRole('heading', { name: 'Create an organization' })).toBeVisible();
});

test('invite someone, change their role and remove them', async ({ page, browser }) => {
  await register(page, 'Asha', uniqueEmail('asha'));
  await createOrganization(page, 'Team Co');

  await page.getByRole('link', { name: 'Members' }).click();
  const benEmail = uniqueEmail('ben');
  await page.getByLabel('Their email').fill(benEmail);
  await page.getByRole('button', { name: 'Create invitation link' }).click();
  const link = await page.getByLabel(`Link for ${benEmail}`).inputValue();
  await expectNoSidewaysScrolling(page);

  // Ben has no account yet, and should come back to the invitation after creating one.
  const ben = await newPerson(browser);
  await ben.goto(link);
  await ben.getByRole('link', { name: 'Create an account' }).click();
  await expect(ben.getByLabel('Email')).toHaveValue(benEmail);
  await fillRegistration(ben, 'Ben', benEmail);
  await ben.getByRole('button', { name: 'Join Team Co' }).click();
  await expect(ben.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(ben.getByRole('link', { name: 'Audit log' })).toHaveCount(0);

  await page.reload();
  await page.getByLabel('Role of Ben').selectOption('lead');
  await page.getByRole('link', { name: 'Audit log' }).click();
  await expect(
    page.getByText('Asha changed the role of Ben from Developer to Team lead'),
  ).toBeVisible();
  await expectNoSidewaysScrolling(page);

  await page.getByRole('link', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Remove Ben' }).click();
  await page.getByRole('button', { name: 'Remove member' }).click();
  await expect(page.getByLabel('Role of Ben')).toHaveCount(0);

  await ben.reload();
  await expect(ben.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('an outsider cannot open another organization', async ({ page, browser }) => {
  await register(page, 'Asha', uniqueEmail('asha'));
  await createOrganization(page, 'Private Co');
  const address = page.url();
  const list = await page.request.get('/api/v1/organizations');
  const { organizations } = (await list.json()) as { organizations: { id: string }[] };

  const mallory = await newPerson(browser);
  await register(mallory, 'Mallory', uniqueEmail('mallory'));
  await createOrganization(mallory, 'Other Co');
  await mallory.goto(address);
  await expect(mallory.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  const status = await mallory.evaluate(
    async (id) => (await fetch(`/api/v1/organizations/${id}/members`)).status,
    organizations[0]?.id,
  );
  expect(status).toBe(404);
});

test('switching organizations replaces what is shown', async ({ page }) => {
  await register(page, 'Asha', uniqueEmail('asha'));
  await createOrganization(page, 'First Co');
  await page.getByRole('combobox', { name: 'Organization' }).selectOption('New organization…');
  await createOrganization(page, 'Second Co');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Organization name').fill('Half-typed');

  await page.getByRole('combobox', { name: 'Organization' }).selectOption('First Co');
  await expect(page.getByRole('main')).toContainText('First Co');
  await expect(page.getByRole('main')).not.toContainText('Second Co');
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByLabel('Organization name')).toHaveValue('First Co');
});
