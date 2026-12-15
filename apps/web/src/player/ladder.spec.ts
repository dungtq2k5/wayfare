import { AudioTier, ON_DEMAND_RETRY_AFTER_MS, OnDemandStatus } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { resolveSource } from './ladder';
import type { LadderDeps, OnDemandAnswer, StoredAudio } from './ladder';

const stored: StoredAudio = { url: 'https://media/a.mp3', durationMs: 135_000 };

function deps(overrides: Partial<LadderDeps> & { answers?: (StoredAudio | null)[] } = {}) {
  let clock = 0;
  const answers = [...(overrides.answers ?? [])];
  const calls = { onDemand: 0, status: 0, preparing: 0 };
  const value: LadderDeps = {
    stale: () => false,
    isOffline: () => false,
    isCached: () => Promise.resolve(false),
    onDemand: () => {
      calls.onDemand++;
      return Promise.resolve({
        status: OnDemandStatus.PENDING,
        retryAfterMs: 1000,
      } as OnDemandAnswer);
    },
    status: () => {
      calls.status++;
      return Promise.resolve(answers.shift() ?? null);
    },
    hasVoice: () => true,
    sleep: (ms) => {
      clock += ms;
      return Promise.resolve();
    },
    now: () => clock,
    onDemandWaitMs: 5_000,
    onPreparing: () => calls.preparing++,
    ...overrides,
  };
  return { value, calls };
}

describe('the audio ladder (K6)', () => {
  it('plays the stored file at once', async () => {
    const { value, calls } = deps();
    expect(await resolveSource(stored, value)).toEqual({
      kind: 'file',
      audio: stored,
      tier: AudioTier.T1,
    });
    expect(calls.onDemand).toBe(0);
  });

  it('makes it now, and plays it when it is ready within 5 s', async () => {
    const { value, calls } = deps({ answers: [null, null, stored] });
    expect(await resolveSource(null, value)).toEqual({
      kind: 'file',
      audio: stored,
      tier: AudioTier.T1_5,
    });
    expect(calls).toEqual({ onDemand: 1, status: 3, preparing: 1 });
  });

  it('reads it live once 5 s of preparing have passed', async () => {
    const { value, calls } = deps({ answers: [null, null, null, null, null, null, null] });
    expect(await resolveSource(null, value)).toEqual({ kind: 'stream' });
    expect(calls.status).toBe(5);
  });

  it("plays a story made in a second, at the server's own retry pace", async () => {
    // The server's pace, not the fake's: at 5 s the ladder would ask once, at the wait's end.
    const { value, calls } = deps({
      onDemand: () =>
        Promise.resolve({ status: OnDemandStatus.PENDING, retryAfterMs: ON_DEMAND_RETRY_AFTER_MS }),
      answers: [stored],
    });
    expect(await resolveSource(null, value)).toEqual({
      kind: 'file',
      audio: stored,
      tier: AudioTier.T1_5,
    });
    expect(calls.status).toBe(1);
    expect(value.now()).toBe(1_000);
  });

  it('takes a ready answer straight away', async () => {
    const { value } = deps({
      onDemand: () => Promise.resolve({ status: OnDemandStatus.READY, audio: stored }),
    });
    expect(await resolveSource(null, value)).toEqual({
      kind: 'file',
      audio: stored,
      tier: AudioTier.T1_5,
    });
  });

  it("falls to the browser's voice offline when the file isn't kept, and says it can't otherwise", async () => {
    const offline = deps({ isOffline: () => true });
    expect(await resolveSource(stored, offline.value)).toEqual({ kind: 'voice', offline: true });
    expect(await resolveSource(null, offline.value)).toEqual({ kind: 'voice', offline: true });
    const kept = deps({ isOffline: () => true, isCached: () => Promise.resolve(true) });
    expect(await resolveSource(stored, kept.value)).toEqual({
      kind: 'file',
      audio: stored,
      tier: AudioTier.T1,
    });
    const mute = deps({ isOffline: () => true, hasVoice: () => false });
    expect(await resolveSource(stored, mute.value)).toEqual({ kind: 'unavailable' });
  });

  it('gives a language narration cannot serve to the browser, and a gone Place to nobody', async () => {
    const unavailable = deps({
      onDemand: () => Promise.resolve({ status: OnDemandStatus.UNAVAILABLE }),
    });
    expect(await resolveSource(null, unavailable.value)).toEqual({ kind: 'voice', offline: false });
    const gone = deps({
      onDemand: () => Promise.reject(Object.assign(new Error('x'), { status: 404 })),
    });
    expect(await resolveSource(null, gone.value)).toEqual({ kind: 'unavailable' });
  });

  it('drops an answer for a story no longer wanted', async () => {
    let stale = false;
    const { value } = deps({
      stale: () => stale,
      onDemand: () => {
        stale = true;
        return Promise.resolve({ status: OnDemandStatus.READY, audio: stored });
      },
    });
    expect(await resolveSource(null, value)).toEqual({ kind: 'discarded' });
  });

  it('sends an unentitled language or a network error to the voice, and a server error to the stream', async () => {
    const unentitled = deps({
      onDemand: () =>
        Promise.reject(
          Object.assign(new Error('x'), { status: 403, code: 'LANGUAGE_NOT_ENTITLED' }),
        ),
    });
    expect(await resolveSource(null, unentitled.value)).toEqual({ kind: 'voice', offline: false });
    const network = deps({ onDemand: () => Promise.reject(new Error('offline')) });
    expect(await resolveSource(null, network.value)).toEqual({ kind: 'voice', offline: false });
    const server = deps({
      onDemand: () => Promise.reject(Object.assign(new Error('x'), { status: 500 })),
    });
    expect(await resolveSource(null, server.value)).toEqual({ kind: 'stream' });
  });

  it('reads it live when the status check fails while waiting', async () => {
    let statusCalls = 0;
    const { value } = deps({
      status: () => {
        statusCalls++;
        return Promise.reject(new Error('down'));
      },
    });
    expect(await resolveSource(null, value)).toEqual({ kind: 'stream' });
    expect(statusCalls).toBe(1);
  });

  it('drops a story the tourist leaves at the start, mid-wait, just after a finished file, or while cached', async () => {
    const atStart = deps({ stale: () => true });
    expect(await resolveSource(stored, atStart.value)).toEqual({ kind: 'discarded' });

    let left = false;
    const midWait = deps({
      stale: () => left,
      sleep: () => {
        left = true;
        return Promise.resolve();
      },
    });
    expect(await resolveSource(null, midWait.value)).toEqual({ kind: 'discarded' });

    let staleAfterMake = false;
    const justMade = deps({
      stale: () => staleAfterMake,
      status: () => {
        staleAfterMake = true;
        return Promise.resolve(stored);
      },
    });
    expect(await resolveSource(null, justMade.value)).toEqual({ kind: 'discarded' });

    let checks = 0;
    const whileCached = deps({
      isOffline: () => true,
      isCached: () => Promise.resolve(true),
      stale: () => ++checks > 1,
    });
    expect(await resolveSource(stored, whileCached.value)).toEqual({ kind: 'discarded' });
  });

  it('falls to the voice when the connection drops before the live reading starts', async () => {
    let checks = 0;
    const { value } = deps({
      isOffline: () => {
        checks++;
        return checks > 1;
      },
      onDemand: () => Promise.reject(Object.assign(new Error('x'), { status: 500 })),
    });
    expect(await resolveSource(null, value)).toEqual({ kind: 'voice', offline: true });
  });
});
