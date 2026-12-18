import { z } from 'zod';
import type { MeetingProvider } from './meetings.ts';

export interface ZoomOptions {
  accountId: string;
  clientId: string;
  clientSecret: string;
  oauthBaseUrl?: string;
  apiBaseUrl?: string;
  timeoutMs?: number;
  /** Clock in milliseconds; injectable so token expiry can be tested. */
  now?: () => number;
}

export class ZoomError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ZoomError';
    this.status = status;
  }
}

const tokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});
const meetingResponse = z.object({
  id: z.union([z.number(), z.string()]),
  join_url: z.url(),
});
const errorResponse = z.object({ message: z.string() }).partial();

/** Refresh this long before Zoom's stated expiry, so a token never expires mid-request. */
const expiryMarginMs = 60_000;

/**
 * Creates Zoom meetings with a Server-to-Server OAuth app (account credentials grant).
 * https://developers.zoom.us/docs/internal-apps/s2s-oauth/
 */
export function createZoomMeetingProvider({
  accountId,
  clientId,
  clientSecret,
  oauthBaseUrl = 'https://zoom.us',
  apiBaseUrl = 'https://api.zoom.us',
  timeoutMs = 15_000,
  now = Date.now,
}: ZoomOptions): MeetingProvider {
  let cached: { token: string; expiresAt: number } | undefined;

  async function request(url: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      throw new ZoomError(`Zoom could not be reached (${(error as Error).message})`);
    }
    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const { message } = errorResponse.catch({}).parse(payload);
      throw new ZoomError(
        `Zoom returned ${response.status}: ${message ?? response.statusText}`,
        response.status,
      );
    }
    return payload;
  }

  async function accessToken(): Promise<string> {
    if (cached && now() < cached.expiresAt) return cached.token;
    const payload = await request(`${oauthBaseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'account_credentials', account_id: accountId }),
    });
    const { access_token, expires_in } = tokenResponse.parse(payload);
    cached = { token: access_token, expiresAt: now() + expires_in * 1000 - expiryMarginMs };
    return access_token;
  }

  return {
    async createMeeting({ topic, startTime, durationMinutes, timeZone }) {
      const token = await accessToken();
      try {
        // Not retried: creating a meeting is not idempotent, and a retry could book two.
        const payload = await request(`${apiBaseUrl}/v2/users/me/meetings`, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            topic,
            type: 2, // scheduled
            start_time: startTime.toISOString().replace(/\.\d{3}Z$/, 'Z'),
            duration: durationMinutes,
            timezone: timeZone,
          }),
        });
        const meeting = meetingResponse.parse(payload);
        return { provider: 'zoom', meetingId: String(meeting.id), joinUrl: meeting.join_url };
      } catch (error) {
        // A revoked token stays "fresh" by the clock; drop it so the next request gets a new one.
        if (error instanceof ZoomError && error.status === 401) cached = undefined;
        throw error;
      }
    },
  };
}
