import { describe, expect, it } from 'vitest';
import { defaultSendWindow, sequenceInputSchema } from './sequences.ts';

const email = {
  channel: 'email',
  delayMinutes: 0,
  subject: 'Hello {{firstName}}',
  body: 'Hi {{firstName}}',
};
const sms = { channel: 'sms', delayMinutes: 2 * 24 * 60, body: 'Quick note, {{firstName}}' };

function issues(input: unknown) {
  const result = sequenceInputSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
}

describe('sequenceInputSchema', () => {
  it('applies the default send window', () => {
    const parsed = sequenceInputSchema.parse({ name: 'Welcome', steps: [email, sms] });
    expect(parsed.sendWindow).toEqual(defaultSendWindow);
    expect(parsed.steps).toHaveLength(2);
  });

  it('requires a subject for email and forbids one for SMS', () => {
    expect(issues({ name: 'x', steps: [{ ...email, subject: undefined }] })).toEqual([
      'steps.0.subject: Invalid input: expected string, received undefined',
    ]);
    expect(issues({ name: 'x', steps: [{ ...sms, subject: 'Hi' }] })).toEqual([
      'steps.0: Unrecognized key: "subject"',
    ]);
  });

  it('points template problems at the step and field', () => {
    expect(issues({ name: 'x', steps: [email, { ...sms, body: 'Hi {{nickname}}' }] })).toEqual([
      'steps.1.body: Unknown variable {{nickname}}; use firstName, lastName, fullName, company',
    ]);
  });

  it('validates the send window', () => {
    expect(
      issues({
        name: 'x',
        steps: [email],
        sendWindow: { days: [], startMinute: 600, endMinute: 540 },
      }),
    ).toEqual([
      'sendWindow.days: Choose at least one day',
      'sendWindow.endMinute: The window must end after it starts',
    ]);
  });

  it('sorts and de-duplicates send days', () => {
    const parsed = sequenceInputSchema.parse({
      name: 'x',
      steps: [email],
      sendWindow: { days: [5, 1, 5, 3], startMinute: 0, endMinute: 1440 },
    });
    expect(parsed.sendWindow.days).toEqual([1, 3, 5]);
  });

  it('limits the number of steps and the delay', () => {
    expect(issues({ name: 'x', steps: [] })).toEqual(['steps: Add at least one step']);
    expect(issues({ name: 'x', steps: Array(11).fill(email) })).toEqual([
      'steps: A sequence can have at most 10 steps',
    ]);
    expect(issues({ name: 'x', steps: [{ ...sms, delayMinutes: 61 * 24 * 60 }] })).toEqual([
      'steps.0.delayMinutes: Delays are limited to 60 days',
    ]);
  });
});
