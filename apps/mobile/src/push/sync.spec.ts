import { describe, expect, it, vi } from 'vitest';
import type { Accepted } from './push-store';
import { heldAreas, syncDevice } from './sync';
import type { DeviceSyncDeps } from './sync';

function deps(over: Partial<DeviceSyncDeps> & { last?: Accepted } = {}) {
  const sent: unknown[] = [];
  const saved: Accepted[] = [];
  const d: DeviceSyncDeps = {
    allowed: () => Promise.resolve(true),
    token: () => Promise.resolve('tok-1'),
    uiLocale: () => 'en',
    accepted: () => over.last ?? { token: null, uiLocale: null },
    send: vi.fn((update) => {
      sent.push(update);
      return Promise.resolve();
    }),
    save: (accepted) => void saved.push(accepted),
    ...over,
  };
  return { d, sent, saved };
}

describe('syncDevice (B4)', () => {
  it('sends a new token and the UI language, and remembers what was accepted', async () => {
    const { d, sent, saved } = deps();
    await syncDevice(d);
    expect(sent).toEqual([{ pushToken: 'tok-1', uiLocale: 'en' }]);
    expect(saved).toEqual([{ token: 'tok-1', uiLocale: 'en' }]);
  });

  it('sends nothing when nothing changed since the server accepted it', async () => {
    const { d, sent } = deps({ last: { token: 'tok-1', uiLocale: 'en' } });
    await syncDevice(d);
    expect(sent).toEqual([]);
  });

  it('sends only what changed: a token FCM rotated while the app was killed', async () => {
    const { d, sent } = deps({ last: { token: 'tok-0', uiLocale: 'en' } });
    await syncDevice(d);
    expect(sent).toEqual([{ pushToken: 'tok-1' }]);
  });

  it('sends the UI language after a switch', async () => {
    const { d, sent } = deps({ last: { token: 'tok-1', uiLocale: 'en' }, uiLocale: () => 'vi' });
    await syncDevice(d);
    expect(sent).toEqual([{ uiLocale: 'vi' }]);
  });

  it('clears the token once notifications are turned off, without asking for one', async () => {
    const token = vi.fn(() => Promise.resolve('tok-1'));
    const { d, sent } = deps({
      last: { token: 'tok-1', uiLocale: 'en' },
      allowed: () => Promise.resolve(false),
      token,
    });
    await syncDevice(d);
    expect(sent).toEqual([{ pushToken: null }]);
    expect(token).not.toHaveBeenCalled();
  });

  it('without a token now (no Firebase file, or FCM too slow), sends the language and keeps the token', async () => {
    const { d, sent, saved } = deps({
      last: { token: 'tok-1', uiLocale: 'en' },
      uiLocale: () => 'vi',
      token: () => Promise.resolve(undefined),
    });
    await syncDevice(d);
    expect(sent).toEqual([{ uiLocale: 'vi' }]);
    expect(saved).toEqual([{ token: 'tok-1', uiLocale: 'vi' }]);
  });

  it('remembers nothing when the server refused it, so the next start sends again', async () => {
    const { d, saved } = deps({ send: () => Promise.reject(new Error('offline')) });
    await expect(syncDevice(d)).rejects.toThrow('offline');
    expect(saved).toEqual([]);
  });
});

describe('heldAreas (B5)', () => {
  it('lists each area with a used pack once, sorted', () => {
    const packs = [
      { areaId: 'b', state: 'ready' },
      { areaId: 'a', state: 'update' },
      { areaId: 'b', state: 'ready' },
      { areaId: 'c', state: 'downloading' },
    ];
    expect(heldAreas(packs, ['ready', 'update', 'damaged'])).toEqual(['a', 'b']);
  });
});
