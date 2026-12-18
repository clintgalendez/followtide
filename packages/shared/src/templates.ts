export const templateVariables = ['firstName', 'lastName', 'fullName', 'company'] as const;
export type TemplateVariable = (typeof templateVariables)[number];
export type TemplateValues = Partial<Record<TemplateVariable, string | null>>;

/** `{{ name }}` or `{{ name | fallback }}`. */
const placeholder = /\{\{([^{}]*)\}\}/g;

const isVariable = (name: string): name is TemplateVariable =>
  (templateVariables as readonly string[]).includes(name);

function parsePlaceholder(inner: string) {
  const separator = inner.indexOf('|');
  const name = (separator === -1 ? inner : inner.slice(0, separator)).trim();
  const fallback = separator === -1 ? '' : inner.slice(separator + 1).trim();
  return { name, fallback };
}

/**
 * Problems that would make a template render incorrectly: unknown variables and unbalanced
 * braces. An empty list means the template is safe to save.
 */
export function templateProblems(template: string): string[] {
  const problems: string[] = [];
  for (const match of template.matchAll(placeholder)) {
    const { name } = parsePlaceholder(match[1] ?? '');
    if (!isVariable(name)) {
      problems.push(`Unknown variable {{${name}}}; use ${templateVariables.join(', ')}`);
    }
  }
  if (/\{\{|\}\}/.test(template.replace(placeholder, ''))) {
    problems.push('A placeholder is not closed; write variables as {{firstName}}');
  }
  return problems;
}

/** Values for a lead, including the derived `fullName`. */
export function templateValuesFor(lead: {
  firstName: string;
  lastName: string | null;
  company: string | null;
}): TemplateValues {
  return {
    firstName: lead.firstName,
    lastName: lead.lastName,
    fullName: [lead.firstName, lead.lastName].filter(Boolean).join(' '),
    company: lead.company,
  };
}

/** Replaces placeholders with values, using the fallback (or nothing) for empty values. */
export function renderTemplate(template: string, values: TemplateValues): string {
  return template.replace(placeholder, (_match, inner: string) => {
    const { name, fallback } = parsePlaceholder(inner);
    const value = isVariable(name) ? (values[name]?.trim() ?? '') : '';
    return value === '' ? fallback : value;
  });
}
