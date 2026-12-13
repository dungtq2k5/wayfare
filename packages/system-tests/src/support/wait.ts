/** A step of a path that didn't happen: names the path and what never arrived. */
export class NeverArrived extends Error {
  constructor(what: string, last: unknown) {
    super(`${what} never arrived${last === undefined ? '' : `; last seen: ${describe(last)}`}`);
    this.name = 'NeverArrived';
  }
}

function describe(value: unknown): string {
  if (value instanceof Error) return value.message;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

/**
 * Polls `probe` until it returns a value other than `undefined`, or `deadlineMs` passes. No
 * retries of a whole test: a wait is this, a poll with a deadline and a message.
 */
export async function waitFor<T>(
  what: string,
  probe: () => Promise<T | undefined>,
  { deadlineMs = 20_000, everyMs = 250 }: { deadlineMs?: number; everyMs?: number } = {},
): Promise<T> {
  const until = Date.now() + deadlineMs;
  let last: unknown;
  for (;;) {
    try {
      const value = await probe();
      if (value !== undefined) return value;
    } catch (error) {
      last = error;
    }
    if (Date.now() >= until) throw new NeverArrived(`${what} (within ${deadlineMs} ms)`, last);
    await new Promise((resolve) => setTimeout(resolve, everyMs));
  }
}
