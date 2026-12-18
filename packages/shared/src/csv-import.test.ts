import { describe, expect, it } from 'vitest';
import { maxImportRows, parseLeadCsv } from './csv-import.ts';

function parseOk(text: string) {
  const result = parseLeadCsv(text, 'PH');
  if (!result.ok) throw new Error(result.error);
  return result;
}

describe('parseLeadCsv', () => {
  it('maps common header spellings and normalises values', () => {
    const result = parseOk(
      'First Name,last_name,E-mail Address,Mobile Number,Organization,TZ,Labels\n' +
        'Ana,Reyes,ANA@example.com,+1 202 555 0143,Harbor Labs,America/New_York,webinar; VIP\n',
    );
    expect(result.rows).toEqual([
      {
        line: 2,
        lead: {
          firstName: 'Ana',
          lastName: 'Reyes',
          email: 'ana@example.com',
          phone: '+12025550143',
          company: 'Harbor Labs',
          timeZone: 'America/New_York',
          tags: ['webinar', 'vip'],
        },
      },
    ]);
    expect(result.rejected).toEqual([]);
  });

  it('handles a BOM, CRLF line endings, quoted commas, escaped quotes and blank lines', () => {
    const result = parseOk(
      '\uFEFFfirst name,email,company\r\n' +
        'Ben,ben@example.org,"Okafor, Sons & Co"\r\n' +
        '\r\n' +
        'Carla,carla@example.net,"The ""Quoted"" Studio"\r\n',
    );
    expect(result.rows.map((r) => [r.line, r.lead.company])).toEqual([
      [2, 'Okafor, Sons & Co'],
      [4, 'The "Quoted" Studio'],
    ]);
  });

  it('reports the starting line of a row that contains a quoted newline', () => {
    const result = parseOk('first name,email,company\n"Dana",not-an-email,"Line one\nline two"\n');
    expect(result.rejected).toEqual([{ line: 2, errors: ['Email: Enter a valid email address'] }]);
  });

  it('keeps valid rows and explains each invalid one', () => {
    const result = parseOk(
      'first name,email,phone\n' +
        'Ana,ana@example.com,\n' +
        ',nameless@example.com,\n' +
        'Ben,,12345\n' +
        'Carla,,\n',
    );
    expect(result.rows.map((r) => r.lead.firstName)).toEqual(['Ana']);
    expect(result.rejected).toEqual([
      { line: 3, errors: ['First name: Invalid input: expected string, received undefined'] },
      {
        line: 4,
        errors: [
          'Phone: Enter a valid phone number; include the country code for numbers outside PH',
        ],
      },
      { line: 5, errors: ['Email: Provide an email address or a phone number'] },
    ]);
  });

  it('rejects rows that repeat an email or phone earlier in the file', () => {
    const result = parseOk(
      'first name,email,phone\n' +
        'Ana,ana@example.com,\n' +
        'Ana again,ANA@example.com,\n' +
        'Ben,,+61 491 570 156\n' +
        'Ben again,ben@example.org,+61491570156\n',
    );
    expect(result.rows.map((r) => r.lead.firstName)).toEqual(['Ana', 'Ben']);
    expect(result.rejected).toEqual([
      { line: 3, errors: ['Duplicate of line 2 in this file'] },
      { line: 5, errors: ['Duplicate of line 4 in this file'] },
    ]);
  });

  it('lists columns it does not recognise', () => {
    expect(
      parseOk('first name,email,favourite colour\nAna,ana@example.com,teal\n').ignoredColumns,
    ).toEqual(['favourite colour']);
  });

  it.each([
    ['', 'The file is empty'],
    ['email\nana@example.com\n', 'The file needs a "First name" column'],
    ['first name,company\nAna,Harbor\n', 'The file needs an "Email" or "Phone" column'],
  ])('fails the whole file for %j', (text, error) => {
    expect(parseLeadCsv(text, 'PH')).toEqual({ ok: false, error });
  });

  it('fails on malformed CSV with the line number', () => {
    const result = parseLeadCsv('first name,email\n"Ana,ana@example.com\n', 'PH');
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringMatching(/not valid CSV.*line 2/) as unknown,
    });
  });

  it('enforces the row limit', () => {
    const text = 'first name,email\n' + 'A,a@example.com\n'.repeat(maxImportRows + 1);
    expect(parseLeadCsv(text, 'PH')).toEqual({
      ok: false,
      error: `The file has ${maxImportRows + 1} rows; the limit is ${maxImportRows}`,
    });
  });
});
