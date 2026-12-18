import { type Info, parse } from 'csv-parse/sync';
import type { CountryCode } from 'libphonenumber-js';
import { type LeadInput, leadInputSchema } from './leads.ts';

export const maxImportBytes = 2 * 1024 * 1024;
export const maxImportRows = 5_000;

type Field = 'firstName' | 'lastName' | 'email' | 'phone' | 'company' | 'timeZone' | 'tags';

/** Header spellings we accept, compared after lower-casing and dropping spaces, dashes and underscores. */
const headerAliases: Record<string, Field> = {
  firstname: 'firstName',
  first: 'firstName',
  givenname: 'firstName',
  lastname: 'lastName',
  last: 'lastName',
  surname: 'lastName',
  familyname: 'lastName',
  email: 'email',
  emailaddress: 'email',
  mail: 'email',
  phone: 'phone',
  phonenumber: 'phone',
  mobile: 'phone',
  mobilenumber: 'phone',
  cell: 'phone',
  company: 'company',
  companyname: 'company',
  organisation: 'company',
  organization: 'company',
  timezone: 'timeZone',
  tz: 'timeZone',
  tags: 'tags',
  tag: 'tags',
  labels: 'tags',
};

const fieldLabels: Record<string, string> = {
  firstName: 'First name',
  lastName: 'Last name',
  email: 'Email',
  phone: 'Phone',
  company: 'Company',
  timeZone: 'Time zone',
  tags: 'Tags',
};

export interface ParsedCsvRow {
  /** Line in the file where the row starts; the header is line 1. */
  line: number;
  lead: LeadInput;
}

export interface RejectedCsvRow {
  line: number;
  errors: string[];
}

export type LeadCsvParseResult =
  | { ok: false; error: string }
  | { ok: true; rows: ParsedCsvRow[]; rejected: RejectedCsvRow[]; ignoredColumns: string[] };

const normaliseHeader = (header: string) => header.toLowerCase().replace(/[\s_-]+/g, '');

/**
 * Parses and validates a lead CSV. Problems with the file as a whole (unreadable, missing required
 * columns, too many rows) fail the parse; problems with individual rows are collected per row so
 * the valid rows can still be imported.
 */
export function parseLeadCsv(text: string, defaultCountry: CountryCode): LeadCsvParseResult {
  let records: { record: string[]; info: Info }[];
  try {
    // csv-parse's types do not model `info: true`, which wraps each record with its position.
    records = parse(text, {
      bom: true,
      info: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    }) as unknown as typeof records;
  } catch (error) {
    return { ok: false, error: `The file is not valid CSV: ${(error as Error).message}` };
  }

  const [header, ...data] = records;
  if (!header) return { ok: false, error: 'The file is empty' };
  if (data.length > maxImportRows) {
    return { ok: false, error: `The file has ${data.length} rows; the limit is ${maxImportRows}` };
  }

  const columns = header.record.map((name) => headerAliases[normaliseHeader(name)]);
  const ignoredColumns = header.record.filter((_, index) => columns[index] === undefined);
  if (!columns.includes('firstName')) {
    return { ok: false, error: 'The file needs a "First name" column' };
  }
  if (!columns.includes('email') && !columns.includes('phone')) {
    return { ok: false, error: 'The file needs an "Email" or "Phone" column' };
  }

  const schema = leadInputSchema(defaultCountry);
  const rows: ParsedCsvRow[] = [];
  const rejected: RejectedCsvRow[] = [];
  const seen = new Map<string, number>();

  for (const { record, info } of data) {
    const newlinesInside = record.reduce(
      (sum, value) => sum + (value.match(/\n/g)?.length ?? 0),
      0,
    );
    const line = info.lines - newlinesInside;

    const raw: Partial<Record<Field, string>> = {};
    columns.forEach((field, index) => {
      const value = record[index];
      if (field && value !== undefined && value !== '' && raw[field] === undefined)
        raw[field] = value;
    });

    const result = schema.safeParse({
      ...raw,
      tags: raw.tags
        ?.split(/[;|]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
    });
    if (!result.success) {
      rejected.push({
        line,
        errors: result.error.issues.map((issue) => {
          const field = String(issue.path[0] ?? '');
          return `${fieldLabels[field] ?? field}: ${issue.message}`;
        }),
      });
      continue;
    }

    const lead = result.data;
    const keys = [lead.email && `email:${lead.email}`, lead.phone && `phone:${lead.phone}`];
    const duplicateOf = keys
      .map((key) => key && seen.get(key))
      .find((found) => found !== undefined);
    if (duplicateOf !== undefined) {
      rejected.push({ line, errors: [`Duplicate of line ${duplicateOf} in this file`] });
      continue;
    }
    for (const key of keys) if (key) seen.set(key, line);
    rows.push({ line, lead });
  }

  return { ok: true, rows, rejected, ignoredColumns };
}
