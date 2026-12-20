import { GoogleAuth } from 'google-auth-library';
import { describe, expect, it, vi } from 'vitest';
import { FakePushSender, UNREGISTERED_TOKEN_PREFIX } from './fake.push-sender';
import { fcmBody, FcmPushSender, outcomeOf } from './fcm.push-sender';
import type { PushMessage } from './push-sender';

const message: PushMessage = {
  token: 'tok',
  kind: 'pack-update',
  title: 'T',
  body: 'B',
  channelId: 'pack-updates',
  tag: 'pack-update:a',
  priority: 'NORMAL',
  data: { kind: 'pack-update', areaId: 'a' },
};

describe('outcomeOf (an FCM error answer)', () => {
  const error = (status: string, message: string, errorCode?: string) => ({
    error: { status, message, details: errorCode === undefined ? [] : [{ errorCode }] },
  });

  it('clears the token on UNREGISTERED', () => {
    expect(
      outcomeOf(404, error('NOT_FOUND', 'Requested entity was not found.', 'UNREGISTERED')),
    ).toBe('unregistered');
  });

  it('clears the token on INVALID_ARGUMENT naming the token, and only then', () => {
    expect(
      outcomeOf(
        400,
        error(
          'INVALID_ARGUMENT',
          'The registration token is not a valid FCM registration token',
          'INVALID_ARGUMENT',
        ),
      ),
    ).toBe('unregistered');
    expect(
      outcomeOf(
        400,
        error('INVALID_ARGUMENT', 'Invalid value at message.android.priority', 'INVALID_ARGUMENT'),
      ),
    ).toEqual({
      failed: 'INVALID_ARGUMENT',
    });
  });

  it('skips a 429 or a 5xx, and anything unreadable, as a failure of this send only', () => {
    expect(outcomeOf(429, error('RESOURCE_EXHAUSTED', 'quota', 'QUOTA_EXCEEDED'))).toEqual({
      failed: 'rate-limited',
    });
    expect(outcomeOf(503, null)).toEqual({ failed: 'http-503' });
    expect(outcomeOf(403, 'not json')).toEqual({ failed: 'http-403' });
  });
});

describe('fcmBody', () => {
  it('is a notification message with its channel, tag, priority and data', () => {
    expect(fcmBody(message)).toEqual({
      message: {
        token: 'tok',
        data: { kind: 'pack-update', areaId: 'a' },
        android: {
          priority: 'NORMAL',
          notification: { channel_id: 'pack-updates', title: 'T', body: 'B', tag: 'pack-update:a' },
        },
      },
    });
  });
});

describe('FakePushSender', () => {
  it('records what it sends, and refuses a marker token as unregistered', async () => {
    const fake = new FakePushSender();
    expect(await fake.send(message)).toBe('sent');
    expect(await fake.send({ ...message, token: `${UNREGISTERED_TOKEN_PREFIX}x` })).toBe(
      'unregistered',
    );
    expect(fake.to('tok')).toEqual([message]);
    fake.reset();
    expect(fake.sent).toEqual([]);
  });
});

describe('warming a sender at boot', () => {
  it('mints FCM’s first token, and fails when there is none; the fake has nothing to do', async () => {
    const mint = vi.spyOn(GoogleAuth.prototype, 'getAccessToken');
    const sender = new FcmPushSender('wayfare-test', '/nonexistent/key.json');
    mint.mockResolvedValueOnce('token');
    await sender.warm();
    expect(mint).toHaveBeenCalledTimes(1);
    mint.mockResolvedValueOnce(null);
    await expect(sender.warm()).rejects.toThrow('no access token');
    mint.mockRestore();
    await expect(new FakePushSender().warm()).resolves.toBeUndefined();
  });
});
