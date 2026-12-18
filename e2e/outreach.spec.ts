import { expect, test } from '@playwright/test';
import { unique, waitForEmail } from './support.ts';

test('a lead imported from CSV is enrolled, emailed and can unsubscribe', async ({ page }) => {
  const id = unique();
  const address = `rina.${id}@example.com`;
  const sequenceName = `E2E welcome ${id}`;

  // Import one lead from a CSV file.
  await page.goto('/leads/import');
  await page.getByLabel('CSV file').setInputFiles({
    name: 'leads.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      `First name,Last name,Email,Time zone\nRina,Santos,${address},Asia/Manila\n`,
    ),
  });
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByRole('heading', { name: 'Check before importing' })).toBeFocused();
  await page.getByRole('button', { name: 'Import 1 lead' }).click();
  await expect(page.getByRole('heading', { name: 'Import complete' })).toBeFocused();

  // Create a sequence that may send at any time: an email now and a follow-up in a day.
  // shortcut: the window ends at 23:59, so a run in the lead's last minute of the day waits until
  // midnight and times out; rerun if that ever happens.
  await page.goto('/sequences/new');
  await page.getByLabel('Name').fill(sequenceName);
  await page.getByRole('checkbox', { name: 'Saturday' }).check();
  await page.getByRole('checkbox', { name: 'Sunday' }).check();
  await page.getByLabel('From').fill('00:00');
  await page.getByLabel('Until').fill('23:59');
  const step = page.getByRole('group', { name: 'Step 1: Email' });
  await step.getByLabel('Subject').fill('Welcome, {{firstName}}');
  await step.getByLabel('Message').fill('Hi {{firstName}}, thanks for your interest.');
  await page.getByRole('button', { name: 'Add email step' }).click();
  const followUp = page.getByRole('group', { name: 'Step 2: Email' });
  await followUp.getByLabel('Wait').fill('1');
  await followUp.getByLabel('Unit').selectOption('Days');
  await followUp.getByLabel('Subject').fill('Following up');
  await followUp.getByLabel('Message').fill('Any questions, {{firstName}}?');
  await page.getByRole('button', { name: 'Create sequence' }).click();
  await expect(page.getByRole('heading', { level: 1, name: sequenceName })).toBeVisible();

  // Find the lead, select it and enrol it.
  await page.goto(`/leads?q=${encodeURIComponent(address)}`);
  await page.getByRole('checkbox', { name: 'Select Rina Santos' }).check();
  await page.getByLabel('Sequence', { exact: true }).selectOption({ label: sequenceName });
  await page.getByRole('button', { name: 'Enrol 1 lead' }).click();
  await expect(page.getByText(`Enrolled 1 lead in “${sequenceName}”.`)).toBeVisible();

  // The worker sends the email; the message log shows it once it has gone.
  await expect(async () => {
    await page.goto('/messages?channel=email&status=sent');
    const row = page.getByRole('row').filter({ hasText: sequenceName });
    await expect(row).toContainText('Email: Welcome, Rina', { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });

  // It arrived, personalised, with an unsubscribe link.
  const email = await waitForEmail(page, address);
  expect(email.subject).toBe('Welcome, Rina');
  expect(email.text).toContain('Hi Rina, thanks for your interest.');
  const link = /http:\/\/localhost:\d+\/unsubscribe\/\S+/.exec(email.text)?.[0];
  expect(link).toBeDefined();

  // Opening the link asks first; confirming unsubscribes the lead and stops the sequence.
  await page.goto(link ?? '');
  await expect(page.getByRole('heading', { name: 'Unsubscribe from our emails?' })).toBeVisible();
  await page.getByRole('button', { name: 'Unsubscribe' }).click();
  await expect(page.getByRole('heading', { name: "You're unsubscribed" })).toBeVisible();

  await page.goto(`/leads?q=${encodeURIComponent(address)}`);
  await page.getByRole('link', { name: 'Rina Santos' }).click();
  const consent = page.getByRole('region', { name: 'Consent' });
  await expect(consent).toContainText('Unsubscribed on');
  await expect(page.getByRole('region', { name: 'Sequences' })).toContainText(
    `${sequenceName}: stopped because the lead unsubscribed from email`,
  );
});
