import * as Notifications from 'expo-notifications';
import { Bell } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useTourist } from '../i18n/use-tourist';
import { Icon } from '../theme/icon';
import { LARGE_TEXT_SCALE } from '../ui/layout';
import { markNotificationsAsked, usePushStore } from './push-store';
import { syncPushNow } from './use-push-boot';

export type Ask = 'pack' | 'account';

/**
 * B3: Android 13+ asks for notifications. Each card shows once, only while nothing has asked yet
 * (the walk's own ask counts), and Android's dialog opens on *Allow* only, so its few chances aren't
 * spent on someone who'd say no. *Not now* is final.
 */
export function useNotificationAsk(which: Ask) {
  const answered = usePushStore((state) => state.answered[which]);
  const pending = usePushStore((state) => which === 'pack' || state.accountAskPending);
  const asked = usePushStore((state) => state.notificationsAsked);
  const [notGranted, setNotGranted] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
    void Notifications.getPermissionsAsync()
      .then((permission) => setNotGranted(!permission.granted))
      .catch(() => undefined);
  }, []);
  const close = () =>
    usePushStore.setState((state) => ({
      answered: { ...state.answered, [which]: true },
      accountAskPending: which === 'account' ? false : state.accountAskPending,
    }));
  return {
    show: notGranted && !asked && !answered && pending,
    allow: async () => {
      close();
      markNotificationsAsked();
      if ((await Notifications.requestPermissionsAsync()).granted) void syncPushNow();
    },
    notNow: close,
  };
}

/** The ask (frames N2, S4): the offline offer's card, with a bell. */
export function NotificationAskCard({ which, area }: { which: Ask; area?: string }) {
  const { t } = useTourist();
  const ask = useNotificationAsk(which);
  const stacked = useWindowDimensions().fontScale >= LARGE_TEXT_SCALE;
  if (!ask.show) return null;
  const allow = (
    <Pressable
      testID={`push-ask-${which}-allow`}
      accessibilityRole="button"
      accessibilityLabel={t('push.ask.allow')}
      onPress={() => void ask.allow()}
      className="min-h-12 items-center justify-center rounded-lg bg-primary px-4"
    >
      <Text className="text-label text-primary-foreground">{t('push.ask.allow')}</Text>
    </Pressable>
  );
  const notNow = (
    <Pressable
      testID={`push-ask-${which}-not-now`}
      accessibilityRole="button"
      accessibilityLabel={t('push.ask.notNow')}
      onPress={ask.notNow}
      className="min-h-12 items-center justify-center px-3"
    >
      <Text className="text-label text-primary">{t('push.ask.notNow')}</Text>
    </Pressable>
  );
  return (
    <View testID={`push-ask-${which}`} className="gap-2 rounded-xl bg-card p-4 elevation-2">
      <View className={stacked ? 'gap-3' : 'flex-row gap-3'}>
        <View className="h-10 w-10 items-center justify-center rounded-lg bg-accent">
          <Icon icon={Bell} size="md" color="accent-foreground" />
        </View>
        <View className={stacked ? 'gap-1' : 'flex-1 gap-1'}>
          <Text accessibilityRole="header" className="text-body-strong text-foreground">
            {which === 'pack'
              ? t('push.ask.pack.title', { area: area ?? '' })
              : t('push.ask.account.title')}
          </Text>
          <Text className="text-label text-muted-foreground">
            {which === 'pack' ? t('push.ask.pack.body') : t('push.ask.account.body')}
          </Text>
        </View>
      </View>
      {stacked ? (
        <View className="gap-2">
          {allow}
          {notNow}
        </View>
      ) : (
        <View className="flex-row flex-wrap items-center justify-end gap-2">
          {notNow}
          {allow}
        </View>
      )}
    </View>
  );
}
