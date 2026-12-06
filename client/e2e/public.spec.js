// Public flows that need no login: landing, search, listing detail, mandi rates, language switch, login screen.
import { test, expect } from '@playwright/test';

test('landing page loads and links to browse', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('How it works')).toBeVisible();
  await page.getByRole('link', { name: 'Browse produce' }).first().click();
  await expect(page).toHaveURL(/\/browse/);
});

test('browse shows nearby listings and opens one', async ({ page }) => {
  await page.goto('/browse');
  await expect(page.getByText(/listings found/)).toBeVisible();
  const first = page.locator('a[href^="/listing/"]').first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page.getByText('Approximate area')).toBeVisible();
  await expect(page.getByText('Log in as a buyer to order')).toBeVisible();
});

test('radius filter re-runs the search', async ({ page }) => {
  await page.goto('/browse');
  await expect(page.getByText(/listings found/)).toBeVisible();
  const search = page.waitForResponse((r) => r.url().includes('/api/listings') && r.url().includes('radiusKm=5'));
  await page.locator('input[type=range]').fill('5');
  await search;
  await expect(page.getByText('Within 5 km')).toBeVisible();
});

test('mandi rates page renders', async ({ page }) => {
  await page.goto('/mandi');
  await expect(page.getByRole('heading', { name: 'Mandi rates' })).toBeVisible();
});

test('language switches to Hindi', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Switch language' }).click();
  await expect(page.getByText('कैसे काम करता है')).toBeVisible();
});

test('login validates the phone number', async ({ page }) => {
  await page.goto('/login');
  await page.locator('input[inputmode=numeric]').fill('12345');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await expect(page.getByText('Enter a valid 10-digit mobile number')).toBeVisible();
});
