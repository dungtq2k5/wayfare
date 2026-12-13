import { describe, expect, it } from 'vitest';
import { assetLinksBody, serveAssetLinks } from './app-links';

const DEBUG = Array.from({ length: 32 }, (_, index) =>
  index.toString(16).padStart(2, '0').toUpperCase(),
).join(':');
const RELEASE = Array.from({ length: 32 }, () => 'AB').join(':');

describe('/.well-known/assetlinks.json on the web’s host', () => {
  it('is no file at all with no key configured, never an empty list', async () => {
    expect(assetLinksBody('')).toBeNull();
    expect(assetLinksBody(' , ')).toBeNull();
    const answer = serveAssetLinks(null);
    expect(answer.status).toBe(404);
    expect(await answer.text()).toBe('');
  });

  it('names the app and every key, in Google’s statement format, cached for an hour', async () => {
    const body = assetLinksBody(` ${DEBUG}, ${RELEASE} `);
    expect(body).toBe(
      JSON.stringify([
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: 'app.wayfare',
            sha256_cert_fingerprints: [DEBUG, RELEASE],
          },
        },
      ]),
    );
    const answer = serveAssetLinks(body);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('Content-Type')).toBe('application/json');
    expect(answer.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(await answer.text()).toBe(body);
  });

  it('refuses a fingerprint Android would never match, so the server does not start', () => {
    expect(() => assetLinksBody(DEBUG.toLowerCase())).toThrow(RangeError);
    expect(() => assetLinksBody(`${DEBUG},AB:CD`)).toThrow(/AB:CD/);
  });
});
