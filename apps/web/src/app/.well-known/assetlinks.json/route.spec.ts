import { afterEach, describe, expect, it, vi } from 'vitest';

const DEBUG = Array.from({ length: 32 }, (_, index) =>
  index.toString(16).padStart(2, '0').toUpperCase(),
).join(':');

/** The route and its app-links module read fresh, as a server start would load them. */
async function loadRoute(cert: string) {
  vi.stubEnv('ANDROID_APP_CERT_SHA256', cert);
  vi.resetModules();
  const links = await import('../../../app-links');
  const route = await import('./route');
  return { GET: route.GET, ...links };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Loading two fresh modules can take longer than the default five seconds on a busy machine. */
const LOAD_TIMEOUT_MS = 20_000;

describe('GET /.well-known/assetlinks.json', () => {
  it(
    'serves the same JSON as serveAssetLinks with a signing certificate configured',
    { timeout: LOAD_TIMEOUT_MS },
    async () => {
      const { GET, ASSET_LINKS_BODY, serveAssetLinks } = await loadRoute(DEBUG);
      expect(ASSET_LINKS_BODY).not.toBeNull();
      const expected = serveAssetLinks(ASSET_LINKS_BODY);
      const actual = GET();
      expect(actual.status).toBe(expected.status);
      expect(actual.headers.get('Content-Type')).toBe(expected.headers.get('Content-Type'));
      expect(await actual.text()).toBe(await expected.text());
      expect(actual.status).toBe(200);
      expect(actual.headers.get('Content-Type')).toBe('application/json');
    },
  );

  it(
    'answers the same 404 as serveAssetLinks with no certificate configured',
    { timeout: LOAD_TIMEOUT_MS },
    async () => {
      const { GET, ASSET_LINKS_BODY, serveAssetLinks } = await loadRoute('');
      expect(ASSET_LINKS_BODY).toBeNull();
      const expected = serveAssetLinks(ASSET_LINKS_BODY);
      const actual = GET();
      expect(actual.status).toBe(expected.status);
      expect(actual.headers.get('Content-Type')).toBe(expected.headers.get('Content-Type'));
      expect(await actual.text()).toBe(await expected.text());
      expect(actual.status).toBe(404);
    },
  );
});
