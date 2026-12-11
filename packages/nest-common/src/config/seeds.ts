/** Stops a seed that would write fixtures into a production database (ADR 0002). */
export function assertNotProduction(env: Readonly<Record<string, string | undefined>>): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('seed:dev refuses to run with NODE_ENV=production (ADR 0002)');
  }
}

/** How long a seed waits for another service to catch up, and how often it looks. */
export interface SeedWait {
  readonly timeoutMs: number;
  readonly intervalMs: number;
}

/** A minute, looking twice a second. */
export const DEFAULT_SEED_WAIT: SeedWait = { timeoutMs: 60_000, intervalMs: 500 };
