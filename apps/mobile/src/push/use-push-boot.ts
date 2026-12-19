import { devicesSetPacks, devicesUpdate } from '@wayfare/api-client';
import en from '@wayfare/i18n/locales/en/push.json';
import ja from '@wayfare/i18n/locales/ja/push.json';
import ko from '@wayfare/i18n/locales/ko/push.json';
import vi from '@wayfare/i18n/locales/vi/push.json';
import zhHans from '@wayfare/i18n/locales/zh-Hans/push.json';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { usePackStore } from '../packs/controller';
import { USED_STATES } from '../packs/db';
import { useAccountStore } from '../session/account-store';
import { useAppStore } from '../state/app-store';
import { usePushStore } from './push-store';
import { pushRoute } from './route';
import type { PushData } from './route';
import { heldAreas, syncDevice } from './sync';

const NAMES: Record<string, typeof en> = { en, vi, ja, ko, 'zh-Hans': zhHans };

/** identity's push texts in a language (English when there are none): for the channels and fakes. */
export const pushStrings = (language: string | null): typeof en => NAMES[language ?? 'en'] ?? en;

/** B2: identity's two channels, named in the UI language; setting one again renames it. */
export async function ensureChannels(language: string | null): Promise<void> {
  const names = pushStrings(language);
  await Notifications.setNotificationChannelAsync('pack-updates', {
    name: names['channel.pack-updates'],
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationChannelAsync('account-security', {
    name: names['channel.account-security'],
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** How long a sync waits for FCM's token before sending the rest; the token listener sends it later. */
const TOKEN_WAIT_MS = 10_000;

const warn = (what: string) => (error: unknown) => console.warn(`Pushes: ${what} failed`, error);

const sync = () =>
  syncDevice({
    allowed: async () => (await Notifications.getPermissionsAsync()).granted,
    // FCM's first registration can take minutes: the language goes on without waiting for it.
    token: async () => {
      const token = await Promise.race([
        Notifications.getDevicePushTokenAsync().catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), TOKEN_WAIT_MS)),
      ]);
      return typeof token?.data === 'string' ? token.data : undefined;
    },
    uiLocale: () => useAppStore.getState().language ?? 'en',
    accepted: () => usePushStore.getState().accepted,
    send: async (update) => void (await devicesUpdate(update)),
    save: (accepted) => usePushStore.setState({ accepted }),
  }).catch(warn('token'));

// The areas the server holds for this install, as last sent; null until the first send this run.
let sentAreas: string | null = null;
const syncPacks = () => {
  const areas = heldAreas(usePackStore.getState().packs, USED_STATES);
  const key = areas.join(',');
  if (key === sentAreas) return;
  void devicesSetPacks({ areaIds: areas })
    .then(() => (sentAreas = key))
    .catch(warn('packs'));
};

/** Sends the token now: after *Allow* on an ask card (B3). */
export const syncPushNow = sync;

/** A tapped push's data: in the content for most, or in Firebase's own message. */
function dataOf(response: Notifications.NotificationResponse): PushData | null {
  const { content, trigger } = response.notification.request;
  if (content.data != null && 'kind' in content.data) return content.data;
  const remote = (trigger as { remoteMessage?: { data?: PushData } } | null)?.remoteMessage;
  return remote?.data ?? null;
}

/**
 * Mount once, in the root layout, once the install is registered (ADR 0068): the channels, the
 * token and the held packs are told to the server at start, on return and as they change, and a
 * tapped push — the one that started the app too — opens its screen.
 */
export function usePushBoot(enabled: boolean): void {
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!enabled || !response) return;
    const href = pushRoute(
      dataOf(response),
      usePackStore.getState().packs,
      USED_STATES,
      useAppStore.getState().language,
      useAccountStore.getState().user !== null,
    );
    // Not one of ours (a download's own notification opens its pack elsewhere).
    if (href === null) return;
    Notifications.clearLastNotificationResponse();
    router.push(href);
  }, [enabled, response]);

  useEffect(() => {
    if (!enabled) return;
    // Each start (a new install after *Forget* too) sends the held packs once.
    sentAreas = null;
    void ensureChannels(useAppStore.getState().language).catch(warn('channels'));
    void sync();
    syncPacks();
    const token = Notifications.addPushTokenListener(() => void sync());
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void sync();
      syncPacks();
    });
    const language = useAppStore.subscribe((state, previous) => {
      if (state.language === previous.language) return;
      void ensureChannels(state.language).catch(warn('channels'));
      void sync();
    });
    const packs = usePackStore.subscribe(syncPacks);
    return () => {
      token.remove();
      appState.remove();
      language();
      packs();
    };
  }, [enabled]);
}
