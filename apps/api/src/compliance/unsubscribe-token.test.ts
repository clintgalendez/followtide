import { describe, expect, it } from 'vitest';
import { createUnsubscribeToken, verifyUnsubscribeToken } from './unsubscribe-token.ts';

const secret = 'test-secret-that-is-long-enough-for-hmac';
const leadId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('unsubscribe tokens', () => {
  it('round-trips the lead id', () => {
    expect(verifyUnsubscribeToken(createUnsubscribeToken(leadId, secret), secret)).toBe(leadId);
  });

  it('rejects a token signed with another secret', () => {
    expect(
      verifyUnsubscribeToken(createUnsubscribeToken(leadId, 'another-secret'), secret),
    ).toBeUndefined();
  });

  it('rejects a token whose lead id was swapped', () => {
    const [, signature] = createUnsubscribeToken(leadId, secret).split('.');
    const otherLead = '3f2504e0-4f89-41d3-9a0c-0305e82c3302';
    expect(verifyUnsubscribeToken(`${otherLead}.${signature ?? ''}`, secret)).toBeUndefined();
  });

  it.each(['', 'nonsense', `${leadId}.`, `${leadId}.abc.def`, `not-a-uuid.${'a'.repeat(43)}`])(
    'rejects malformed token %j',
    (token) => {
      expect(verifyUnsubscribeToken(token, secret)).toBeUndefined();
    },
  );
});
