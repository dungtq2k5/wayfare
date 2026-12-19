import { GoogleAuth } from 'google-auth-library';
import { z } from 'zod';
import { PUSH_SEND_TIMEOUT_MS, PushSender } from './push-sender';
import type { PushMessage, PushOutcome } from './push-sender';

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

/** The part of an FCM error body that says why (`google.rpc.Status`). */
const fcmError = z.object({
  error: z.object({
    status: z.string().optional(),
    message: z.string().optional(),
    details: z.array(z.object({ errorCode: z.string().optional() }).loose()).optional(),
  }),
});

/**
 * What an FCM error answer comes to: `UNREGISTERED`, or `INVALID_ARGUMENT` naming the token, means
 * the token is gone; anything else is a failure of this send only.
 */
export function outcomeOf(status: number, body: unknown): PushOutcome {
  const parsed = fcmError.safeParse(body);
  const error = parsed.success ? parsed.data.error : undefined;
  const codes = (error?.details ?? []).map((detail) => detail.errorCode);
  if (codes.includes('UNREGISTERED')) return 'unregistered';
  if (
    (codes.includes('INVALID_ARGUMENT') || error?.status === 'INVALID_ARGUMENT') &&
    /token/i.test(error?.message ?? '')
  ) {
    return 'unregistered';
  }
  if (status === 429) return { failed: 'rate-limited' };
  if (status >= 500) return { failed: `http-${status}` };
  return { failed: codes[0] ?? error?.status ?? `http-${status}` };
}

/** FCM's HTTP v1 request body for a message (ADR 0068). */
export function fcmBody(message: PushMessage): unknown {
  return {
    message: {
      token: message.token,
      data: message.data,
      android: {
        priority: message.priority,
        notification: {
          channel_id: message.channelId,
          title: message.title,
          body: message.body,
          tag: message.tag,
        },
      },
    },
  };
}

/**
 * FCM's HTTP v1 API, with an access token from the service account. google-auth-library caches the
 * token and refreshes it shortly before it expires.
 */
export class FcmPushSender extends PushSender {
  private readonly auth: GoogleAuth;
  private readonly url: string;

  constructor(projectId: string, serviceAccountFile: string) {
    super();
    this.auth = new GoogleAuth({ keyFile: serviceAccountFile, scopes: [SCOPE] });
    this.url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  }

  /**
   * Mints the first access token: google-auth-library loads and reads its key on the first call,
   * synchronous work that held the event loop for most of a second cold.
   */
  override async warm(): Promise<void> {
    if ((await this.auth.getAccessToken()) == null) throw new Error('no access token');
  }

  // ponytail: one request per token, a few at a time; a large audience wants topics or batching.
  async send(message: PushMessage): Promise<PushOutcome> {
    try {
      const accessToken = await this.auth.getAccessToken();
      if (accessToken === null || accessToken === undefined) return { failed: 'no-access-token' };
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify(fcmBody(message)),
        signal: AbortSignal.timeout(PUSH_SEND_TIMEOUT_MS),
      });
      if (response.ok) return 'sent';
      const body: unknown = await response.json().catch(() => null);
      return outcomeOf(response.status, body);
    } catch (error) {
      return { failed: error instanceof Error ? error.name : 'unknown' };
    }
  }
}
