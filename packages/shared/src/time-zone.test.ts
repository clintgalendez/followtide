import { describe, expect, it } from 'vitest';
import { isValidTimeZone } from './time-zone.ts';

describe('isValidTimeZone', () => {
  it.each(['Asia/Manila', 'America/Los_Angeles', 'Europe/London', 'UTC'])('accepts %s', (zone) => {
    expect(isValidTimeZone(zone)).toBe(true);
  });

  it.each(['', ' ', 'Mars/Olympus_Mons', 'GMT+25', 'Manila'])('rejects %j', (zone) => {
    expect(isValidTimeZone(zone)).toBe(false);
  });
});
