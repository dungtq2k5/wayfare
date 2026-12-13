import type { PageMeta } from '@wayfare/contracts';
import type { commonGrpc } from '@wayfare/contracts/grpc';

export type { PageMeta } from '@wayfare/contracts';

/**
 * The meta of a page-list response. ts-proto types every message field as optional, so a missing
 * meta would read as "0 results"; it is a contract violation instead, and throws.
 */
export function toPageMetaOrThrow(meta: commonGrpc.PageNumberMeta | undefined): PageMeta {
  if (meta === undefined) throw new Error('A page-list response arrived without its meta');
  return { page: meta.page, pageSize: meta.pageSize, total: meta.total };
}
