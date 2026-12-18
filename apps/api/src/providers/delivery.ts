/**
 * A failed send. `retryable` is true only when the provider certainly did not accept the
 * message, so retrying cannot produce a duplicate.
 */
export class DeliveryError extends Error {
  readonly retryable: boolean;
  readonly code: string;

  constructor(message: string, options: { retryable: boolean; code: string; cause?: unknown }) {
    super(message, { cause: options.cause });
    this.name = 'DeliveryError';
    this.retryable = options.retryable;
    this.code = options.code;
  }
}

export interface SendResult {
  providerMessageId: string;
}

export interface OutboundEmail {
  to: string;
  subject: string;
  text: string;
  headers?: Record<string, string>;
}

export interface OutboundSms {
  to: string;
  body: string;
}

export interface EmailSender {
  send(email: OutboundEmail): Promise<SendResult>;
}

export interface SmsSender {
  send(sms: OutboundSms): Promise<SendResult>;
}
