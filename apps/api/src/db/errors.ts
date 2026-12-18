/** Name of the unique constraint a Postgres error violated, if any. Drizzle wraps driver errors. */
export function violatedUniqueConstraint(error: unknown): string | undefined {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if ('code' in current && current.code === '23505' && 'constraint' in current) {
      return typeof current.constraint === 'string' ? current.constraint : undefined;
    }
  }
  return undefined;
}
