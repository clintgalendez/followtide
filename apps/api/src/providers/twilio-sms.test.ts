import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { startHttpStub } from '../../test/http-stub.ts';
import { DeliveryError } from './delivery.ts';
import { createTwilioSmsSender } from './twilio-sms.ts';

const stub = await startHttpStub();

/** A local port with nothing listening, so connecting is refused. */
async function closedPort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}
const accountSid = `AC${'0'.repeat(32)}`;

function sender(from = '+12025550100', baseUrl = stub.url) {
  return createTwilioSmsSender({
    accountSid,
    authToken: 'test-token',
    from,
    statusCallbackUrl: 'https://followtide.test/webhooks/twilio/status',
    baseUrl,
    timeoutMs: 500,
  });
}

async function failure(promise: Promise<unknown>) {
  const error = await promise.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(error).toBeInstanceOf(DeliveryError);
  return error as DeliveryError;
}

describe('Twilio SMS sender', () => {
  it('posts a form-encoded message with basic auth and a status callback', async () => {
    stub.reply({ status: 201, json: { sid: 'SM123', status: 'queued' } });
    const result = await sender().send({ to: '+639171234567', body: 'Hi Ana' });

    expect(result).toEqual({ providerMessageId: 'SM123' });
    const request = stub.requests.at(-1);
    expect(request).toMatchObject({
      method: 'POST',
      url: `/2010-04-01/Accounts/${accountSid}/Messages.json`,
    });
    expect(request?.headers.authorization).toBe(
      `Basic ${Buffer.from(`${accountSid}:test-token`).toString('base64')}`,
    );
    expect(request?.headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(Object.fromEntries(new URLSearchParams(request?.body))).toEqual({
      To: '+639171234567',
      Body: 'Hi Ana',
      From: '+12025550100',
      StatusCallback: 'https://followtide.test/webhooks/twilio/status',
    });
  });

  it('sends through a Messaging Service when the sender is an MG sid', async () => {
    stub.reply({ status: 201, json: { sid: 'SM124' } });
    await sender('MG0123').send({ to: '+639171234567', body: 'Hi' });
    const form = new URLSearchParams(stub.requests.at(-1)?.body);
    expect(form.get('MessagingServiceSid')).toBe('MG0123');
    expect(form.has('From')).toBe(false);
  });

  it.each([
    [400, { code: 21211, message: "The 'To' number is not valid." }, false, 'twilio_21211'],
    [
      400,
      { code: 21610, message: 'Attempt to send to unsubscribed recipient' },
      false,
      'twilio_21610',
    ],
    [429, { code: 20429, message: 'Too Many Requests' }, true, 'twilio_20429'],
    [503, undefined, true, 'http_503'],
  ])('maps HTTP %i to retryable=%s', async (status, json, retryable, code) => {
    stub.reply({ status, json });
    const error = await failure(sender().send({ to: '+639171234567', body: 'Hi' }));
    expect(error).toMatchObject({ retryable, code });
  });

  it('retries when Twilio cannot be reached at all', async () => {
    const unreachable = `http://127.0.0.1:${await closedPort()}`;
    const error = await failure(sender('+12025550100', unreachable).send({ to: '+1', body: 'x' }));
    expect(error).toMatchObject({ retryable: true, code: 'ECONNREFUSED' });
  });

  it('does not retry when the request may have reached Twilio but no answer came back', async () => {
    stub.reply('hang');
    const error = await failure(sender().send({ to: '+639171234567', body: 'Hi' }));
    expect(error.retryable).toBe(false);
    expect(error.message).toMatch(/^Outcome unknown/);
  });
});
