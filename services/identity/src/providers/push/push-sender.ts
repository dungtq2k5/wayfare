/** The two pushes identity sends (ADR 0068), each on its own Android channel. */
export const PUSH_KINDS = ['pack-update', 'account-security'] as const;

/** One kind of push. */
export type PushKind = (typeof PUSH_KINDS)[number];

/** How long one send may take. */
export const PUSH_SEND_TIMEOUT_MS = 10_000;

/** One notification to one token. Never logged: the token is a device secret's sibling. */
export interface PushMessage {
  readonly token: string;
  readonly kind: PushKind;
  readonly title: string;
  readonly body: string;
  /** Android channel id: the kind's channel. */
  readonly channelId: string;
  /** A newer notice with the same tag replaces the older one. */
  readonly tag: string;
  readonly priority: 'HIGH' | 'NORMAL';
  /** What the app routes a tap on. */
  readonly data: Readonly<Record<string, string>>;
}

/**
 * What a send came to. `unregistered`: FCM no longer knows the token, which is cleared. `failed`:
 * a 429, a 5xx, a timeout or anything else; logged by kind and skipped, never retried in a loop.
 */
export type PushOutcome = 'sent' | 'unregistered' | { readonly failed: string };

/** Sends one message per call. An abstract class, so it is its own injection token. */
export abstract class PushSender {
  /** Sends once; never throws. */
  abstract send(message: PushMessage): Promise<PushOutcome>;

  /**
   * Done once at boot, so a first send does no setup of its own on a request's heels. Nothing by
   * default; a sender with work to do throws when it fails.
   */
  warm(): Promise<void> {
    return Promise.resolve();
  }
}
