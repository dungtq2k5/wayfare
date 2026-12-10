import { contentSecurityPolicy as policy } from '@wayfare/ui/csp';
import type { PolicyOrigins } from '@wayfare/ui/csp';

export type { PolicyOrigins };

/**
 * The console's Content Security Policy: the shared one, plus the gateway's socket (live updates)
 * and media from a `blob:` (a pronunciation's preview).
 */
export function contentSecurityPolicy(args: {
  nonce: string;
  development: boolean;
  origins: PolicyOrigins;
}): string {
  return policy({ ...args, reach: { socket: true, blobMedia: true } });
}
