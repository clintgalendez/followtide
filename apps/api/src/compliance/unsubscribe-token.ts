import { createHmac, timingSafeEqual } from 'node:crypto';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const sign = (leadId: string, secret: string) =>
  createHmac('sha256', secret).update(`unsubscribe:${leadId}`).digest('base64url');

/** A token that proves a link was issued for this lead, without storing anything. */
export function createUnsubscribeToken(leadId: string, secret: string): string {
  return `${leadId}.${sign(leadId, secret)}`;
}

/** The lead id a token was issued for, or undefined if the token was not issued by us. */
export function verifyUnsubscribeToken(token: string, secret: string): string | undefined {
  const [leadId = '', signature = '', ...rest] = token.split('.');
  if (rest.length > 0 || !uuid.test(leadId)) return undefined;
  const expected = Buffer.from(sign(leadId, secret));
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected)
    ? leadId
    : undefined;
}

/** Builds the public unsubscribe URL for a lead. */
export function unsubscribeLinks(publicBaseUrl: string, secret: string) {
  return {
    unsubscribeUrl: (leadId: string) =>
      `${publicBaseUrl}/unsubscribe/${createUnsubscribeToken(leadId, secret)}`,
  };
}
export type MessageLinks = ReturnType<typeof unsubscribeLinks>;
