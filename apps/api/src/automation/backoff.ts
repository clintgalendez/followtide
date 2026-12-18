const baseMs = 30_000;
const maxMs = 60 * 60_000;

/**
 * Delay before retry number `attempt` (1-based): exponential from 30 seconds, capped at an hour,
 * with jitter in the upper half so retries from one outage do not arrive together.
 */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(baseMs * 2 ** (attempt - 1), maxMs);
  return Math.round(ceiling / 2 + (random() * ceiling) / 2);
}
