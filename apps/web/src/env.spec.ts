import { afterEach, describe, expect, it, vi } from 'vitest';

type EnvKey =
  | 'NODE_ENV'
  | 'NEXT_PUBLIC_API_ORIGIN'
  | 'NEXT_PUBLIC_PLAY_STORE_URL'
  | 'NEXT_PUBLIC_APP_VERSION'
  | 'NEXT_DIST_DIR'
  | 'MEDIA_ORIGINS'
  | 'NEXT_PUBLIC_DEV_TOOLS';

const ENV_KEYS: readonly EnvKey[] = [
  'NODE_ENV',
  'NEXT_PUBLIC_API_ORIGIN',
  'NEXT_PUBLIC_PLAY_STORE_URL',
  'NEXT_PUBLIC_APP_VERSION',
  'NEXT_DIST_DIR',
  'MEDIA_ORIGINS',
  'NEXT_PUBLIC_DEV_TOOLS',
];

/** The env module read fresh, as a server start would see it with only `env` set. */
async function loadEnv(env: Partial<Record<EnvKey, string>> = {}) {
  for (const key of ENV_KEYS) vi.stubEnv(key, env[key]);
  vi.resetModules();
  return import('./env');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('the web environment', () => {
  it('falls back to the local gateway, the Play Store page, the package version and `.next` with no variables set', async () => {
    const env = await loadEnv();
    expect(env.API_ORIGIN).toBe('http://localhost:13000');
    expect(env.API_BASE_URL).toBe('http://localhost:13000/api/v1');
    expect(env.PLAY_STORE_URL).toBe('https://play.google.com/store/apps/details?id=app.wayfare');
    expect(env.APP_VERSION).toBe('0.1.0');
    expect(env.DIST_DIR).toBe('.next');
    expect(env.MEDIA_ORIGINS).toEqual(['http://localhost:4443']);
  });

  it('builds the API base on the configured origin and reads the other public values', async () => {
    const env = await loadEnv({
      NEXT_PUBLIC_API_ORIGIN: 'https://api.example.test',
      NEXT_PUBLIC_PLAY_STORE_URL: 'https://play.example.test/wayfare',
      NEXT_PUBLIC_APP_VERSION: '2.3.4',
      NEXT_DIST_DIR: '.next-screens',
    });
    expect(env.API_ORIGIN).toBe('https://api.example.test');
    expect(env.API_BASE_URL).toBe('https://api.example.test/api/v1');
    expect(env.PLAY_STORE_URL).toBe('https://play.example.test/wayfare');
    expect(env.APP_VERSION).toBe('2.3.4');
    expect(env.DIST_DIR).toBe('.next-screens');
  });

  it('splits MEDIA_ORIGINS on commas and whitespace and drops empty entries', async () => {
    const env = await loadEnv({
      MEDIA_ORIGINS: ' https://a.test , https://b.test\nhttps://c.test ,, ',
    });
    expect(env.MEDIA_ORIGINS).toEqual(['https://a.test', 'https://b.test', 'https://c.test']);
  });

  it('is in development outside a production build, with no server cache', async () => {
    const env = await loadEnv({ NODE_ENV: 'development' });
    expect(env.DEVELOPMENT).toBe(true);
    expect(env.SERVER_CACHE_SECONDS).toBe(0);
  });

  it('is not in development in a production build, and caches server reads for 300 seconds', async () => {
    const env = await loadEnv({ NODE_ENV: 'production' });
    expect(env.DEVELOPMENT).toBe(false);
    expect(env.SERVER_CACHE_SECONDS).toBe(300);
  });

  it('is in development in a production build with the screens’ dev tools on, with no server cache', async () => {
    const env = await loadEnv({ NODE_ENV: 'production', NEXT_PUBLIC_DEV_TOOLS: '1' });
    expect(env.DEVELOPMENT).toBe(true);
    expect(env.SERVER_CACHE_SECONDS).toBe(0);
  });
});
