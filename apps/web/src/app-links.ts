import { ANDROID_APP_PACKAGE, assetLinks } from '@wayfare/contracts';
import { ANDROID_APP_CERT_SHA256 } from './env';

/**
 * `/.well-known/assetlinks.json`'s body for comma-separated fingerprints, or null when there are
 * none (the file is then a 404, never an empty list). Throws on a fingerprint Android would never
 * match, so a mistyped key stops the server instead of silently leaving links in the browser.
 */
export function assetLinksBody(fingerprints: string): string | null {
  const prints = fingerprints
    .split(',')
    .map((print) => print.trim())
    .filter((print) => print !== '');
  return prints.length === 0 ? null : JSON.stringify(assetLinks(ANDROID_APP_PACKAGE, prints));
}

/** This server's file, built once when the module loads: at start, through `instrumentation.ts`. */
export const ASSET_LINKS_BODY = assetLinksBody(ANDROID_APP_CERT_SHA256);

/** The answer for `body`: the JSON, cached for an hour, or a 404 when no key is configured. */
export function serveAssetLinks(body: string | null): Response {
  if (body === null) return new Response(null, { status: 404 });
  return new Response(body, {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
  });
}
