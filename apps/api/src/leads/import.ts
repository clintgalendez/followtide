import {
  type CountryCode,
  type ImportResult,
  type LeadInput,
  parseLeadCsv,
} from '@followtide/shared';
import { eq, inArray, or } from 'drizzle-orm';
import type { Database } from '../db/client.ts';
import { activities, leads } from '../db/schema.ts';
import { AppError } from '../http/errors.ts';
import { asDuplicateLeadError } from './service.ts';

type LeadRow = typeof leads.$inferSelect;
type LeadInsert = typeof leads.$inferInsert;

export interface ImportOptions {
  defaultCountry: CountryCode;
  defaultTimeZone: string;
  dryRun: boolean;
}

/**
 * What an import row would change on an existing lead. Rows may fill in a missing email or phone
 * but never replace an existing one, so a re-import cannot silently redirect someone's messages.
 */
function changesFor(target: LeadRow, lead: LeadInput): Partial<LeadInsert> {
  const changes: Partial<LeadInsert> = {};
  if (lead.firstName !== target.firstName) changes.firstName = lead.firstName;
  if (lead.lastName !== undefined && lead.lastName !== target.lastName)
    changes.lastName = lead.lastName;
  if (lead.company !== undefined && lead.company !== target.company) changes.company = lead.company;
  if (lead.timeZone !== undefined && lead.timeZone !== target.timeZone)
    changes.timeZone = lead.timeZone;
  if (lead.email !== undefined && target.email === null) changes.email = lead.email;
  if (lead.phone !== undefined && target.phone === null) changes.phone = lead.phone;
  if (lead.tags) {
    const merged = [...new Set([...target.tags, ...lead.tags])];
    if (merged.length !== target.tags.length) changes.tags = merged;
  }
  return changes;
}

function conflictWith(target: LeadRow, lead: LeadInput): string | undefined {
  if (lead.email && target.email && lead.email !== target.email) {
    return 'Matches an existing lead by phone, but that lead has a different email address';
  }
  if (lead.phone && target.phone && lead.phone !== target.phone) {
    return 'Matches an existing lead by email, but that lead has a different phone number';
  }
  return undefined;
}

/** Imports leads from CSV text: creates new leads, updates matching ones, and reports rejected rows. */
export async function importLeads(
  db: Database,
  csv: string,
  options: ImportOptions,
): Promise<ImportResult> {
  const parsed = parseLeadCsv(csv, options.defaultCountry);
  if (!parsed.ok) throw new AppError(400, 'invalid_csv', parsed.error);

  const rejected = [...parsed.rejected];
  const result: ImportResult = {
    dryRun: options.dryRun,
    totalRows: parsed.rows.length + parsed.rejected.length,
    created: 0,
    updated: 0,
    unchanged: 0,
    rejected,
    ignoredColumns: parsed.ignoredColumns,
  };

  try {
    return await db.transaction(async (tx) => {
      const emails = parsed.rows.flatMap((row) => row.lead.email ?? []);
      const phones = parsed.rows.flatMap((row) => row.lead.phone ?? []);
      const existing =
        emails.length + phones.length === 0
          ? []
          : await tx
              .select()
              .from(leads)
              .where(or(inArray(leads.email, emails), inArray(leads.phone, phones)))
              .for('update');
      const byEmail = new Map(existing.flatMap((l) => (l.email ? [[l.email, l] as const] : [])));
      const byPhone = new Map(existing.flatMap((l) => (l.phone ? [[l.phone, l] as const] : [])));

      const creates: LeadInsert[] = [];
      const updates: { id: string; changes: Partial<LeadInsert> }[] = [];
      const claimedBy = new Map<string, number>();

      for (const { line, lead } of parsed.rows) {
        const emailMatch = lead.email ? byEmail.get(lead.email) : undefined;
        const phoneMatch = lead.phone ? byPhone.get(lead.phone) : undefined;
        if (emailMatch && phoneMatch && emailMatch.id !== phoneMatch.id) {
          rejected.push({
            line,
            errors: ['Email and phone belong to two different existing leads'],
          });
          continue;
        }

        const target = emailMatch ?? phoneMatch;
        if (!target) {
          creates.push({
            ...lead,
            timeZone: lead.timeZone ?? options.defaultTimeZone,
            source: 'import',
          });
          continue;
        }

        const earlierLine = claimedBy.get(target.id);
        const conflict =
          earlierLine === undefined
            ? conflictWith(target, lead)
            : `Matches the same existing lead as line ${earlierLine}`;
        if (conflict) {
          rejected.push({ line, errors: [conflict] });
          continue;
        }
        claimedBy.set(target.id, line);

        const changes = changesFor(target, lead);
        if (Object.keys(changes).length === 0) result.unchanged += 1;
        else updates.push({ id: target.id, changes });
      }

      rejected.sort((a, b) => a.line - b.line);
      result.created = creates.length;
      result.updated = updates.length;
      if (options.dryRun) return result;

      // Chunked so a large file stays well under Postgres's limit on bind parameters.
      for (let start = 0; start < creates.length; start += 500) {
        const inserted = await tx
          .insert(leads)
          .values(creates.slice(start, start + 500))
          .returning({ id: leads.id });
        await tx
          .insert(activities)
          .values(inserted.map(({ id }) => ({ leadId: id, type: 'lead_imported' as const })));
      }
      for (const { id, changes } of updates) {
        await tx.update(leads).set(changes).where(eq(leads.id, id));
        await tx.insert(activities).values({
          leadId: id,
          type: 'lead_updated',
          detail: { fields: Object.keys(changes), source: 'import' },
        });
      }
      return result;
    });
  } catch (error) {
    throw asDuplicateLeadError(error);
  }
}
