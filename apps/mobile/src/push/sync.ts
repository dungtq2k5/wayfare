import type { UpdateDeviceDto } from '@wayfare/api-client';
import type { Accepted } from './push-store';

export interface DeviceSyncDeps {
  /** Whether notifications are allowed now (Android 13+ asks; older ones can turn them off). */
  allowed(): Promise<boolean>;
  /**
   * This install's FCM token; undefined when it can't be had now (no Firebase file, no Play
   * services, or FCM slower than the limit), which leaves the server's token as it is.
   */
  token(): Promise<string | undefined>;
  uiLocale(): string;
  accepted(): Accepted;
  send(update: UpdateDeviceDto): Promise<void>;
  save(accepted: Accepted): void;
}

/**
 * B4: the device row gets this install's push token and UI language whenever they differ from what
 * the server last accepted. FCM can change the token while the app is killed, so this runs at every
 * start and return, not only from the token listener. Notifications turned off clear the token.
 */
export async function syncDevice(deps: DeviceSyncDeps): Promise<void> {
  const last = deps.accepted();
  const token = (await deps.allowed()) ? await deps.token() : null;
  const uiLocale = deps.uiLocale();
  const update: UpdateDeviceDto = {};
  if (token !== undefined && token !== last.token) update.pushToken = token;
  if (uiLocale !== last.uiLocale) update.uiLocale = uiLocale;
  if (Object.keys(update).length === 0) return;
  await deps.send(update);
  deps.save({ token: token === undefined ? last.token : token, uiLocale });
}

/** B5: the areas whose packs are on the phone, each once, in a stable order. */
export const heldAreas = (
  packs: readonly { areaId: string; state: string }[],
  used: readonly string[],
) =>
  [...new Set(packs.filter((pack) => used.includes(pack.state)).map((pack) => pack.areaId))].sort(
    (a, b) => a.localeCompare(b),
  );
