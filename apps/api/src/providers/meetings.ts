import { randomInt } from 'node:crypto';

export interface MeetingRequest {
  topic: string;
  startTime: Date;
  durationMinutes: number;
  /** IANA time zone the meeting is shown in, usually the lead's. */
  timeZone: string;
}

export interface CreatedMeeting {
  provider: 'zoom' | 'fake';
  meetingId: string;
  joinUrl: string;
}

export interface MeetingProvider {
  createMeeting(request: MeetingRequest): Promise<CreatedMeeting>;
}

/** Stands in for Zoom in local development and tests: no network, plausible ids and links. */
export function createFakeMeetingProvider(): MeetingProvider {
  return {
    createMeeting() {
      const meetingId = String(randomInt(10_000_000_000, 99_999_999_999));
      return Promise.resolve({
        provider: 'fake',
        meetingId,
        joinUrl: `https://meetings.example.com/j/${meetingId}`,
      });
    },
  };
}
