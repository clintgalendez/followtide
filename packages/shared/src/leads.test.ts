import { describe, expect, it } from 'vitest';
import {
  formatPhone,
  leadInputSchema,
  leadListQuerySchema,
  leadUpdateSchema,
  normalizePhone,
} from './leads.ts';

const schema = leadInputSchema('PH');

function issues(input: unknown) {
  const result = schema.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
}

describe('normalizePhone', () => {
  it.each([
    ['0917 123 4567', '+639171234567'],
    ['+63 917-123-4567', '+639171234567'],
    ['+1 (202) 555-0143', '+12025550143'],
    ['+61 491 570 156', '+61491570156'],
  ])('reads %j as %s', (raw, expected) => {
    expect(normalizePhone(raw, 'PH')).toBe(expected);
  });

  it.each(['12345', 'not a number', '+1 202 555'])('rejects %j', (raw) => {
    expect(normalizePhone(raw, 'PH')).toBeUndefined();
  });
});

describe('leadInputSchema', () => {
  it('reports a missing contact together with other problems', () => {
    const result = leadInputSchema('PH').safeParse({ lastName: 'Reyes' });
    expect(result.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([
      ['firstName', 'Enter a first name'],
      ['email', 'Provide an email address or a phone number'],
    ]);
  });

  it('does not add a missing-contact error on top of an invalid email', () => {
    const result = leadInputSchema('PH').safeParse({ firstName: 'Ana', email: 'not-an-email' });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'Enter a valid email address',
    ]);
  });

  it('normalises contact details', () => {
    const lead = schema.parse({
      firstName: '  Ana ',
      email: ' Ana.Reyes@Example.COM ',
      phone: '0917 123 4567',
      tags: ['Webinar', 'webinar', ' Q3-Leads '],
    });
    expect(lead).toEqual({
      firstName: 'Ana',
      email: 'ana.reyes@example.com',
      phone: '+639171234567',
      tags: ['webinar', 'q3-leads'],
    });
  });

  it('treats blank optional fields as absent', () => {
    expect(
      schema.parse({ firstName: 'Ana', email: 'ana@example.com', phone: '  ', company: '' }),
    ).toEqual({
      firstName: 'Ana',
      email: 'ana@example.com',
    });
  });

  it('requires an email or a phone number', () => {
    expect(issues({ firstName: 'Ana' })).toEqual([
      'email: Provide an email address or a phone number',
    ]);
  });

  it('names the field that failed', () => {
    expect(issues({ firstName: 'Ana', phone: '12345' })).toEqual([
      'phone: Enter a valid phone number; include the country code for numbers outside PH',
    ]);
    expect(issues({ firstName: 'Ana', email: 'ana@', timeZone: 'Manila' })).toEqual([
      'email: Enter a valid email address',
      'timeZone: Use an IANA time zone such as Asia/Manila',
    ]);
  });

  it('rejects tags with unexpected characters', () => {
    expect(issues({ firstName: 'Ana', email: 'a@example.com', tags: ['<script>'] })).toHaveLength(
      1,
    );
  });
});

describe('leadUpdateSchema', () => {
  const update = leadUpdateSchema('PH');

  it('allows clearing optional fields with null', () => {
    expect(update.parse({ phone: null, company: null })).toEqual({ phone: null, company: null });
  });

  it('rejects unknown fields so typos are not silently ignored', () => {
    expect(update.safeParse({ stauts: 'replied' }).success).toBe(false);
  });
});

describe('leadListQuerySchema', () => {
  it('coerces paging values from the query string and applies defaults', () => {
    expect(leadListQuerySchema.parse({ page: '2', q: ' ana ', tag: '' })).toEqual({
      page: 2,
      pageSize: 25,
      q: 'ana',
    });
  });

  it('caps the page size', () => {
    expect(leadListQuerySchema.safeParse({ pageSize: '1000' }).success).toBe(false);
  });
});

describe('formatPhone', () => {
  it('formats stored numbers for reading', () => {
    expect(formatPhone('+12025550143')).toBe('+1 202 555 0143');
    expect(formatPhone('+639171234567')).toBe('+63 917 123 4567');
    expect(formatPhone('not a number')).toBe('not a number');
  });
});
