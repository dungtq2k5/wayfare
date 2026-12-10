// The language switch's warmup and the walk-ahead prefetch (api-endpoints-plan §4.1): what the
// tourist can already hear, what is being made, and the promise that asking twice costs once.
import {
  AudioStatus,
  HOTSET_MAX_PLACES,
  NarrationLanguageScope,
  PlaceKind,
  HOTSET_RADIUS_M,
  HOTSET_REQUIRED_READY,
  newId,
  PlaceStatus,
  PREFETCH_MAX_PLACES,
  SynthesisTrigger,
} from '@wayfare/contracts';
import { catalogGrpc } from '@wayfare/contracts/grpc';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testPrisma, truncateAll } from '../setup/database';
import { device, jobsOf } from '../setup/fixtures';
import { localizationState, narrationServices } from '../setup/services';

const prisma = testPrisma();
let services: ReturnType<typeof narrationServices>;
const AT = { lat: 10.7725, lng: 106.698 };

beforeEach(async () => {
  await truncateAll(prisma);
  services = narrationServices(prisma);
});
afterAll(() => prisma.$disconnect());

/** A Place catalog would list among the candidates, with its readiness. */
function candidate(
  audioReady: boolean,
  textReady = true,
  venueOf?: string,
): catalogGrpc.NarrationCandidate {
  const made = services.catalog.place({
    name: `Place ${newId().slice(-6)}`,
    ...(venueOf === undefined ? {} : { kind: PlaceKind.VENUE, ownerUserId: venueOf }),
  });
  return {
    placeId: made.id,
    contentHash: made.hash,
    textReady,
    audioReady,
    kind:
      venueOf === undefined
        ? catalogGrpc.PlaceKind.PLACE_KIND_EDITORIAL
        : catalogGrpc.PlaceKind.PLACE_KIND_VENUE,
    ...(venueOf === undefined ? {} : { ownerUserId: venueOf }),
  };
}

const hotset = (lang = 'ja') => services.hotset.hotset({ ...AT, lang }, device());

describe('hotset', () => {
  it('answers what is ready, queues the rest, and carries the count the client waits for', async () => {
    const heard = candidate(true);
    const silent = candidate(false);
    const noText = candidate(false, false);
    services.catalog.candidates = [heard, silent, noText];

    const answer = await hotset();
    expect(answer).toEqual({
      ready: [heard.placeId],
      pending: [silent.placeId, noText.placeId],
      requiredReadyCount: HOTSET_REQUIRED_READY,
    });
    expect(services.catalog.candidateCalls[0]).toMatchObject({
      ...AT,
      radiusM: HOTSET_RADIUS_M,
      limit: HOTSET_MAX_PLACES,
      lang: 'ja',
    });

    // A job each for the two that cannot be heard, and none for the one that can.
    expect(await jobsOf(prisma, heard.placeId)).toEqual([]);
    for (const pending of [silent, noText]) {
      const [job] = await jobsOf(prisma, pending.placeId);
      expect(job).toMatchObject({
        trigger: SynthesisTrigger.HOTSET,
        sourceContentHash: pending.contentHash,
      });
      expect(job!.tasks.map((task) => task.lang)).toEqual(['ja']);
    }
  });

  it('asking again within seconds buys nothing: the second task coalesces (rdm-spec N-2)', async () => {
    const silent = candidate(false);
    services.catalog.candidates = [silent];
    await hotset();
    await hotset();
    const jobs = await jobsOf(prisma, silent.placeId);
    expect(jobs).toHaveLength(2);
    const tasks = jobs.flatMap((job) => job.tasks);
    expect(tasks.filter((task) => task.coalescedIntoTaskId !== null)).toHaveLength(1);
  });

  it('answers empty for a language narration does not serve, and queues nothing', async () => {
    services.catalog.candidates = [candidate(false)];
    expect(await hotset('xx')).toEqual({
      ready: [],
      pending: [],
      requiredReadyCount: HOTSET_REQUIRED_READY,
    });
    expect(services.catalog.candidateCalls).toHaveLength(0);
    expect(await prisma.synthesisJob.count()).toBe(0);
  });

  it('counts a Place ready by its text in a language no provider can voice, and queues no job for it', async () => {
    // Malay is a long-tail language: no configured provider has a voice for it.
    expect(services.synthesis.speakersFor('ms')).toEqual([]);
    const textOnly = candidate(false);
    const noText = candidate(false, false);
    services.catalog.candidates = [textOnly, noText];

    expect(await hotset('ms')).toEqual({
      ready: [textOnly.placeId],
      pending: [noText.placeId],
      requiredReadyCount: HOTSET_REQUIRED_READY,
    });
    expect(await jobsOf(prisma, textOnly.placeId)).toEqual([]);
    expect(await jobsOf(prisma, noText.placeId)).toHaveLength(1);
  });

  it('keeps a voiced language’s Place pending while only its text is ready', async () => {
    const silent = candidate(false);
    services.catalog.candidates = [silent];
    expect((await hotset('ja')).pending).toEqual([silent.placeId]);
  });

  it('everything ready leaves nothing pending', async () => {
    services.catalog.candidates = [candidate(true), candidate(true), candidate(true)];
    const answer = await hotset();
    expect(answer.pending).toEqual([]);
    expect(answer.ready).toHaveLength(3);
    expect(await prisma.synthesisJob.count()).toBe(0);
  });
});

describe("a Venue's languages, and catalog not answering", () => {
  it("warms a Venue only in its owner's plan's languages, and skips it when billing can't say", async () => {
    const owner = newId();
    const editorial = candidate(false);
    const venue = candidate(false, true, owner);
    services.catalog.candidates = [editorial, venue];
    services.billing.scopes.set(owner, NarrationLanguageScope.BASIC);

    // Japanese is outside a basic plan: the Venue is neither listed nor made.
    expect((await hotset('ja')).pending).toEqual([editorial.placeId]);
    expect(await jobsOf(prisma, venue.placeId)).toEqual([]);

    services.billing.scopes.set(owner, NarrationLanguageScope.LAUNCH);
    expect((await hotset('ja')).pending).toEqual([editorial.placeId, venue.placeId]);

    // A grant is never assumed: billing down skips the Venue, never the Editorial Place.
    services.billing.down = true;
    expect((await hotset('ko')).pending).toEqual([editorial.placeId]);
  });

  it('answers what it knows — nothing — when catalog does not answer, and enqueues nothing', async () => {
    services.catalog.down = true;
    expect(await hotset()).toEqual({
      ready: [],
      pending: [],
      requiredReadyCount: HOTSET_REQUIRED_READY,
    });
    expect(await prisma.synthesisJob.count()).toBe(0);
  });

  it('skips an unentitled Venue in a prefetch too', async () => {
    const owner = newId();
    const venue = services.catalog.place({ kind: PlaceKind.VENUE, ownerUserId: owner });
    services.billing.scopes.set(owner, NarrationLanguageScope.BASIC);
    const answer = await services.hotset.prefetch({ placeIds: [venue.id], lang: 'ja' }, device());
    expect(answer).toEqual({ queued: [], skipped: [venue.id] });
    expect(await prisma.synthesisJob.count()).toBe(0);
  });
});

describe('prefetch', () => {
  const prefetch = (placeIds: string[], lang = 'ja') =>
    services.hotset.prefetch({ placeIds, lang }, device());

  it('queues the ones it can, at PREFETCH priority behind a tourist’s own tap', async () => {
    const waiting = services.catalog.place({ name: 'Chờ' });
    const { queued, skipped } = await prefetch([waiting.id]);
    expect({ queued, skipped }).toEqual({ queued: [waiting.id], skipped: [] });
    const [job] = await jobsOf(prisma, waiting.id);
    expect(job!.trigger).toBe(SynthesisTrigger.PREFETCH);
    // Lower runs first: an on-demand tap (1) always precedes a prefetch (7).
    expect(job!.priority).toBeGreaterThan(1);
  });

  it('skips a Place already heard, one that is gone, and one that is not live', async () => {
    const heard = services.catalog.place({ name: 'Nghe rồi' });
    services.catalog.place({
      id: heard.id,
      name: 'Nghe rồi',
      localizations: [localizationState('ja', heard.hash)],
    });
    const draft = services.catalog.place({ name: 'Nháp', status: PlaceStatus.DRAFT });
    const unknown = newId();

    const { queued, skipped } = await prefetch([heard.id, draft.id, unknown]);
    expect(queued).toEqual([]);
    expect(skipped).toEqual([heard.id, draft.id, unknown]);
    expect(await prisma.synthesisJob.count()).toBe(0);
  });

  it('queues a Place whose text is ready but whose audio is not', async () => {
    const textOnly = services.catalog.place({ name: 'Chỉ có chữ' });
    services.catalog.place({
      id: textOnly.id,
      name: 'Chỉ có chữ',
      localizations: [
        localizationState('ja', textOnly.hash, { status: AudioStatus.PENDING, hash: null }),
      ],
    });
    expect((await prefetch([textOnly.id])).queued).toEqual([textOnly.id]);
  });

  it('refuses more ids than a prefetch may name, and skips every id for an unserved language', async () => {
    const ids = Array.from({ length: PREFETCH_MAX_PLACES + 1 }, () => newId());
    await expect(prefetch(ids)).rejects.toThrow();
    expect((await prefetch([newId()], 'xx')).skipped).toHaveLength(1);
  });
});
