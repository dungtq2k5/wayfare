import * as Notifications from 'expo-notifications';
import { areaName } from '../packs/area-name';
import { markNotificationsAsked } from './push-store';
import { useAppStore } from '../state/app-store';
import { ensureChannels, pushStrings } from './use-push-boot';

/**
 * Diagnostics only (B9): a local notification shaped like identity's push of that kind — its text,
 * channel and data — so the emulator suite can tap one and land where a real one would.
 */
export async function postFakePush(kind: 'pack-update' | 'account-security'): Promise<void> {
  if (!(await Notifications.getPermissionsAsync()).granted) {
    markNotificationsAsked();
    if (!(await Notifications.requestPermissionsAsync()).granted) return;
  }
  const { language, currentAreaId } = useAppStore.getState();
  await ensureChannels(language);
  const text = pushStrings(language);
  const pack = kind === 'pack-update';
  await Notifications.scheduleNotificationAsync({
    content: {
      title: pack
        ? text['pack-update.title'].replace('{area}', areaName(currentAreaId ?? ''))
        : text['account-security.title'],
      body: pack ? text['pack-update.body'] : text['account-security.body'],
      data: pack ? { kind, areaId: currentAreaId } : { kind },
    },
    trigger: { channelId: pack ? 'pack-updates' : 'account-security' },
  });
}
