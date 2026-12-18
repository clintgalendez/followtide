import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createLead, unique } from './support.ts';

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const widths = [360, 1280];

/** Fails on any axe violation, and on horizontal scrolling, at a phone and a desktop width. */
async function checkPage(page: Page) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze();
    expect(
      violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        targets: nodes.map((n) => n.target),
      })),
      `axe violations at ${width}px`,
    ).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

const staticPages = [
  ['overview', '/'],
  ['leads', '/leads'],
  ['add lead', '/leads/new'],
  ['import', '/leads/import'],
  ['sequences', '/sequences'],
  ['new sequence', '/sequences/new'],
  ['messages', '/messages'],
  ['not found', '/no-such-page'],
] as const;

for (const [name, path] of staticPages) {
  test(`${name} page has no accessibility violations`, async ({ page }) => {
    await open(page, path);
    await checkPage(page);
  });
}

test('lead and sequence detail pages have no accessibility violations', async ({ page }) => {
  const lead = await createLead(page, `Axe${unique()}`);
  await open(page, `/leads/${lead.id}`);
  await checkPage(page);

  const response = await page.request.post('/api/sequences', {
    data: {
      name: `Axe sequence ${unique()}`,
      steps: [{ channel: 'email', delayMinutes: 0, subject: 'Hi', body: 'Hello {{firstName}}' }],
    },
  });
  expect(response.status()).toBe(201);
  const sequence = (await response.json()) as { id: string };
  await open(page, `/sequences/${sequence.id}`);
  await page.getByRole('button', { name: 'Archive…' }).click();
  await checkPage(page);
});

test('forms showing errors have no accessibility violations', async ({ page }) => {
  await open(page, '/leads/new');
  await page.getByRole('button', { name: 'Add lead' }).click();
  await expect(page.getByRole('heading', { name: /There (is|are) \d+ problems?/ })).toBeVisible();
  await checkPage(page);

  await open(page, '/sequences/new');
  await page.getByRole('button', { name: 'Create sequence' }).click();
  await expect(page.getByRole('heading', { name: /There (is|are) \d+ problems?/ })).toBeVisible();
  await checkPage(page);
});
