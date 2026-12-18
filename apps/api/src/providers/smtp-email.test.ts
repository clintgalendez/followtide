import { describe, expect, it } from 'vitest';
import { testConfig } from '../../test/harness.ts';
import { classifySmtpError, createSmtpEmailSender } from './smtp-email.ts';

const mailpitUrl = process.env.TEST_MAILPIT_URL ?? 'http://localhost:8025';

describe('classifySmtpError', () => {
  it.each([
    [{ message: 'Mailbox busy', responseCode: 451, permanent: false }, true],
    [{ message: 'No such user', responseCode: 550, permanent: true }, false],
    [{ message: 'connect ECONNREFUSED', code: 'ESOCKET', command: 'CONN' }, true],
    [{ message: 'getaddrinfo ENOTFOUND', code: 'EDNS' }, true],
    [
      { message: 'Greeting never received', code: 'ETIMEDOUT', timeoutType: 'GREETING_TIMEOUT' },
      true,
    ],
    [{ message: 'Connection closed', code: 'ECONNECTION', command: 'DATA' }, false],
    [{ message: 'Timeout', code: 'ETIMEDOUT', timeoutType: 'SOCKET_TIMEOUT' }, false],
  ])('%o is retryable: %s', (error, retryable) => {
    expect(classifySmtpError(error).retryable).toBe(retryable);
  });
});

describe('SMTP email sender', () => {
  it('delivers a plain-text message to the SMTP server', async () => {
    const to = `smtp-test-${Date.now()}@example.com`;
    const sender = createSmtpEmailSender(testConfig.SMTP_URL, testConfig.EMAIL_FROM);
    const { providerMessageId } = await sender.send({
      to,
      subject: 'Welcome, Ana',
      text: 'Hi Ana,\n\nThanks for your interest.',
      headers: { 'X-Followtide-Test': 'yes' },
    });
    expect(providerMessageId).toMatch(/^<.+>$/);

    const search = await fetch(
      `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
    );
    const { messages } = (await search.json()) as {
      messages: { Subject: string; From: { Address: string } }[];
    };
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      Subject: 'Welcome, Ana',
      From: { Address: 'outreach@example.com' },
    });
  });
});
