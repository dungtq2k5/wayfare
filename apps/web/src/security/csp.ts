import { contentSecurityPolicy as policy } from '@wayfare/ui/csp';
import type { PolicyOrigins } from '@wayfare/ui/csp';

export type { PolicyOrigins };

/** The web app's Content Security Policy: the shared one, plus the gateway's live stream as media. */
export function contentSecurityPolicy(args: {
  nonce: string;
  development: boolean;
  origins: PolicyOrigins;
}): string {
  return policy({ ...args, reach: { gatewayMedia: true } });
}
