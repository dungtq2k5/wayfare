import { configureApiClient } from '@wayfare/api-client';
import type * as Client from '@wayfare/api-client';
import type { ApiError } from '@wayfare/api-client';
import { describe, expect, it, vi } from 'vitest';

// The generated operations' shape (`packages/api-client/src/generated`): each goes through apiFetch.
vi.mock('@wayfare/api-client', async (original) => {
  const client = await original<typeof Client>();
  const get = (path: string) => client.apiFetch<Blob>(path, { method: 'GET' });
  return {
    ...client,
    adminPlacesQr: (id: string) => get(`/admin/places/${id}/qr`),
    adminToursQr: (id: string) => get(`/admin/tours/${id}/qr`),
    ownerPlacesQr: (id: string) => get(`/owner/places/${id}/qr`),
  };
});

const { stickerSvg } = await import('./qr');

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';
const expired = () =>
  Response.json({ error: { code: 'UNAUTHENTICATED', message: 'expired' } }, { status: 401 });
const sticker = () => new Response(SVG, { headers: { 'content-type': 'image/svg+xml' } });

describe('the QR sticker (L9)', () => {
  it('reads each route’s SVG through the API client, refreshing an expired session', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    let token = 'old';
    configureApiClient({
      baseUrl: 'http://api.test/api/v1',
      client: 'console',
      fetch,
      session: {
        accessToken: () => Promise.resolve(token),
        recover: (error: ApiError) => {
          token = 'new';
          return Promise.resolve(error.code === 'UNAUTHENTICATED');
        },
      },
    });
    fetch.mockResolvedValueOnce(expired()).mockResolvedValueOnce(sticker());
    expect(await stickerSvg('place', 'p1')).toBe(SVG);
    const [first, retried] = fetch.mock.calls;
    expect(first?.[0]).toBe('http://api.test/api/v1/admin/places/p1/qr');
    expect(new Headers(retried?.[1]?.headers).get('authorization')).toBe('Bearer new');
    expect(new Headers(retried?.[1]?.headers).get('x-wayfare-client')).toBe('console');

    fetch.mockResolvedValueOnce(sticker()).mockResolvedValueOnce(sticker());
    await stickerSvg('tour', 't1');
    await stickerSvg('owner', 'p2');
    expect(fetch.mock.calls.slice(2).map(([url]) => url)).toEqual([
      'http://api.test/api/v1/admin/tours/t1/qr',
      'http://api.test/api/v1/owner/places/p2/qr',
    ]);
  });
});
