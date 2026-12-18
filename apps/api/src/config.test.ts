import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config.ts';

const valid = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/app',
  UNSUBSCRIBE_SECRET: 'x'.repeat(32),
};

describe('loadConfig', () => {
  it('applies defaults for optional settings', () => {
    expect(loadConfig(valid)).toEqual({
      LOG_LEVEL: 'info',
      HOST: '127.0.0.1',
      PORT: 3000,
      DATABASE_URL: valid.DATABASE_URL,
      PUBLIC_BASE_URL: 'http://localhost:3000',
      DEFAULT_TIMEZONE: 'Asia/Manila',
      DEFAULT_PHONE_COUNTRY: 'PH',
      UNSUBSCRIBE_SECRET: valid.UNSUBSCRIBE_SECRET,
      SMTP_URL: 'smtp://localhost:1025',
      EMAIL_FROM: 'Followtide <outreach@example.com>',
      SMS_PROVIDER: 'log',
      MEETING_PROVIDER: 'fake',
      EMAIL_RATE_PER_MINUTE: 60,
      SMS_RATE_PER_MINUTE: 30,
      MAX_SEND_ATTEMPTS: 4,
      WORKER_POLL_INTERVAL_MS: 5000,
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
    expect(problems).toHaveLength(4);
    expect(problems.join('\n')).toMatch(/UNSUBSCRIBE_SECRET:/);
    expect(problems.join('\n')).toMatch(/DATABASE_URL: must be a postgres:\/\/ URL/);
    expect(problems.join('\n')).toMatch(/PORT:/);
    expect(problems.join('\n')).toMatch(/LOG_LEVEL:/);
  });

  it('validates regional defaults', () => {
    expect(loadConfig({ ...valid, DEFAULT_PHONE_COUNTRY: 'au' }).DEFAULT_PHONE_COUNTRY).toBe('AU');
    expect(() => loadConfig({ ...valid, DEFAULT_PHONE_COUNTRY: 'XX' })).toThrow(/two-letter/);
    expect(() => loadConfig({ ...valid, DEFAULT_TIMEZONE: 'Manila' })).toThrow(/IANA/);
  });

  it('requires Twilio credentials only when Twilio is the SMS provider', () => {
    expect(() => loadConfig({ ...valid, SMS_PROVIDER: 'twilio' })).toThrow(
      /TWILIO_ACCOUNT_SID: is required[\s\S]*TWILIO_AUTH_TOKEN: is required[\s\S]*TWILIO_FROM: is required/,
    );
    const twilio = loadConfig({
      ...valid,
      SMS_PROVIDER: 'twilio',
      TWILIO_ACCOUNT_SID: `AC${'a'.repeat(32)}`,
      TWILIO_AUTH_TOKEN: 'token',
      TWILIO_FROM: '+12025550100',
    });
    expect(twilio.SMS_PROVIDER).toBe('twilio');
  });

  it('requires Zoom credentials only when Zoom is the meeting provider', () => {
    expect(() => loadConfig({ ...valid, MEETING_PROVIDER: 'zoom', ZOOM_CLIENT_ID: 'id' })).toThrow(
      /ZOOM_ACCOUNT_ID: is required when MEETING_PROVIDER=zoom[\s\S]*ZOOM_CLIENT_SECRET: is required/,
    );
  });

  it('treats empty optional settings as unset, as written in .env.example', () => {
    const config = loadConfig({
      ...valid,
      TWILIO_ACCOUNT_SID: '',
      TWILIO_AUTH_TOKEN: '',
      TWILIO_FROM: '',
    });
    expect(config.TWILIO_ACCOUNT_SID).toBeUndefined();
  });

  it('drops a trailing slash from the public base URL', () => {
    expect(
      loadConfig({ ...valid, PUBLIC_BASE_URL: 'https://outreach.example.com/' }).PUBLIC_BASE_URL,
    ).toBe('https://outreach.example.com');
  });

  it('rejects a missing database URL or a short unsubscribe secret', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ ...valid, UNSUBSCRIBE_SECRET: 'short' })).toThrow(
      /UNSUBSCRIBE_SECRET: must be at least 32 characters/,
    );
  });
});
