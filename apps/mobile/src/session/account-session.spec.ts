import { ApiError } from '@wayfare/api-client';
import type { ApiSession } from '@wayfare/api-client';
import { describe, expect, it, vi } from 'vitest';
import { carriesDevice, createAccountSession, expiresBy } from './account-session';
import type { AccountEnd, AccountStore, StoredAccount } from './account-session';

const DAY = 86_400_000;

/** A token the way identity signs one: only the payload matters here. */
const jwt = (claims: Record<string, unknown>) =>
  `h.${btoa(JSON.stringify(claims)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;
const withDevice = (n: number) => jwt({ sub: 'u', did: 'device-1', n });

class MemoryStore implements AccountStore {
  value: StoredAccount = { refreshToken: null, signedInAt: null };
  load() {
    return Promise.resolve(this.value);
  }
  save(account: { refreshToken: string; signedInAt: number }) {
    this.value = account;
    return Promise.resolve();
  }
  clear() {
    this.value = { refreshToken: null, signedInAt: null };
    return Promise.resolve();
  }
}

function setup(
  options: { now?: () => number; failures?: ApiError[]; deviceTokens?: string[] } = {},
) {
  const store = new MemoryStore();
  const ended: AccountEnd[] = [];
  let issued = 0;
  // Answers the refresh gives before it succeeds, in order: a lost answer, a 503…
  const failures = [...(options.failures ?? [])];
  const api = {
    refresh: vi.fn(async (refreshToken: string, _deviceToken: string | null) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (refreshToken === 'revoked') throw new ApiError(401, 'UNAUTHENTICATED', 'no');
      if (refreshToken === 'offline') throw new ApiError(0, 'NETWORK_ERROR', 'no');
      const failure = failures.shift();
      if (failure !== undefined) throw failure;
      issued += 1;
      return { accessToken: withDevice(issued + 100), refreshToken: `refresh-${issued}` };
    }),
  };
  // The device session's tokens, one per renewal; the last is kept.
  const deviceTokens = [...(options.deviceTokens ?? ['device-token'])];
  const device: ApiSession = {
    accessToken: () => Promise.resolve(deviceTokens[0] ?? null),
    recover: vi.fn(() => {
      if (deviceTokens.length > 1) deviceTokens.shift();
      return Promise.resolve(true);
    }),
  };
  const sleep = vi.fn(() => Promise.resolve());
  const session = createAccountSession({
    store,
    api,
    device,
    sessionMs: 30 * DAY,
    now: options.now ?? (() => 1_000),
    sleep,
    onEnded: (reason) => ended.push(reason),
  });
  return { store, api, device, session, ended, sleep };
}

const refused = new ApiError(401, 'UNAUTHENTICATED', 'expired');

describe('the account session', () => {
  it('keeps the refresh token on sign-in and puts the account token on the wire', async () => {
    const { store, session } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'refresh-0' });
    expect(store.value).toEqual({ refreshToken: 'refresh-0', signedInAt: 1_000 });
    expect(await session.accessToken()).toBe(withDevice(1));
    expect(await session.isSignedIn()).toBe(true);
  });

  it('refreshes once for every 401 that arrives together, storing the new token first', async () => {
    const { store, api, session } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'refresh-0' });
    const results = await Promise.all([
      session.recover(refused, withDevice(1)),
      session.recover(refused, withDevice(1)),
      session.recover(refused, withDevice(1)),
    ]);
    expect(results).toEqual([true, true, true]);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(store.value.refreshToken).toBe('refresh-1');
    // The sign-in time is the family's, never moved by a rotation.
    expect(store.value.signedInAt).toBe(1_000);
    expect(await session.accessToken()).toBe(withDevice(101));
  });

  it('a refused refresh inside the session is frame A8, once, and the device takes over', async () => {
    const { store, session, ended } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'revoked' });
    expect(
      await Promise.all([
        session.recover(refused, withDevice(1)),
        session.recover(refused, withDevice(1)),
      ]),
    ).toEqual([true, true]);
    expect(ended).toEqual(['elsewhere']);
    expect(store.value.refreshToken).toBeNull();
    expect(await session.accessToken()).toBe('device-token');
    expect(await session.isSignedIn()).toBe(false);
  });

  it('a refused refresh after 30 days is a quiet end (frame A8b)', async () => {
    let clock = 1_000;
    const { session, ended } = setup({ now: () => clock });
    await session.start({ accessToken: withDevice(1), refreshToken: 'revoked' });
    clock += 30 * DAY;
    await session.recover(refused, withDevice(1));
    expect(ended).toEqual(['expired']);
  });

  it('offline, the refresh fails without ending the session', async () => {
    const { session, ended } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'offline' });
    expect(await session.recover(refused, withDevice(1))).toBe(false);
    expect(ended).toEqual([]);
    expect(await session.isSignedIn()).toBe(true);
  });

  it('a refresh whose answer was lost is asked again with the same token and the device’s, and the session stays', async () => {
    const lost = new ApiError(0, 'NETWORK_ERROR', 'reset');
    const { session, api, ended, sleep, store } = setup({ failures: [lost] });
    await session.start({ accessToken: withDevice(1), refreshToken: 'r1' });
    expect(await session.recover(refused, withDevice(1))).toBe(true);
    expect(api.refresh.mock.calls).toEqual([
      ['r1', 'device-token'],
      ['r1', 'device-token'],
    ]);
    expect(sleep).toHaveBeenCalledWith(500);
    expect(store.value.refreshToken).toBe('refresh-1');
    expect(ended).toEqual([]);
  });

  it('a 503 from the refresh is asked again, and the session stays', async () => {
    const busy = new ApiError(503, 'SERVICE_UNAVAILABLE', 'lock');
    const { session, api, ended } = setup({ failures: [busy, busy] });
    await session.start({ accessToken: withDevice(1), refreshToken: 'r1' });
    expect(await session.recover(refused, withDevice(1))).toBe(true);
    expect(api.refresh).toHaveBeenCalledTimes(3);
    expect(api.refresh.mock.calls.every(([token]) => token === 'r1')).toBe(true);
    expect(ended).toEqual([]);
  });

  it('gives up after three attempts for now, keeping the refresh token and the session', async () => {
    const busy = new ApiError(503, 'SERVICE_UNAVAILABLE', 'lock');
    const { session, api, ended, store, sleep } = setup({ failures: [busy, busy, busy] });
    await session.start({ accessToken: withDevice(1), refreshToken: 'r1' });
    expect(await session.recover(refused, withDevice(1))).toBe(false);
    expect(api.refresh).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[500], [1_500]]);
    expect(store.value.refreshToken).toBe('r1');
    expect(ended).toEqual([]);
  });

  it('a 401 from the refresh ends the session without asking again', async () => {
    const { session, api, ended } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'revoked' });
    expect(await session.recover(refused, withDevice(1))).toBe(true);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(ended).toEqual(['elsewhere']);
    expect(await session.isSignedIn()).toBe(false);
  });

  it('renews an expired device token before it goes on a refresh', async () => {
    // now() is 1 000 ms: one token expired at 0 s, its renewal good for an hour.
    const expired = jwt({ did: 'device-1', exp: 0 });
    const fresh = jwt({ did: 'device-1', exp: 3_600 });
    const { session, api, device } = setup({ deviceTokens: [expired, fresh] });
    await session.start({ accessToken: withDevice(1), refreshToken: 'r1' });
    expect(await session.recover(refused, withDevice(1))).toBe(true);
    expect(device.recover).toHaveBeenCalledTimes(1);
    expect(api.refresh.mock.calls).toEqual([['r1', fresh]]);
  });

  it('reads whether a token has expired, or is about to', () => {
    expect(expiresBy(jwt({ exp: 10 }), 10_000)).toBe(true);
    expect(expiresBy(jwt({ exp: 100 }), 10_000)).toBe(false);
    expect(expiresBy(jwt({ exp: 40 }), 10_000, 30_000)).toBe(true);
    expect(expiresBy('device-token', 10_000)).toBe(false);
  });

  it("leaves a device token's 401 to the device session", async () => {
    const { device, session, api } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'refresh-0' });
    await session.recover(refused, 'device-token');
    expect(device.recover).toHaveBeenCalledWith(refused, 'device-token');
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it('an account token without a device leaves the device token on the wire', async () => {
    const { session } = setup();
    const bare = jwt({ sub: 'u' });
    await session.start({ accessToken: bare, refreshToken: 'refresh-0' });
    expect(await session.accessToken()).toBe('device-token');
    expect(await session.accountToken()).toBe(bare);
  });

  it('every way out deletes the refresh token and keeps the device', async () => {
    const { session } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'refresh-0' });
    await session.end();
    expect(await session.refreshToken()).toBeNull();
    expect(await session.accessToken()).toBe('device-token');
  });

  it('reads the device claim from a token', () => {
    expect(carriesDevice(withDevice(1))).toBe(true);
    expect(carriesDevice(jwt({ sub: 'u' }))).toBe(false);
    expect(carriesDevice('not-a-token')).toBe(false);
  });
});

describe('the account session’s edges', () => {
  it('a launch with a kept refresh token refreshes before the first call, keeping when it signed in', async () => {
    const { store, session, api } = setup();
    store.value = { refreshToken: 'kept', signedInAt: 500 };
    expect(await session.accessToken()).toBe(withDevice(101));
    expect(api.refresh).toHaveBeenCalledWith('kept', 'device-token');
    expect(store.value).toEqual({ refreshToken: 'refresh-1', signedInAt: 500 });
    expect(await session.accountToken()).toBe(withDevice(101));
  });

  it('a token kept with no time counts its session from the refresh', async () => {
    const { store, session } = setup({ now: () => 7_000 });
    store.value = { refreshToken: 'kept', signedInAt: null };
    await session.accountToken();
    expect(store.value.signedInAt).toBe(7_000);
  });

  it('signed out, has no account token, and asks for no refresh', async () => {
    const { session, api } = setup();
    expect(await session.accountToken()).toBeNull();
    expect(await session.accessToken()).toBe('device-token');
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it('a refused refresh with no sign-in time is ended elsewhere', async () => {
    const { store, session, ended } = setup();
    store.value = { refreshToken: 'revoked', signedInAt: null };
    expect(await session.accountToken()).toBeNull();
    expect(ended).toEqual(['elsewhere']);
  });

  it('offline at launch, carries the device’s token', async () => {
    const { store, session } = setup();
    store.value = { refreshToken: 'offline', signedInAt: 1 };
    expect(await session.accessToken()).toBe('device-token');
    expect(await session.isSignedIn()).toBe(true);
  });

  it('a 401 on a token it put on the wire after the session ended goes again with the device', async () => {
    const { session } = setup();
    await session.start({ accessToken: withDevice(1), refreshToken: 'r' });
    await session.end();
    expect(await session.recover(refused, withDevice(1))).toBe(true);
  });

  it('a token with no payload, or one that isn’t JSON, carries no device', () => {
    expect(carriesDevice('nodots')).toBe(false);
    expect(carriesDevice('h.!!!.s')).toBe(false);
    expect(carriesDevice(jwt({ did: '' }))).toBe(false);
  });
});
