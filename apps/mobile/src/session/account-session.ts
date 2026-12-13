import { ApiError } from '@wayfare/api-client';
import type { ApiSession } from '@wayfare/api-client';

/** Why an account session ended without the tourist asking: a revocation, or its age (frame A8 / A8b). */
export type AccountEnd = 'elsewhere' | 'expired';

/** What the keystore holds for a signed-in account. */
export interface StoredAccount {
  readonly refreshToken: string | null;
  /** When the session began; a mobile session lasts `sessionMs` from it, rotation never extends it. */
  readonly signedInAt: number | null;
}

/** Where the refresh token lives (the Android keystore, beside the device's pair). */
export interface AccountStore {
  load(): Promise<StoredAccount>;
  save(account: { refreshToken: string; signedInAt: number }): Promise<void>;
  clear(): Promise<void>;
}

/**
 * The one call the session makes itself: `POST /auth/refresh`, the token in the body and the
 * install's device token as the bearer (ADR 0067), or none when the install has none.
 */
export interface AccountApi {
  refresh(
    refreshToken: string,
    deviceToken: string | null,
  ): Promise<{ accessToken: string; refreshToken: string }>;
}

export interface AccountSessionOptions {
  readonly store: AccountStore;
  readonly api: AccountApi;
  /** The device session: the bearer whenever no account is signed in, or its token has no device. */
  readonly device: ApiSession;
  /** How long a session lasts from sign-in (`REFRESH_TOKEN_TTL_MS` for `mobile`). */
  readonly sessionMs: number;
  readonly now?: () => number;
  /** Waits between refresh attempts; tests pass one that doesn't. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** The session ended by a refresh `401`: once per ending. */
  readonly onEnded: (reason: AccountEnd) => void;
}

/** The account's session over the device's: one bearer at a time on the wire. */
export interface AccountSession extends ApiSession {
  /** After register or login: keeps the refresh token before the access token is used. */
  start(tokens: { accessToken: string; refreshToken: string }): Promise<void>;
  /** Ends the session on this phone, with no notice (sign out, deletion, a revert, a forget). */
  end(): Promise<void>;
  /** True while a refresh token is kept. */
  isSignedIn(): Promise<boolean>;
  /** The kept refresh token, for `POST /auth/logout`. */
  refreshToken(): Promise<string | null>;
  /** The account's own token, for calls only an account may make; null when signed out. */
  accountToken(): Promise<string | null>;
}

/** A token's claims, or null when it has none to read. */
function claimsOf(accessToken: string): Record<string, unknown> | null {
  const payload = accessToken.split('.')[1];
  if (payload === undefined) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const claims: unknown = JSON.parse(json);
    return typeof claims === 'object' && claims !== null
      ? (claims as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Whether an access token names a device (`did`), so `DEVICE` routes accept it (api §0). */
export function carriesDevice(accessToken: string): boolean {
  const did = claimsOf(accessToken)?.did;
  return typeof did === 'string' && did.length > 0;
}

/** Whether a token's `exp` is past at `at` (ms), or will be within `marginMs`; false without one. */
export function expiresBy(accessToken: string, at: number, marginMs = 0): boolean {
  const exp = claimsOf(accessToken)?.exp;
  return typeof exp === 'number' && exp * 1000 <= at + marginMs;
}

/** Refresh attempts on a lost answer or a `5xx`, and the waits before the second and third. */
export const REFRESH_RETRY_WAITS_MS = [500, 1_500] as const;
/** A device token this close to its `exp` is renewed before it goes on a refresh. */
const DEVICE_TOKEN_MARGIN_MS = 30_000;

/** A refresh that may be asked again: no answer, or the server's own failure (a `503` rotated nothing). */
const retryable = (error: unknown): boolean => {
  const status = (error as Partial<ApiError>).status;
  return status === 0 || (typeof status === 'number' && status >= 500);
};

/**
 * The account session (K1, K2). It takes its storage, its refresh call and the device session as
 * arguments, so its rules are tested without a device:
 * - **one refresh at a time**: for `mobile`, identity treats any second use of a rotated refresh
 *   token as a replay and revokes the whole family, so every other `401` waits for its answer;
 * - **the new refresh token is stored before the new access token is used**;
 * - a refresh `401` ends the session and falls back to the device token at once — reported as
 *   `expired` after `sessionMs` from sign-in, else as `elsewhere`;
 * - **a refresh goes with the device token (ADR 0067)**, renewed first when it has expired, so a
 *   refresh whose answer was lost can be asked again with the same refresh token: on no answer or
 *   a `5xx` it is, twice more, before the session gives up for now without ending;
 * - an access token without a device leaves the device token on the wire.
 */
export function createAccountSession(options: AccountSessionOptions): AccountSession {
  const { store, api, device } = options;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  let access: string | null = null;
  // Tokens this session has put on the wire, to tell an account `401` from a device one.
  const issued = new Set<string>();
  let refreshing: Promise<'ok' | 'ended' | 'failed'> | null = null;

  const hold = (token: string) => {
    access = token;
    issued.add(token);
  };

  /** The install's token for a refresh, renewed first when it has expired or is about to. */
  const deviceToken = async (): Promise<string | null> => {
    const token = await device.accessToken();
    if (token === null || !expiresBy(token, now(), DEVICE_TOKEN_MARGIN_MS)) return token;
    await device.recover(new ApiError(401, 'UNAUTHENTICATED', 'device token expired'), token);
    return device.accessToken();
  };

  const doRefresh = async (): Promise<'ok' | 'ended' | 'failed'> => {
    const { refreshToken, signedInAt } = await store.load();
    if (refreshToken === null) return 'ended';
    let attempt = 0;
    for (;;) {
      try {
        const next = await api.refresh(refreshToken, await deviceToken());
        await store.save({ refreshToken: next.refreshToken, signedInAt: signedInAt ?? now() });
        hold(next.accessToken);
        return 'ok';
      } catch (error) {
        if ((error as Partial<ApiError>).status === 401) break;
        const wait = REFRESH_RETRY_WAITS_MS[attempt];
        // Offline, or the gateway is down: the session stays, and the next call asks again.
        if (!retryable(error) || wait === undefined) return 'failed';
        attempt += 1;
        await sleep(wait);
      }
    }
    // Refused: the session is over.
    access = null;
    await store.clear();
    const expired = signedInAt !== null && now() - signedInAt >= options.sessionMs;
    options.onEnded(expired ? 'expired' : 'elsewhere');
    return 'ended';
  };

  const refresh = (): Promise<'ok' | 'ended' | 'failed'> => {
    refreshing ??= doRefresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  };

  const accountToken = async (): Promise<string | null> => {
    if (access !== null) return access;
    if ((await store.load()).refreshToken === null) return null;
    return (await refresh()) === 'ok' ? access : null;
  };

  return {
    async start({ accessToken, refreshToken }) {
      await store.save({ refreshToken, signedInAt: now() });
      hold(accessToken);
    },

    async end() {
      access = null;
      await store.clear();
    },

    async isSignedIn() {
      return (await store.load()).refreshToken !== null;
    },

    async refreshToken() {
      return (await store.load()).refreshToken;
    },

    accountToken,

    async accessToken() {
      const token = await accountToken();
      return token !== null && carriesDevice(token) ? token : device.accessToken();
    },

    async recover(error, usedToken) {
      if (usedToken === null || !issued.has(usedToken)) return device.recover(error, usedToken);
      // Another call already replaced the token this one was refused with.
      if (access !== null && access !== usedToken) return true;
      access = null;
      // Ended: the call goes again with the device's token.
      return (await refresh()) !== 'failed';
    },
  };
}
