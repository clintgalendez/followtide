import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.ts';

const valid = { DATABASE_URL: 'postgres://user:pass@localhost:5432/app' };

describe('loadConfig', () => {
  it('applies defaults for optional settings', () => {
    expect(loadConfig(valid)).toEqual({
      LOG_LEVEL: 'info',
      HOST: '127.0.0.1',
      PORT: 3000,
      DATABASE_URL: valid.DATABASE_URL,
      DEFAULT_TIMEZONE: 'Asia/Manila',
      DEFAULT_PHONE_COUNTRY: 'PH',
    });
  });

  it('coerces numeric settings from strings', () => {
    expect(loadConfig({ ...valid, PORT: '8080' }).PORT).toBe(8080);
  });

  it('reports every problem at once', () => {
    let error: unknown;
    try {
      loadConfig({ DATABASE_URL: 'mysql://localhost/app', PORT: 'eighty', LOG_LEVEL: 'loud' });
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(ConfigError);
    const problems = (error as ConfigError).problems;
    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).toMatch(/DATABASE_URL: must be a postgres:\/\/ URL/);
    expect(problems.join('\n')).toMatch(/PORT:/);
    expect(problems.join('\n')).toMatch(/LOG_LEVEL:/);
  });

  it('validates regional defaults', () => {
    expect(loadConfig({ ...valid, DEFAULT_PHONE_COUNTRY: 'au' }).DEFAULT_PHONE_COUNTRY).toBe('AU');
    expect(() => loadConfig({ ...valid, DEFAULT_PHONE_COUNTRY: 'XX' })).toThrow(/two-letter/);
    expect(() => loadConfig({ ...valid, DEFAULT_TIMEZONE: 'Manila' })).toThrow(/IANA/);
  });

  it('rejects a missing database URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
