/** `m:ss` for a whole, non-negative number of seconds: a length, a position, a countdown. */
export const minutesSeconds = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
