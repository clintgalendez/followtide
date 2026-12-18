import { expect, type Page } from '@playwright/test';
import { mailpitUrl } from './playwright.config.ts';

/** A suffix that keeps names and addresses unique across tests and repeated local runs. */
export const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

interface MailpitMessage {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

/** Waits for an email to the address to reach Mailpit, then returns its subject and text. */
export async function waitForEmail(page: Page, address: string) {
  let found: MailpitMessage | undefined;
  await expect
    .poll(
      async () => {
        const response = await page.request.get(`${mailpitUrl}/api/v1/search`, {
          params: { query: `to:"${address}"` },
        });
        const { messages } = (await response.json()) as { messages: MailpitMessage[] };
        found = messages[0];
        return messages.length;
      },
      { message: `an email to ${address} in Mailpit`, timeout: 20_000 },
    )
    .toBeGreaterThan(0);
  if (!found) throw new Error('unreachable');
  const message = await page.request.get(`${mailpitUrl}/api/v1/message/${found.ID}`);
  const { Text } = (await message.json()) as { Text: string };
  return { subject: found.Subject, text: Text };
}

/** Creates a lead through the API, for tests that are not about adding leads. */
export async function createLead(page: Page, firstName: string) {
  const email = `${firstName.toLowerCase()}@example.com`;
  const response = await page.request.post('/api/leads', {
    data: { firstName, lastName: 'Tester', email, company: 'Example Co' },
  });
  expect(response.status()).toBe(201);
  return { ...((await response.json()) as { id: string }), email };
}
