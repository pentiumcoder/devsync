import { expect, test } from '@playwright/test';

test('shows live service status from the running API', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('All services are running')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'MongoDB' })).toContainText('Running');
  await expect(page.getByRole('listitem').filter({ hasText: 'Redis' })).toContainText('Running');

  const recheck = page.waitForResponse('**/api/v1/health/ready');
  await page.getByRole('button', { name: 'Check again' }).click();
  expect((await recheck).status()).toBe(200);
});

test('fits the screen without sideways scrolling', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('All services are running')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('opens a not-found page and returns to the start', async ({ page }) => {
  await page.goto('/missing');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to system status' }).click();
  await expect(page.getByRole('heading', { name: 'System status' })).toBeVisible();
});
