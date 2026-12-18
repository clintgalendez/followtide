import { beforeEach, describe, expect, it } from 'vitest';
import { startHttpStub } from '../../test/http-stub.ts';
import { createZoomMeetingProvider, ZoomError } from './zoom-meetings.ts';

const stub = await startHttpStub();
let clock = 0;
const zoom = () =>
  createZoomMeetingProvider({
    accountId: 'acct-123',
    clientId: 'client-id',
    clientSecret: 'client-secret',
    oauthBaseUrl: stub.url,
    apiBaseUrl: stub.url,
    now: () => clock,
  });

const meeting = {
  topic: 'Intro call',
  startTime: new Date('2026-12-21T02:00:00.000Z'),
  durationMinutes: 30,
  timeZone: 'Asia/Manila',
};
const token = (accessToken: string) => ({
  status: 200,
  json: { access_token: accessToken, token_type: 'bearer', expires_in: 3600 },
});
const created = (id: number) => ({
  status: 201,
  json: {
    id,
    join_url: `https://zoom.example.com/j/${id}`,
    start_url: 'https://zoom.example.com/s/1',
  },
});
const tokenRequests = () => stub.requests.filter((r) => r.url.startsWith('/oauth/token'));

beforeEach(() => {
  stub.requests.length = 0;
  clock = 0;
});

describe('Zoom meeting provider', () => {
  it('gets a token with the account credentials grant, then creates a scheduled meeting', async () => {
    stub.reply(token('token-1'), created(81234567890));
    const result = await zoom().createMeeting(meeting);

    expect(result).toEqual({
      provider: 'zoom',
      meetingId: '81234567890',
      joinUrl: 'https://zoom.example.com/j/81234567890',
    });
    const [tokenRequest, meetingRequest] = stub.requests;
    expect(tokenRequest).toMatchObject({ method: 'POST', url: '/oauth/token' });
    expect(tokenRequest?.headers.authorization).toBe(
      `Basic ${Buffer.from('client-id:client-secret').toString('base64')}`,
    );
    expect(Object.fromEntries(new URLSearchParams(tokenRequest?.body))).toEqual({
      grant_type: 'account_credentials',
      account_id: 'acct-123',
    });
    expect(meetingRequest).toMatchObject({ method: 'POST', url: '/v2/users/me/meetings' });
    expect(meetingRequest?.headers.authorization).toBe('Bearer token-1');
    expect(JSON.parse(meetingRequest?.body ?? '')).toEqual({
      topic: 'Intro call',
      type: 2,
      start_time: '2026-12-21T02:00:00Z',
      duration: 30,
      timezone: 'Asia/Manila',
    });
  });

  it('reuses the token until shortly before it expires, then gets a new one', async () => {
    const provider = zoom();
    stub.reply(token('token-1'), created(1), created(2));
    await provider.createMeeting(meeting);
    clock = 3_500_000; // 58m20s: still inside the hour, minus the one-minute margin
    await provider.createMeeting(meeting);
    expect(tokenRequests()).toHaveLength(1);

    clock = 3_550_000; // inside the last minute before expiry
    stub.reply(token('token-2'), created(3));
    await provider.createMeeting(meeting);
    expect(tokenRequests()).toHaveLength(2);
    expect(stub.requests.at(-1)?.headers.authorization).toBe('Bearer token-2');
  });

  it('drops a rejected token so the next request fetches a new one', async () => {
    const provider = zoom();
    stub.reply(token('revoked'), {
      status: 401,
      json: { code: 124, message: 'Invalid access token.' },
    });
    await expect(provider.createMeeting(meeting)).rejects.toThrow(
      'Zoom returned 401: Invalid access token.',
    );

    stub.reply(token('token-2'), created(4));
    await provider.createMeeting(meeting);
    expect(tokenRequests()).toHaveLength(2);
  });

  it("surfaces Zoom's error message", async () => {
    stub.reply(token('token-1'), {
      status: 400,
      json: { code: 300, message: 'Invalid meeting start time.' },
    });
    const error = await zoom()
      .createMeeting(meeting)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ZoomError);
    expect(error).toMatchObject({
      status: 400,
      message: 'Zoom returned 400: Invalid meeting start time.',
    });
  });

  it('reports bad credentials from the token endpoint', async () => {
    stub.reply({
      status: 400,
      json: { reason: 'Invalid client_id or client_secret', error: 'invalid_client' },
    });
    await expect(zoom().createMeeting(meeting)).rejects.toThrow(/^Zoom returned 400/);
  });
});
