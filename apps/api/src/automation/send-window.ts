import type { SendWindow } from '@followtide/shared';

function atMinute(day: Temporal.ZonedDateTime, minute: number): Temporal.ZonedDateTime {
  if (minute === 1440) return day.startOfDay().add({ days: 1 });
  // withPlainTime resolves DST gaps forward (02:30 on a spring-forward day becomes 03:30).
  return day.withPlainTime({ hour: Math.floor(minute / 60), minute: minute % 60 });
}

/**
 * The first instant at or after `earliest` that falls inside the send window, evaluated in the
 * recipient's time zone. Windows are half-open: a message due exactly at the end time waits for
 * the next allowed day.
 */
export function nextSendTime(earliest: Date, timeZone: string, window: SendWindow): Date {
  let candidate = Temporal.Instant.fromEpochMilliseconds(earliest.getTime()).toZonedDateTimeISO(
    timeZone,
  );
  // Eight iterations cover a full week plus the partial first day.
  for (let day = 0; day < 8; day += 1) {
    if (window.days.includes(candidate.dayOfWeek)) {
      const start = atMinute(candidate, window.startMinute);
      const end = atMinute(candidate, window.endMinute);
      if (Temporal.ZonedDateTime.compare(candidate, start) < 0) {
        return new Date(start.epochMilliseconds);
      }
      if (Temporal.ZonedDateTime.compare(candidate, end) < 0) {
        return new Date(candidate.epochMilliseconds);
      }
    }
    candidate = candidate.startOfDay().add({ days: 1 });
  }
  throw new Error('Send window has no allowed days');
}
