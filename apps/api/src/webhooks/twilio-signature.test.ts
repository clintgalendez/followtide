import { describe, expect, it } from 'vitest';
import { isValidTwilioSignature, twilioSignature } from './twilio-signature.ts';

// The worked example from https://www.twilio.com/docs/usage/security
const url = 'https://example.com/myapp.php?foo=1&bar=2';
const params = {
  Digits: '1234',
  To: '+18005551212',
  From: '+14158675310',
  Caller: '+14158675310',
  CallSid: 'CA1234567890ABCDE',
};

describe('Twilio request signatures', () => {
  it("matches Twilio's documented example", () => {
    expect(twilioSignature('12345', url, params)).toBe('L/OH5YylLD5NRKLltdqwSvS0BnU=');
  });

  it('accepts the right signature and rejects anything else', () => {
    const signature = 'L/OH5YylLD5NRKLltdqwSvS0BnU=';
    expect(isValidTwilioSignature('12345', url, params, signature)).toBe(true);
    expect(isValidTwilioSignature('54321', url, params, signature)).toBe(false);
    expect(isValidTwilioSignature('12345', url, { ...params, Digits: '9999' }, signature)).toBe(
      false,
    );
    expect(isValidTwilioSignature('12345', `${url}&baz=3`, params, signature)).toBe(false);
    expect(isValidTwilioSignature('12345', url, params, undefined)).toBe(false);
    expect(isValidTwilioSignature('12345', url, params, 'short')).toBe(false);
  });
});
