import { PushSender } from './push-sender';
import type { PushMessage, PushOutcome } from './push-sender';

/** A token the fake answers `UNREGISTERED` for, as FCM does for an uninstalled app. */
export const UNREGISTERED_TOKEN_PREFIX = 'fake-unregistered:';

/**
 * The sender when FCM isn't configured (development and tests): it records instead of sending.
 * Integration suites read `sent`; a token starting with `UNREGISTERED_TOKEN_PREFIX` is refused.
 */
export class FakePushSender extends PushSender {
  readonly sent: PushMessage[] = [];

  send(message: PushMessage): Promise<PushOutcome> {
    if (message.token.startsWith(UNREGISTERED_TOKEN_PREFIX)) return Promise.resolve('unregistered');
    this.sent.push(message);
    return Promise.resolve('sent');
  }

  /** The messages sent to a token, oldest first. */
  to(token: string): PushMessage[] {
    return this.sent.filter((message) => message.token === token);
  }

  reset(): void {
    this.sent.length = 0;
  }
}
