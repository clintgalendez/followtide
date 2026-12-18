import { describe, expect, it } from 'vitest';
import { meetingInputSchema } from './meetings.ts';

describe('meetingInputSchema', () => {
  it('applies defaults and accepts times with an offset', () => {
    expect(
      meetingInputSchema.parse({ topic: ' Intro call ', startTime: '2026-12-21T10:00:00+08:00' }),
    ).toEqual({
      topic: 'Intro call',
      startTime: '2026-12-21T10:00:00+08:00',
      durationMinutes: 30,
      sendInvite: true,
    });
  });

  it.each([
    [{ startTime: '2026-12-21T10:00:00' }, 'startTime'],
    [{ startTime: 'next Tuesday' }, 'startTime'],
    [{ durationMinutes: 5 }, 'durationMinutes'],
    [{ topic: '  ' }, 'topic'],
  ])('rejects %o', (override, path) => {
    const result = meetingInputSchema.safeParse({
      topic: 'Intro call',
      startTime: '2026-12-21T02:00:00Z',
      ...override,
    });
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([path]);
  });
});
