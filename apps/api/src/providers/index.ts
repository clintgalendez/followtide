import type { Logger } from 'pino';
import type { Config } from '../config.ts';
import type { EmailSender, SmsSender } from './delivery.ts';
import { createLogSmsSender } from './log-sms.ts';
import { createFakeMeetingProvider, type MeetingProvider } from './meetings.ts';
import { createSmtpEmailSender } from './smtp-email.ts';
import { createTwilioSmsSender } from './twilio-sms.ts';
import { createZoomMeetingProvider } from './zoom-meetings.ts';

export interface Senders {
  email: EmailSender;
  sms: SmsSender;
}

export function createSenders(config: Config, log: Logger): Senders {
  const email = createSmtpEmailSender(config.SMTP_URL, config.EMAIL_FROM);
  if (config.SMS_PROVIDER === 'log') return { email, sms: createLogSmsSender(log) };

  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM } = config;
  // loadConfig guarantees these when SMS_PROVIDER=twilio; this narrows the types.
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM) {
    throw new Error('Twilio settings missing');
  }
  return {
    email,
    sms: createTwilioSmsSender({
      accountSid: TWILIO_ACCOUNT_SID,
      authToken: TWILIO_AUTH_TOKEN,
      from: TWILIO_FROM,
      statusCallbackUrl: `${config.PUBLIC_BASE_URL}/webhooks/twilio/status`,
    }),
  };
}

export function createMeetingProvider(config: Config): MeetingProvider {
  if (config.MEETING_PROVIDER === 'fake') return createFakeMeetingProvider();
  return createZoomMeetingProvider({
    accountId: config.ZOOM_ACCOUNT_ID ?? '',
    clientId: config.ZOOM_CLIENT_ID ?? '',
    clientSecret: config.ZOOM_CLIENT_SECRET ?? '',
  });
}
