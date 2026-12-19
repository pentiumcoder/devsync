import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createOrganization, expectNoSidewaysScrolling, newPerson, register } from './helpers.js';

const GITHUB = 'http://127.0.0.1:4200';

test('connect GitHub, track a repository and follow a failing run', async ({ page, browser }) => {
  const name = `team-${randomUUID().slice(0, 8)}`;
  await page.request.post(`${GITHUB}/control/stories/${name}`);
  await page.goto(`${GITHUB}/control/sign-in/${name}`);

  await register(page, 'Asha');
  await createOrganization(page, 'Bookshop');
  await page.getByRole('link', { name: 'Connect GitHub' }).click();
  await page.getByRole('button', { name: 'Connect GitHub' }).click();
  // Off to GitHub and back again.
  await page.getByRole('button', { name: `Connect ${name}-team` }).click();

  await expect(page.getByRole('link', { name: `${name}/website` })).toBeVisible();
  await page.getByRole('button', { name: `Track ${name}/app` }).click();
  const row = page.getByRole('listitem').filter({ hasText: `${name}/app` });
  await expect(row.getByText(/^Synced/)).toBeVisible();
  await expectNoSidewaysScrolling(page);

  await page.getByRole('link', { name: 'Pull requests' }).click();
  await page.getByRole('link', { name: 'Add dark mode' }).click();
  await expect(page.getByRole('heading', { name: 'Add dark mode' })).toBeVisible();
  await expect(page.getByText('Explains the change.')).toBeVisible();

  // A colleague without access on GitHub must not see the private repository.
  await page.getByRole('link', { name: 'Members' }).click();
  const colleague = await newPerson(browser);
  const email = `ben-${name}@example.test`;
  await page.getByLabel('Their email').fill(email);
  await page.getByRole('button', { name: 'Create invitation link' }).click();
  await colleague.goto(await page.getByLabel(`Link for ${email}`).inputValue());
  await colleague.getByRole('link', { name: 'Create an account' }).click();
  await colleague.getByLabel('Name').fill('Ben');
  await colleague.getByLabel('Password').fill('correct horse battery');
  await colleague.getByRole('button', { name: 'Create account' }).click();
  await colleague.getByRole('button', { name: 'Join Bookshop' }).click();
  await expect(colleague.getByText('There is nothing to show you yet.')).toBeVisible();

  const sent = await page.request.post(`${GITHUB}/control/stories/${name}/fail-run`);
  expect(await sent.json()).toEqual({ status: 202 });
  await expect(async () => {
    await page.goto('/notifications');
    await expect(page.getByRole('link', { name: 'Unread: CI failed on main' })).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 10_000 });
  await page.getByRole('link', { name: 'Unread: CI failed on main' }).click();
  await expect(page.getByRole('heading', { name: 'Break the build' })).toBeVisible();
  await expect(page.getByText('Failed', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByText('50%')).toBeVisible();
  await expectNoSidewaysScrolling(page);

  await colleague.goto('/notifications');
  await expect(colleague.getByText(/^Nothing yet/)).toBeVisible();
});

test('disconnecting removes what was copied', async ({ page }) => {
  const name = `team-${randomUUID().slice(0, 8)}`;
  await page.request.post(`${GITHUB}/control/stories/${name}`);
  await page.goto(`${GITHUB}/control/sign-in/${name}`);
  await register(page, 'Asha');
  await createOrganization(page, 'Short Stay');
  await page.getByRole('link', { name: 'Connect GitHub' }).click();
  await page.getByRole('button', { name: 'Connect GitHub' }).click();
  await page.getByRole('button', { name: `Connect ${name}-team` }).click();
  await expect(page.getByRole('link', { name: `${name}/app` })).toBeVisible();

  await page.getByRole('link', { name: 'GitHub', exact: true }).click();
  await page.getByRole('button', { name: `Disconnect ${name}-team` }).click();
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Connect GitHub' })).toBeVisible();
  await page.getByRole('link', { name: 'Repositories' }).click();
  await expect(page.getByText(/^No repositories yet/)).toBeVisible();
});
