import { z } from 'zod';
import { notFound } from './errors.ts';

const idParams = z.object({ id: z.uuid() });

/** Reads `:id` from route params. A malformed id cannot exist, so it is reported as not found. */
export function parseId(params: unknown, resource: string): string {
  const result = idParams.safeParse(params);
  if (!result.success) throw notFound(resource);
  return result.data.id;
}
