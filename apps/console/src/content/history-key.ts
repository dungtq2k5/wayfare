import type { AuditResourceType } from '@wayfare/contracts';

/**
 * A record's audit reads, one key family per record: `['history', type, id]`, then what one read
 * picks out (`'locked'`, `'latest'`…). Invalidating the first three refreshes them all.
 */
export const historyKey = (
  type: AuditResourceType,
  id: string | undefined,
  ...read: readonly (string | number)[]
) => ['history', type, id, ...read] as const;
