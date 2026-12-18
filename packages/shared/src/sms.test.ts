import { describe, expect, it } from 'vitest';
import { estimateSms } from './sms.ts';

describe('estimateSms', () => {
  it('fits 160 GSM-7 characters in one segment and splits longer text into 153-unit parts', () => {
    expect(estimateSms('a'.repeat(160))).toEqual({
      encoding: 'GSM-7',
      units: 160,
      segments: 1,
      unitsPerSegment: 160,
    });
    expect(estimateSms('a'.repeat(161))).toMatchObject({ segments: 2, unitsPerSegment: 153 });
    expect(estimateSms('a'.repeat(306))).toMatchObject({ segments: 2 });
    expect(estimateSms('a'.repeat(307))).toMatchObject({ segments: 3 });
  });

  it('counts extension characters such as € and [ as two units', () => {
    expect(estimateSms('€'.repeat(80))).toMatchObject({
      encoding: 'GSM-7',
      units: 160,
      segments: 1,
    });
    expect(estimateSms('['.repeat(81))).toMatchObject({ units: 162, segments: 2 });
  });

  it('keeps accented letters from the GSM-7 set, such as ñ and é, in GSM-7', () => {
    expect(estimateSms('Señor José, salamat po!').encoding).toBe('GSM-7');
  });

  it('switches to UCS-2 for characters outside GSM-7, counting UTF-16 units', () => {
    expect(estimateSms('Hi “Ana”')).toMatchObject({ encoding: 'UCS-2', units: 8, segments: 1 });
    expect(estimateSms('a'.repeat(70))).toMatchObject({ encoding: 'GSM-7' });
    expect(estimateSms('ç' + 'a'.repeat(69))).toMatchObject({
      encoding: 'UCS-2',
      units: 70,
      segments: 1,
    });
    expect(estimateSms('ç' + 'a'.repeat(70))).toMatchObject({ segments: 2, unitsPerSegment: 67 });
    expect(estimateSms('🙂')).toMatchObject({ encoding: 'UCS-2', units: 2 });
  });

  it('reports zero segments for an empty message', () => {
    expect(estimateSms('')).toMatchObject({ units: 0, segments: 0 });
  });
});
