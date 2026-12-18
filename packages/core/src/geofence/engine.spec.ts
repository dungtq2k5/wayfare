import { NARRATION_CONFIG, PlaceKind } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { evaluateGeofences, hasWaitingConfirmed, initialGeofenceState, reconcile } from './engine';
import type { GeofenceConfig, GeofencePlace, LocationFix, NarrationDecision } from './types';

import autoNarrationDisabled from './fixtures/auto-narration-disabled.json';
import boostedVenueBesideUnboosted from './fixtures/boosted-venue-beside-unboosted.json';
import cappedVenueDoesNotBlock from './fixtures/capped-venue-does-not-block.json';
import gpsGapThenReacquire from './fixtures/gps-gap-then-reacquire.json';
import jitterAcrossBoundary from './fixtures/jitter-across-boundary.json';
import overlappingRadiiPriority from './fixtures/overlapping-radii-priority.json';
import pilotWalkD1 from './fixtures/pilot-walk-d1.json';
import poorAccuracyFix from './fixtures/poor-accuracy-fix.json';
import reconcileAfterWindow from './fixtures/reconcile-after-window.json';
import singleStaleSample from './fixtures/single-stale-sample.json';
import sittingStillTenMinutes from './fixtures/sitting-still-ten-minutes.json';
import twoVenuesWithinTenMinutes from './fixtures/two-venues-within-ten-minutes.json';
import venueOverlapsEditorial from './fixtures/venue-overlaps-editorial.json';

interface Fixture {
  readonly places: readonly GeofencePlace[];
  readonly trace: readonly LocationFix[];
  readonly expect: readonly { t: number; placeId: string }[];
}

const config: GeofenceConfig = {
  geofenceDebounceMs: NARRATION_CONFIG.geofenceDebounceMs,
  narrationCooldownMs: NARRATION_CONFIG.narrationCooldownMs,
  commercialNarrationWindowMs: NARRATION_CONFIG.commercialNarrationWindowMs,
  commercialNarrationsPerWindow: NARRATION_CONFIG.commercialNarrationsPerWindow,
  safetyReconcileIntervalMs: NARRATION_CONFIG.safetyReconcileIntervalMs,
  locateMaxAccuracyM: NARRATION_CONFIG.locateMaxAccuracyM,
  gpsGapMs: NARRATION_CONFIG.gpsGapMs,
};

/** Replays a fixture's trace, also running reconcile on its configured interval (conventions §17.3). */
function replay(fixture: Fixture): { t: number; placeId: string }[] {
  const maxT = Math.max(...fixture.trace.map((f) => f.t), ...fixture.expect.map((e) => e.t));
  const minT = fixture.trace[0]?.t ?? 0;

  type Event = {
    readonly t: number;
    readonly kind: 'fix' | 'reconcile';
    readonly fix?: LocationFix;
  };
  const events: Event[] = [
    ...fixture.trace.map((fix): Event => ({ t: fix.t, kind: 'fix', fix })),
    ...Array.from(
      { length: Math.floor((maxT - minT) / config.safetyReconcileIntervalMs) + 1 },
      (_, index): Event => ({
        t: minT + index * config.safetyReconcileIntervalMs,
        kind: 'reconcile',
      }),
    ),
  ].toSorted((a, b) => a.t - b.t || (a.kind === 'fix' ? -1 : 1));

  let state = initialGeofenceState();
  const decisions: { t: number; placeId: string }[] = [];
  const record = (now: number, decision: NarrationDecision | null) => {
    if (decision !== null) decisions.push({ t: now, placeId: decision.placeId });
  };

  for (const event of events) {
    if (event.kind === 'fix' && event.fix !== undefined) {
      const result = evaluateGeofences({
        now: event.t,
        fix: event.fix,
        places: fixture.places,
        state,
        config,
      });
      state = result.state;
      record(event.t, result.decision);
    } else {
      const result = reconcile({ now: event.t, places: fixture.places, state, config });
      state = result.state;
      record(event.t, result.decision);
    }
  }
  return decisions;
}

describe('evaluateGeofences / reconcile — the fixture harness', () => {
  it.each([
    ['jitter-across-boundary', jitterAcrossBoundary],
    ['overlapping-radii-priority', overlappingRadiiPriority],
    ['venue-overlaps-editorial', venueOverlapsEditorial],
    ['boosted-venue-beside-unboosted', boostedVenueBesideUnboosted],
    ['sitting-still-ten-minutes', sittingStillTenMinutes],
    ['two-venues-within-ten-minutes', twoVenuesWithinTenMinutes],
    ['gps-gap-then-reacquire', gpsGapThenReacquire],
    ['auto-narration-disabled', autoNarrationDisabled],
    ['poor-accuracy-fix', poorAccuracyFix],
    ['single-stale-sample', singleStaleSample],
    ['capped-venue-does-not-block', cappedVenueDoesNotBlock],
    ['reconcile-after-window', reconcileAfterWindow],
    ['pilot-walk-d1', pilotWalkD1],
  ] as const)('%s', (_name, fixture) => {
    expect(replay(fixture as Fixture)).toEqual(fixture.expect);
  });
});

describe('reconcile', () => {
  it('is a no-op before any fix has ever arrived', () => {
    const result = reconcile({ now: 0, places: [], state: initialGeofenceState(), config });
    expect(result.decision).toBeNull();
  });
});

describe('the engine’s edges', () => {
  const small: GeofenceConfig = {
    geofenceDebounceMs: 3_000,
    narrationCooldownMs: 5 * 60_000,
    commercialNarrationWindowMs: 10 * 60_000,
    commercialNarrationsPerWindow: 5,
    safetyReconcileIntervalMs: 5_000,
    locateMaxAccuracyM: 50,
    gpsGapMs: 15_000,
  };
  const place = (id: string, kind = PlaceKind.EDITORIAL, lat = 10.77): GeofencePlace => ({
    id,
    kind,
    location: { lat, lng: 106.7 },
    triggerRadiusM: 40,
    narrationPriority: 50,
    autoNarrationEnabled: true,
  });
  const at = (t: number, accuracyM = 10, lat = 10.77): LocationFix => ({
    t,
    lat,
    lng: 106.7,
    accuracyM,
  });
  /** Feeds fixes in order; returns the last state and every decision. */
  const walk = (
    places: readonly GeofencePlace[],
    fixes: readonly LocationFix[],
    cfg = small,
    state = initialGeofenceState(),
  ) => {
    const decisions: string[] = [];
    for (const fix of fixes) {
      const result = evaluateGeofences({ now: fix.t, fix, places, state, config: cfg });
      state = result.state;
      if (result.decision !== null) decisions.push(result.decision.placeId);
    }
    return { state, decisions };
  };
  const FAR = 10.78; // about 1.1 km north

  it('starts empty', () => {
    expect(initialGeofenceState()).toEqual({
      entries: {},
      lastFiredAt: {},
      venueDecisionsAt: [],
      lastFix: null,
    });
  });

  it('confirms at exactly the debounce, on a fix of exactly the accuracy limit, and records the firing', () => {
    const { state, decisions } = walk([place('a')], [at(0, 50), at(3_000, 50)]);
    expect(decisions).toEqual(['a']);
    expect(state.lastFiredAt).toEqual({ a: 3_000 });
    expect(state.entries.a).toMatchObject({ confirmed: true, firstSeenAt: 0 });
  });

  it('fires once a visit, even a visit that fires at its first sight', () => {
    const instant = { ...small, geofenceDebounceMs: 0, narrationCooldownMs: 0 };
    const { state, decisions } = walk([place('a')], [at(0), at(0), at(1_000)], instant);
    expect(decisions).toEqual(['a']);
    expect(
      reconcile({ now: 2_000, places: [place('a')], state, config: instant }).decision,
    ).toBeNull();
    expect(hasWaitingConfirmed(state)).toBe(false);
  });

  it('leaving a confirmed Place needs a fresh debounce to fire again', () => {
    const cfg = { ...small, narrationCooldownMs: 0 };
    const first = walk([place('a')], [at(0), at(3_000)], cfg);
    const away = walk([place('a')], [at(4_000, 10, FAR)], cfg, first.state);
    expect(away.state.entries.a).toBeUndefined();
    const back = walk([place('a')], [at(5_000), at(8_000)], cfg, away.state);
    expect(back.decisions).toEqual(['a']);
  });

  it('a bad-accuracy fix outside never resets a pending debounce; a good one does', () => {
    const kept = walk([place('a')], [at(0), at(1_000, 80, FAR), at(3_000)]);
    expect(kept.decisions).toEqual(['a']);
    const reset = walk([place('a')], [at(0), at(1_000, 10, FAR), at(3_000)]);
    expect(reset.decisions).toEqual([]);
  });

  it('keeps a pending entry seen exactly a GPS gap ago, and drops one seen earlier', () => {
    const kept = walk([place('a')], [at(0)]);
    const later = evaluateGeofences({
      now: 15_000,
      fix: at(15_000, 80),
      places: [place('a')],
      state: kept.state,
      config: small,
    });
    expect(later.state.entries.a).toBeDefined();
    const dropped = evaluateGeofences({
      now: 15_001,
      fix: at(15_001, 80),
      places: [place('a')],
      state: kept.state,
      config: small,
    });
    expect(dropped.state.entries.a).toBeUndefined();
  });

  it('counts only Venue firings in the commercial window, forgetting those older than it', () => {
    const venue = place('v', PlaceKind.VENUE);
    const old = {
      ...initialGeofenceState(),
      venueDecisionsAt: [-small.commercialNarrationWindowMs, -1],
    };
    const fired = walk([venue], [at(0), at(3_000)], small, old);
    expect(fired.decisions).toEqual(['v']);
    expect(fired.state.venueDecisionsAt).toEqual([-1, 3_000]);
    const editorial = walk([place('e')], [at(0), at(3_000)], small, old);
    expect(editorial.state.venueDecisionsAt).toEqual(old.venueDecisionsAt);
  });

  it('a confirmed Place that couldn’t fire waits for reconcile; with no fix yet reconcile decides nothing', () => {
    const off = { ...place('a'), autoNarrationEnabled: false };
    const { state } = walk([off], [at(0), at(3_000)]);
    expect(hasWaitingConfirmed(state)).toBe(true);
    expect(reconcile({ now: 4_000, places: [place('a')], state, config: small }).decision).toEqual({
      placeId: 'a',
    });
    expect(
      reconcile({
        now: 4_000,
        places: [place('a')],
        state: { ...state, lastFix: null },
        config: small,
      }).decision,
    ).toBeNull();
    expect(hasWaitingConfirmed(initialGeofenceState())).toBe(false);
  });
});
