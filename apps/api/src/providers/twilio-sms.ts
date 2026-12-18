import { DeliveryError, type SmsSender } from './delivery.ts';

export interface TwilioOptions {
  accountSid: string;
  authToken: string;
  /** Sender number in E.164, or a Messaging Service SID (MG...). */
  from: string;
  statusCallbackUrl: string;
  baseUrl?: string;
  timeoutMs?: number;
}

/** Connection errors that mean the request never reached Twilio. */
const notSentCodes = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);

const causeCode = (error: unknown) =>
  error instanceof Error && error.cause instanceof Error && 'code' in error.cause
    ? String(error.cause.code)
    : undefined;

/** Sends SMS through Twilio's Messages REST API. */
export function createTwilioSmsSender(options: TwilioOptions): SmsSender {
  const baseUrl = options.baseUrl ?? 'https://api.twilio.com';
  const url = `${baseUrl}/2010-04-01/Accounts/${encodeURIComponent(options.accountSid)}/Messages.json`;
  const authorization = `Basic ${Buffer.from(`${options.accountSid}:${options.authToken}`).toString('base64')}`;

  return {
    async send({ to, body }) {
      const form = new URLSearchParams({
        To: to,
        Body: body,
        StatusCallback: options.statusCallbackUrl,
      });
      form.set(options.from.startsWith('MG') ? 'MessagingServiceSid' : 'From', options.from);

      let response: Response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: { authorization, 'content-type': 'application/x-www-form-urlencoded' },
          body: form,
          signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
        });
      } catch (error) {
        const code = causeCode(error);
        const notSent = code !== undefined && notSentCodes.has(code);
        throw new DeliveryError(
          notSent
            ? `Could not reach Twilio: ${code}`
            : `Outcome unknown: no response from Twilio (${(error as Error).name})`,
          { retryable: notSent, code: code ?? 'no_response', cause: error },
        );
      }

      const payload = (await response.json().catch(() => ({}))) as {
        sid?: string;
        code?: number;
        message?: string;
      };
      if (response.ok && payload.sid) return { providerMessageId: payload.sid };

      const detail = payload.code ? ` error ${payload.code}` : '';
      throw new DeliveryError(
        `Twilio ${response.status}${detail}: ${payload.message ?? response.statusText}`,
        {
          retryable: response.status === 429 || response.status >= 500,
          code: payload.code ? `twilio_${payload.code}` : `http_${response.status}`,
        },
      );
    },
  };
}
