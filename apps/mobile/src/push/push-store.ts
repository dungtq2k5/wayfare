import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import Storage from 'expo-sqlite/kv-store';

/** What the server last accepted for this install's pushes (B4): sent again only when it differs. */
export interface Accepted {
  token: string | null;
  uiLocale: string | null;
}

interface PushState {
  accepted: Accepted;
  /** The two asks for notifications (B3), each answered once: *Not now* is final. */
  answered: { pack: boolean; account: boolean };
  /** A sign-in or a new account happened: Settings asks once, until answered. */
  accountAskPending: boolean;
  /**
   * Something has shown Android's notification dialog (the walk, an ask card). Android says
   * *denied* before the first ask as after a refusal, so the asks remember it themselves.
   */
  notificationsAsked: boolean;
}

const INITIAL: PushState = {
  accepted: { token: null, uiLocale: null },
  answered: { pack: false, account: false },
  accountAskPending: false,
  notificationsAsked: false,
};

export const usePushStore = create<PushState>()(
  persist(() => INITIAL, {
    name: 'wayfare.push',
    storage: createJSONStorage(() => Storage),
  }),
);

/** Android's notification dialog is about to show: no ask card offers it again. */
export function markNotificationsAsked(): void {
  usePushStore.setState({ notificationsAsked: true });
}

/** *Forget this install*: a new install starts over. */
export function resetPushState(): void {
  usePushStore.setState(INITIAL);
}
