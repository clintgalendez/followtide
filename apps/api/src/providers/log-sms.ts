import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { SmsSender } from './delivery.ts';

/** Local-development SMS sender: logs instead of sending. Never used when Twilio is configured. */
export function createLogSmsSender(log: Logger): SmsSender {
  return {
    send({ to, body }) {
      const providerMessageId = `log-${randomUUID()}`;
      log.info(
        { providerMessageId, to: `${to.slice(0, -4)}****`, characters: body.length },
        'SMS not sent: SMS_PROVIDER=log',
      );
      return Promise.resolve({ providerMessageId });
    },
  };
}
