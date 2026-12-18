import { describe, expect, it } from 'vitest';
import { retryDelayMs } from './backoff.ts';

describe('retryDelayMs', () => {
  it('doubles from 30 seconds with jitter in the upper half of each step', () => {
    expect([1, 2, 3].map((n) => retryDelayMs(n, () => 0))).toEqual([15_000, 30_000, 60_000]);
    expect([1, 2, 3].map((n) => retryDelayMs(n, () => 1))).toEqual([30_000, 60_000, 120_000]);
  });

  it('caps the delay at one hour', () => {
    expect(retryDelayMs(20, () => 1)).toBe(3_600_000);
  });
});
