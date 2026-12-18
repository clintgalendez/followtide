import { expect, test, type Locator, type Page } from '@playwright/test';
import { unique } from './support.ts';

/** Presses Tab until the target has focus, proving it is reachable without a mouse. */
async function tabTo(page: Page, target: Locator, maxPresses = 40) {
  for (let i = 0; i < maxPresses; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Could not reach ${target.toString()} with ${maxPresses} presses of Tab`);
}

test('the skip link and main navigation work from the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  const nav = page.getByRole('navigation', { name: 'Main' });
  await page.goto('/');
  await tabTo(page, nav.getByRole('link', { name: 'Sequences' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Sequences' })).toBeVisible();
  // Focus moves to the new page's content, so a screen reader starts reading there.
  await expect(page.getByRole('main')).toBeFocused();
});

test('a lead can be added, including fixing errors, using only the keyboard', async ({ page }) => {
  const firstName = `Kei${unique()}`;
  await page.goto('/leads/new');

  // Submitting the empty form moves focus to a summary whose links lead to each field.
  await tabTo(page, page.getByRole('button', { name: 'Add lead' }));
  await page.keyboard.press('Enter');
  const summary = page.locator('.error-summary');
  await expect(summary).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(summary.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('First name')).toBeFocused();

  await page.keyboard.type(firstName);
  await tabTo(page, page.getByLabel('Email'));
  await page.keyboard.type(`${firstName.toLowerCase()}@example.com`);
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: firstName })).toBeVisible();
  await expect(page.getByRole('main')).toBeFocused();
});
