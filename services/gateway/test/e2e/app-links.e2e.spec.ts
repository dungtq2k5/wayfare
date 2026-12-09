// `/.well-known/assetlinks.json` on the sticker host: what Android fetches before it lets the app open
// `/q/` links. Unprefixed, public, no client header, cached for an hour; a 404 with no certificate.
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { bootGateway } from '../support/app';
import type { E2eApp } from '../support/app';

const DEBUG = Array.from({ length: 32 }, () => 'AB').join(':');
const RELEASE = Array.from({ length: 32 }, () => '01').join(':');
const booted: E2eApp[] = [];
async function boot(prints: string): Promise<E2eApp> {
  const gateway = await bootGateway({ ANDROID_APP_CERT_SHA256: prints });
  booted.push(gateway);
  return gateway;
}

afterAll(() => Promise.all(booted.map((gateway) => gateway.app.close())));

describe('GET /.well-known/assetlinks.json', () => {
  it('names the package and every certificate, as Google’s format asks, with no client header', async () => {
    const gateway = await boot(` ${DEBUG} , ${RELEASE}`);
    const res = await request(gateway.app.getHttpServer()).get('/.well-known/assetlinks.json');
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
    const gateway = await boot('');
    const res = await request(gateway.app.getHttpServer()).get('/.well-known/assetlinks.json');
    expect(res.status).toBe(404);
    expect(res.text).toBe('');
  });

  it('refuses to boot with a fingerprint Android would never match', async () => {
    await expect(bootGateway({ ANDROID_APP_CERT_SHA256: DEBUG.toLowerCase() })).rejects.toThrow(
      'ANDROID_APP_CERT_SHA256',
    );
  });
});
