import { ASSET_LINKS_BODY, serveAssetLinks } from '../../../app-links';

/**
 * Android reads this before it lets the app open `/p/`, `/t/` and the account-email links
 * (`autoVerify`). Public, outside the pages' policy, and read at run time: a deployment's key
 * applies without a rebuild.
 */
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return serveAssetLinks(ASSET_LINKS_BODY);
}
