// `/.well-known/assetlinks.json` on the sticker host: what Android fetches before it lets the app open
// `/q/` links. Unprefixed, public, no client header, cached for an hour; a 404 with no certificate.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootGateway } from '../support/app';
import type { E2eApp } from '../support/app';

const DEBUG = Array.from({ length: 32 }, () => 'AB').join(':');
const RELEASE = Array.from({ length: 32 }, () => '01').join(':');
let configured: E2eApp;
let unconfigured: E2eApp;

// Booted before the tests, as every e2e spec does: a cold boot can outlast a test's own limit.
beforeAll(async () => {
  configured = await bootGateway({ ANDROID_APP_CERT_SHA256: ` ${DEBUG} , ${RELEASE}` });
  unconfigured = await bootGateway({ ANDROID_APP_CERT_SHA256: '' });
});

afterAll(() => Promise.all([configured, unconfigured].map((gateway) => gateway?.app.close())));

describe('GET /.well-known/assetlinks.json', () => {
  it('names the package and every certificate, as Google’s format asks, with no client header', async () => {
    const res = await request(configured.app.getHttpServer()).get('/.well-known/assetlinks.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['cache-control']).toBe('public, max-age=3600');
    expect(res.text).toBe(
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
  });

  it('is a 404 when no certificate is configured, never an empty list', async () => {
    const res = await request(unconfigured.app.getHttpServer()).get('/.well-known/assetlinks.json');
    expect(res.status).toBe(404);
    expect(res.text).toBe('');
  });

  it('refuses to boot with a fingerprint Android would never match', async () => {
    await expect(bootGateway({ ANDROID_APP_CERT_SHA256: DEBUG.toLowerCase() })).rejects.toThrow(
      'ANDROID_APP_CERT_SHA256',
    );
  });
});
