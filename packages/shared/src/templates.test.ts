import { describe, expect, it } from 'vitest';
import { renderTemplate, templateProblems, templateValuesFor } from './templates.ts';

const ana = templateValuesFor({ firstName: 'Ana', lastName: 'Reyes', company: null });

describe('renderTemplate', () => {
  it('replaces variables, tolerating spaces inside the braces', () => {
    expect(renderTemplate('Hi {{firstName}} ({{ fullName }})', ana)).toBe('Hi Ana (Ana Reyes)');
  });

  it('uses the fallback when a value is missing or blank', () => {
    expect(renderTemplate('How is {{company|your team}}?', ana)).toBe('How is your team?');
    expect(renderTemplate('{{company | the team }}', { company: '  ' })).toBe('the team');
    expect(renderTemplate('At {{company|your team}}', { company: 'Harbor Labs' })).toBe(
      'At Harbor Labs',
    );
  });

  it('renders a missing value without a fallback as nothing', () => {
    expect(renderTemplate('Hi {{firstName}} {{lastName}}!', { firstName: 'Ben' })).toBe('Hi Ben !');
  });

  it('builds fullName without a trailing space when there is no last name', () => {
    const values = templateValuesFor({
      firstName: 'Ben',
      lastName: null,
      company: 'Okafor & Sons',
    });
    expect(renderTemplate('{{fullName}} at {{company}}', values)).toBe('Ben at Okafor & Sons');
  });
});

describe('templateProblems', () => {
  it('accepts valid templates', () => {
    expect(templateProblems('Hi {{firstName}}, about {{ company | your team }}')).toEqual([]);
    expect(templateProblems('No variables at all.')).toEqual([]);
  });

  it('reports unknown variables', () => {
    expect(templateProblems('Hi {{first_name}} and {{email}}')).toEqual([
      'Unknown variable {{first_name}}; use firstName, lastName, fullName, company',
      'Unknown variable {{email}}; use firstName, lastName, fullName, company',
    ]);
  });

  it('reports unbalanced braces', () => {
    expect(templateProblems('Hi {{firstName')).toEqual([
      'A placeholder is not closed; write variables as {{firstName}}',
    ]);
    expect(templateProblems('Hi firstName}}')).toHaveLength(1);
  });
});
