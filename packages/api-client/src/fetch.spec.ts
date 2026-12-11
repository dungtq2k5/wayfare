import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  apiFetch,
  configureApiClient,
  detailsOf,
  hasErrorCode,
  NETWORK_ERROR_CODE,
} from './fetch';
import type { ApiSession } from './fetch';

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const errorBody = (code: string, details?: unknown) => ({
  error: { code, message: code, details, requestId: 'req-1' },
});

function setup(responses: (() => Response | Promise<Response>)[], session?: ApiSession) {
  const fetchMock = vi.fn<typeof fetch>(() => {
    const next = responses.shift();
    if (next === undefined) throw new Error('unexpected request');
    return Promise.resolve(next());
  });
  configureApiClient({
    baseUrl: 'http://api.test/api/v1',
    client: 'mobile',
    appVersion: '1.2.3',
    session,
    fetch: fetchMock,
  });
  return fetchMock;
}

const headersOf = (fetchMock: ReturnType<typeof setup>, call: number): Headers =>
  new Headers(fetchMock.mock.calls[call]![1]!.headers);

describe('apiFetch', () => {
  beforeEach(() => {
    configureApiClient({ baseUrl: '', client: 'web' });
  });

  it('sends the client headers and returns the envelope as is', async () => {
    const fetchMock = setup([() => json(200, { data: [1], meta: { total: 1 } })]);
    await expect(apiFetch('/areas', { method: 'GET' })).resolves.toEqual({
      data: [1],
      meta: { total: 1 },
    });
    expect(fetchMock.mock.calls[0]![0]).toBe('http://api.test/api/v1/areas');
    const headers = headersOf(fetchMock, 0);
    expect(headers.get('x-wayfare-client')).toBe('mobile');
    expect(headers.get('x-wayfare-app-version')).toBe('1.2.3');
    expect(headers.has('authorization')).toBe(false);
  });

  it('sends the configured credentials with every request', async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(json(200, { data: null })));
    configureApiClient({
      baseUrl: 'http://api.test',
      client: 'console',
      credentials: 'include',
      fetch: fetchMock,
    });
    await apiFetch('/x');
    await apiFetch('/y', { method: 'POST', body: '{}' });
    expect(fetchMock.mock.calls.map((call) => call[1]!.credentials)).toEqual([
      'include',
      'include',
    ]);
  });

  it('leaves the app version off a web client', async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(json(200, { data: null })));
    configureApiClient({
      baseUrl: 'http://api.test',
      client: 'web',
      appVersion: '9',
      fetch: fetchMock,
    });
    await apiFetch('/x');
    expect(new Headers(fetchMock.mock.calls[0]![1]!.headers).has('x-wayfare-app-version')).toBe(
      false,
    );
  });

  it("returns a body that isn't JSON as a Blob (a preview's audio)", async () => {
    setup([
      () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } }),
    ]);
    const blob = await apiFetch<Blob>('/admin/narration/pronunciations/preview', {
      method: 'POST',
    });
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBe(3);
  });

  it('adds the bearer and a JSON content type to a body', async () => {
    const session: ApiSession = { accessToken: () => Promise.resolve('tok'), recover: vi.fn() };
    const fetchMock = setup([() => json(201, { data: {} })], session);
    await apiFetch('/devices', { method: 'POST', body: '{}' });
    const headers = headersOf(fetchMock, 0);
    expect(headers.get('authorization')).toBe('Bearer tok');
    expect(headers.get('content-type')).toBe('application/json');
  });

  it('throws an ApiError carrying the envelope code, details and request id', async () => {
    setup([() => json(426, errorBody('APP_VERSION_UNSUPPORTED', { minimumVersion: '2.0.0' }))]);
    const error = await apiFetch('/x').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 426,
      code: 'APP_VERSION_UNSUPPORTED',
      details: { minimumVersion: '2.0.0' },
      requestId: 'req-1',
    });
  });

  it('answers INTERNAL for a body that is not the envelope', async () => {
    setup([() => new Response('<html>', { status: 502 })]);
    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 502, code: 'INTERNAL' });
  });

  it('answers a transport failure with status 0', async () => {
    configureApiClient({
      baseUrl: '',
      client: 'mobile',
      fetch: () => Promise.reject(new TypeError('Network request failed')),
    });
    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 0, code: NETWORK_ERROR_CODE });
  });

  it('names no cause it can’t read in a transport failure, and lets a caller’s abort through as is', async () => {
    configureApiClient({
      baseUrl: '',
      client: 'web',
      fetch: vi.fn<typeof fetch>().mockRejectedValue('offline'),
    });
    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 0, message: 'No answer' });
    const abort = new AbortController();
    abort.abort();
    const aborted = new DOMException('aborted', 'AbortError');
    configureApiClient({ baseUrl: '', client: 'web', fetch: () => Promise.reject(aborted) });
    await expect(apiFetch('/x', { signal: abort.signal })).rejects.toBe(aborted);
  });

  it('reads an answer with no content type as JSON', async () => {
    const bare = {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: () => Promise.resolve({ data: 1 }),
    } as unknown as Response;
    setup([() => bare]);
    await expect(apiFetch('/x')).resolves.toEqual({ data: 1 });
  });

  it('refuses a call made before the client is configured', async () => {
    vi.resetModules();
    const fresh = await import('./fetch.js');
    await expect(fresh.apiFetch('/x')).rejects.toThrow('configureApiClient() has not been called');
  });

  it('returns undefined for a 204', async () => {
    setup([() => new Response(null, { status: 204 })]);
    await expect(apiFetch('/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('sends an anonymous call without the bearer, and does not recover its 401', async () => {
    const session: ApiSession = {
      accessToken: vi.fn(() => Promise.resolve('tok')),
      recover: vi.fn(() => Promise.resolve(true)),
    };
    const fetchMock = setup([() => json(401, errorBody('DEVICE_REVOKED'))], session);
    await expect(apiFetch('/devices/token', { anonymous: true })).rejects.toMatchObject({
      code: 'DEVICE_REVOKED',
    });
    expect(headersOf(fetchMock, 0).has('authorization')).toBe(false);
    expect(session.accessToken).not.toHaveBeenCalled();
    expect(session.recover).not.toHaveBeenCalled();
  });

  it('returns undefined for a 304, which answers an If-None-Match', async () => {
    const fetchMock = setup([() => new Response(null, { status: 304 })]);
    await expect(
      apiFetch('/sync/places', { headers: { 'if-none-match': '"a:en:7"' } }),
    ).resolves.toBeUndefined();
    expect(headersOf(fetchMock, 0).get('if-none-match')).toBe('"a:en:7"');
  });

  describe('a 401', () => {
    it('is recovered and retried once with the new token', async () => {
      let token = 'old';
      const recover = vi.fn((_error: ApiError, _used: string | null) => {
        token = 'new';
        return Promise.resolve(true);
      });
      const fetchMock = setup(
        [() => json(401, errorBody('UNAUTHENTICATED')), () => json(200, { data: 'ok' })],
        { accessToken: () => Promise.resolve(token), recover },
      );
      await expect(apiFetch('/x')).resolves.toEqual({ data: 'ok' });
      expect(recover).toHaveBeenCalledTimes(1);
      expect(recover.mock.calls[0]![1]).toBe('old');
      expect(headersOf(fetchMock, 1).get('authorization')).toBe('Bearer new');
    });

    it('does not loop: a second 401 is the error', async () => {
      const recover = vi.fn(() => Promise.resolve(true));
      const fetchMock = setup(
        [
          () => json(401, errorBody('UNAUTHENTICATED')),
          () => json(401, errorBody('UNAUTHENTICATED')),
        ],
        { accessToken: () => Promise.resolve('t'), recover },
      );
      await expect(apiFetch('/x')).rejects.toMatchObject({ status: 401 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(recover).toHaveBeenCalledTimes(1);
    });

    it('is the error when the session cannot recover', async () => {
      const fetchMock = setup([() => json(401, errorBody('DEVICE_REVOKED'))], {
        accessToken: () => Promise.resolve('t'),
        recover: () => Promise.resolve(false),
      });
      await expect(apiFetch('/x')).rejects.toMatchObject({ code: 'DEVICE_REVOKED' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it.each(['INVALID_CREDENTIALS', 'INVALID_GOOGLE_TOKEN', 'CONFIRMATION_EXPIRED'])(
      'with %s is the request’s answer: sent once, the bearer kept',
      async (code) => {
        const recover = vi.fn(() => Promise.resolve(true));
        const fetchMock = setup([() => json(401, errorBody(code))], {
          accessToken: () => Promise.resolve('t'),
          recover,
        });
        await expect(apiFetch('/x')).rejects.toMatchObject({ code });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(recover).not.toHaveBeenCalled();
      },
    );
  });
});

describe('hasErrorCode and detailsOf', () => {
  const limit = new ApiError(409, 'PLACE_LIMIT_REACHED', 'limit', { limit: 3 });

  it('match an ApiError by its code, and nothing else', () => {
    expect(hasErrorCode(limit, 'PLACE_LIMIT_REACHED')).toBe(true);
    expect(hasErrorCode(limit, 'RESOURCE_NOT_FOUND')).toBe(false);
    expect(hasErrorCode(new Error('PLACE_LIMIT_REACHED'), 'PLACE_LIMIT_REACHED')).toBe(false);
    expect(hasErrorCode({ code: 'PLACE_LIMIT_REACHED' }, 'PLACE_LIMIT_REACHED')).toBe(false);
  });

  it('parse the details with the code’s schema', () => {
    expect(detailsOf(limit, 'PLACE_LIMIT_REACHED')).toEqual({ limit: 3 });
  });

  it('answer undefined for another code, a code without details, or details that don’t parse', () => {
    expect(detailsOf(limit, 'RESOURCE_NOT_FOUND')).toBeUndefined();
    expect(
      detailsOf(new ApiError(401, 'UNAUTHENTICATED', 'no'), 'UNAUTHENTICATED'),
    ).toBeUndefined();
    expect(
      detailsOf(
        new ApiError(409, 'PLACE_LIMIT_REACHED', 'limit', { limit: -1 }),
        'PLACE_LIMIT_REACHED',
      ),
    ).toBeUndefined();
    expect(
      detailsOf(new ApiError(409, 'PLACE_LIMIT_REACHED', 'limit'), 'PLACE_LIMIT_REACHED'),
    ).toBeUndefined();
  });

  it('drop a field a newer peer added, and still refuse a missing or mistyped one', () => {
    const newer = new ApiError(426, 'APP_VERSION_UNSUPPORTED', 'update', {
      minimumVersion: '2.4.0',
      storeUrl: 'https://play.example/wayfare',
    });
    expect(detailsOf(newer, 'APP_VERSION_UNSUPPORTED')).toEqual({ minimumVersion: '2.4.0' });
    expect(newer.details).toHaveProperty('storeUrl');
    const missing = new ApiError(426, 'APP_VERSION_UNSUPPORTED', 'update', { storeUrl: 'x' });
    expect(detailsOf(missing, 'APP_VERSION_UNSUPPORTED')).toBeUndefined();
    const mistyped = new ApiError(429, 'RATE_LIMITED', 'wait', {
      retryAfterSeconds: '30',
      extra: 1,
    });
    expect(detailsOf(mistyped, 'RATE_LIMITED')).toBeUndefined();
  });
});
