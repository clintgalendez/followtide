import nodemailer from 'nodemailer';
import { DeliveryError, type EmailSender } from './delivery.ts';

interface SmtpFailure {
  message: string;
  code?: string | undefined;
  command?: string | undefined;
  responseCode?: number | undefined;
  permanent?: boolean | undefined;
  timeoutType?: string | undefined;
}

/** SMTP commands that run before the message itself is transmitted. */
const beforeMessage = /^(CONN|EHLO|HELO|LHLO|STARTTLS|AUTH|MAIL|RCPT)/;

/**
 * An SMTP reply decides retries when there is one. Without a reply, the failure is retryable only
 * if it happened before the message was transmitted; a connection lost during DATA may have
 * delivered the message, so it is not retried.
 */
export function classifySmtpError(error: SmtpFailure): DeliveryError {
  if (error.responseCode !== undefined) {
    return new DeliveryError(`SMTP ${error.responseCode}: ${error.message}`, {
      retryable: error.permanent !== true,
      code: `smtp_${error.responseCode}`,
      cause: error,
    });
  }
  const neverSent =
    error.code === 'EDNS' ||
    beforeMessage.test(error.command ?? '') ||
    error.timeoutType === 'CONNECT_TIMEOUT' ||
    error.timeoutType === 'GREETING_TIMEOUT';
  return new DeliveryError(
    neverSent
      ? `Could not reach the mail server: ${error.message}`
      : `Outcome unknown: ${error.message}`,
    { retryable: neverSent, code: error.code ?? 'smtp_error', cause: error },
  );
}

export function createSmtpEmailSender(url: string, from: string): EmailSender {
  const transport = nodemailer.createTransport(url);
  return {
    async send(email) {
      try {
        const info = await transport.sendMail({ from, ...email });
        return { providerMessageId: info.messageId };
      } catch (error) {
        throw classifySmtpError(error as SmtpFailure);
      }
    },
  };
}
