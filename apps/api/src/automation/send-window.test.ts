import type { SendWindow } from '@followtide/shared';
import { describe, expect, it } from 'vitest';
import { nextSendTime } from './send-window.ts';

const businessHours: SendWindow = {
  days: [1, 2, 3, 4, 5],
  startMinute: 9 * 60,
  endMinute: 17 * 60,
};
const always: SendWindow = { days: [1, 2, 3, 4, 5, 6, 7], startMinute: 0, endMinute: 1440 };

const at = (iso: string) => new Date(iso);
const next = (iso: string, zone: string, window = businessHours) =>
  nextSendTime(at(iso), zone, window).toISOString();

// 2026-12-16 is a Wednesday. Manila is UTC+8 with no daylight saving time.
describe('nextSendTime', () => {
  it('returns the same instant when it is already inside the window', () => {
    expect(next('2026-12-16T02:00:00Z', 'Asia/Manila')).toBe('2026-12-16T02:00:00.000Z'); // 10:00
  });

  it('waits for the window to open later the same day', () => {
    expect(next('2026-12-15T23:30:00Z', 'Asia/Manila')).toBe('2026-12-16T01:00:00.000Z'); // 07:30 → 09:00
  });

  it('treats the end of the window as closed and moves to the next allowed day', () => {
    expect(next('2026-12-16T09:00:00Z', 'Asia/Manila')).toBe('2026-12-17T01:00:00.000Z'); // 17:00 → Thu 09:00
  });

  it('skips the weekend', () => {
    expect(next('2026-12-18T10:00:00Z', 'Asia/Manila')).toBe('2026-12-21T01:00:00.000Z'); // Fri 18:00 → Mon 09:00
    expect(next('2026-12-19T04:00:00Z', 'Asia/Manila')).toBe('2026-12-21T01:00:00.000Z'); // Sat noon → Mon 09:00
  });

  it('gives the same moment different answers in different time zones', () => {
    const moment = '2026-12-16T02:00:00Z';
    expect(next(moment, 'Asia/Manila')).toBe('2026-12-16T02:00:00.000Z'); // Wed 10:00, open
    expect(next(moment, 'Australia/Sydney')).toBe('2026-12-16T02:00:00.000Z'); // Wed 13:00 AEDT, open
    expect(next(moment, 'Europe/London')).toBe('2026-12-16T09:00:00.000Z'); // Wed 02:00 → 09:00 GMT
    expect(next(moment, 'America/Los_Angeles')).toBe('2026-12-16T17:00:00.000Z'); // Tue 18:00 → Wed 09:00 PST
  });

  it('moves a window start that falls in a spring-forward gap to after the gap', () => {
    // Los Angeles skips 02:00–03:00 on Sunday 2026-03-08, so 02:30 does not exist that day.
    const earlyMorning: SendWindow = { days: [7], startMinute: 150, endMinute: 300 };
    expect(next('2026-03-08T07:00:00Z', 'America/Los_Angeles', earlyMorning)).toBe(
      '2026-03-08T10:30:00.000Z', // 03:30 PDT
    );
  });

  it('uses the first occurrence of a repeated time when clocks fall back', () => {
    // Los Angeles repeats 01:00–02:00 on Sunday 2026-11-01.
    const earlyMorning: SendWindow = { days: [7], startMinute: 90, endMinute: 300 };
    expect(next('2026-11-01T07:00:00Z', 'America/Los_Angeles', earlyMorning)).toBe(
      '2026-11-01T08:30:00.000Z', // 01:30 PDT
    );
  });

  it('keeps the same local opening time across a daylight saving change', () => {
    // Saturday evening PST; next opening is Monday 09:00 PDT after the 2026-03-08 change.
    expect(next('2026-03-08T02:00:00Z', 'America/Los_Angeles')).toBe('2026-03-09T16:00:00.000Z');
  });

  it('never delays when the window covers every hour of every day', () => {
    expect(next('2026-12-19T23:59:59Z', 'Asia/Manila', always)).toBe('2026-12-19T23:59:59.000Z');
  });

  it('finds a window that opens only once a week', () => {
    const sundays: SendWindow = { days: [7], startMinute: 600, endMinute: 660 };
    expect(next('2026-12-21T03:00:00Z', 'Asia/Manila', sundays)).toBe('2026-12-27T02:00:00.000Z'); // Mon → next Sun 10:00
  });
});
