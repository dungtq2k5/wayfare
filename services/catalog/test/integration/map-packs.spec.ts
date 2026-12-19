// Map pack registration and publication (api-endpoints-plan §3.6, rdm-spec C-14): every object
// under its build's prefix and re-hashed from the bucket, the version the server's, and one
// published pack per area. The server never parses PMTiles, so the objects are arbitrary bytes.
import { createHash, randomBytes } from 'node:crypto';
import {
  AUDIT_RECORD,
  AuditAction,
  MAP_PACK_PREFIX_TOKEN,
  MAX_MAP_PACK_BYTES,
  mapPackSha256,
  MapPackStatus,
  newId,
} from '@wayfare/contracts';
import { mapPackStatusProto } from '@wayfare/contracts/grpc';
import type { catalogGrpc } from '@wayfare/contracts/grpc';
import { buildAccountContext } from '@wayfare/nest-common/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { testConfig, testPrisma, truncateAll } from '../setup/database';
import { device, errorOf, outboxPayloads, taxonomy } from '../setup/fixtures';
import { catalogServices } from '../setup/services';

const prisma = testPrisma();
let services: ReturnType<typeof catalogServices>;
let tax: Awaited<ReturnType<typeof taxonomy>>;
const admin = () => buildAccountContext({ permissions: ['map_pack.manage'] });

beforeEach(async () => {
  await truncateAll(prisma);
  services = catalogServices(prisma);
  tax = await taxonomy(prisma);
});
afterAll(() => prisma.$disconnect());

const sha = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

/** A style naming its own glyphs, as the tiles build writes them: 13 bytes plus its prefix. */
const STYLE = `{"glyphs":"${MAP_PACK_PREFIX_TOKEN}"}`;

/**
 * A build uploaded under its prefix, the id taken from its pack hash as the tiles build does: an
 * archive, a style (and a dark one), and two glyph files.
 */
async function uploadBuild(
  options: { dark?: boolean; archive?: Buffer; glyph?: Buffer } = {},
  areaCode = tax.area.code,
) {
  const archive = options.archive ?? randomBytes(40_000);
  const relative: [string, Buffer | string][] = [
    ['map.pmtiles', archive],
    ['style.json', STYLE],
    ['fonts/Noto_Sans_Regular/0-255.pbf', options.glyph ?? randomBytes(3_000)],
    ['fonts/Noto_Sans_Regular/7680-7935.pbf', randomBytes(2_000)],
    ...(options.dark === true ? [['style-dark.json', '{"name":"dark"}'] as [string, string]] : []),
  ];
  // A style's line hashes its token form; the token is replaced once the prefix is known.
  const packSha = mapPackSha256(
    '',
    relative.map(([path, data]) => ({ path, sha256: sha(data) })),
    sha,
  );
  const prefix = `maps/${areaCode}/${packSha.slice(0, 16)}/`;
  const files = relative.map(([path, data]): [string, Buffer] => [
    `${prefix}${path}`,
    Buffer.from(typeof data === 'string' ? data.replaceAll(MAP_PACK_PREFIX_TOKEN, prefix) : data),
  ]);
  for (const [path, data] of files) {
    await services.storage.upload(path, data, {
      contentType: 'application/octet-stream',
      cacheControl: 'public, max-age=31536000, immutable',
    });
  }
  const [pmtiles, style, ...rest] = files.map(([path, data]) => ({
    path,
    sha256: sha(data),
    bytes: String(data.length),
  }));
  const styleDark = rest.find((object) => object.path.endsWith('style-dark.json'));
  const request: catalogGrpc.RegisterMapPackRequest = {
    areaId: tax.area.id,
    pmtiles,
    style,
    ...(styleDark === undefined ? {} : { styleDark }),
    assets: rest.filter((object) => object !== styleDark),
    source: 'protomaps-20260915',
    sourceDate: '2026-09-15',
    minZoom: 10,
    maxZoom: 15,
    buildTool: 'pmtiles 1.28.0',
  };
  return { request, prefix, archive, styleBytes: 13 + prefix.length };
}

const register = (request: catalogGrpc.RegisterMapPackRequest) =>
  services.mapPacks.registerMapPack(request, admin());
const publish = (mapPackId: string) => services.mapPacks.publishMapPack({ mapPackId }, admin());

describe('registering a map pack', () => {
  it('re-hashes every object, assigns the next version and audits it', async () => {
    const { request, styleBytes } = await uploadBuild();
    const { mapPack } = await register(request);
    expect(mapPack).toMatchObject({
      areaId: tax.area.id,
      version: 1,
      status: mapPackStatusProto.toProto(MapPackStatus.BUILDING),
      pmtiles: request.pmtiles,
      assets: request.assets,
      minZoom: 10,
      maxZoom: 15,
    });
    expect(Number(mapPack!.totalBytes)).toBe(40_000 + styleBytes + 3_000 + 2_000);
    const row = await prisma.mapPack.findUniqueOrThrow({ where: { id: mapPack!.id } });
    expect(row.packSha256.slice(0, 16)).toBe(request.pmtiles!.path.split('/')[2]);
    const again = await register((await uploadBuild()).request);
    expect(again.mapPack!.version).toBe(2);
    const audits = (await outboxPayloads(prisma, AUDIT_RECORD.subject)).filter(
      (row) => row.action === AuditAction.MAP_PACK_REGISTERED,
    );
    expect(audits[0]).toMatchObject({
      resource: { type: 'MAP_PACK', id: mapPack!.id },
      metadata: { after: { areaId: tax.area.id, version: 1, pmtilesBytes: 40_000 } },
    });
  });

  it('keeps a dark style among the pack’s objects, and a pack without one light only', async () => {
    const light = await uploadBuild();
    expect((await register(light.request)).mapPack!.styleDark).toBeUndefined();

    const build = await uploadBuild({ dark: true });
    const styleDark = build.request.styleDark!;
    const { mapPack } = await register(build.request);
    expect(mapPack!.styleDark).toEqual(styleDark);
    expect(Number(mapPack!.totalBytes)).toBe(40_000 + build.styleBytes + 15 + 3_000 + 2_000);
    const row = await prisma.mapPack.findUniqueOrThrow({ where: { id: mapPack!.id } });
    expect(row.darkStyleObjectPath).toBe(styleDark.path);

    const elsewhere = { ...styleDark, path: styleDark.path.replace(build.prefix, 'maps/x/y/') };
    expect(await errorOf(register({ ...build.request, styleDark: elsewhere }))).toEqual({
      code: 'VALIDATION_FAILED',
      details: { issues: [{ path: '/styleDark/path', code: 'outside_build_prefix' }] },
    });
  });

  it('registers a pack once per area until it is retired, whoever sends it again', async () => {
    const { request } = await uploadBuild();
    const { mapPack: first } = await register(request);
    expect(await errorOf(register(request))).toEqual({
      code: 'MAP_PACK_ALREADY_REGISTERED',
      details: { mapPackId: first!.id },
    });
    await publish(first!.id);
    expect((await errorOf(register(request)))?.code).toBe('MAP_PACK_ALREADY_REGISTERED');

    // Retired by a newer pack, the same pack may come back as a new version.
    const { mapPack: newer } = await register((await uploadBuild()).request);
    await publish(newer!.id);
    expect((await register(request)).mapPack!.version).toBe(3);
  });

  it('registers a glyph-only change as a new pack, under its own build id', async () => {
    const archive = randomBytes(40_000);
    const first = await uploadBuild({ archive });
    const { mapPack } = await register(first.request);
    const second = await uploadBuild({ archive });
    expect(second.prefix).not.toBe(first.prefix);
    expect((await register(second.request)).mapPack!.version).toBe(mapPack!.version + 1);
  });

  it('refuses a build id that is not its pack’s hash, after checking every object', async () => {
    const { request } = await uploadBuild();
    // A glyph swapped under the same prefix: every object is as listed, but the id is stale.
    const glyph = randomBytes(3_000);
    const asset = request.assets[0]!;
    await services.storage.upload(asset.path, glyph, {
      contentType: 'application/octet-stream',
      cacheControl: 'no-store',
    });
    const swapped = { ...asset, sha256: sha(glyph) };
    expect(
      await errorOf(register({ ...request, assets: [swapped, ...request.assets.slice(1)] })),
    ).toEqual({
      code: 'VALIDATION_FAILED',
      details: { issues: [{ path: '/pmtiles/path', code: 'build_id_not_the_pack_hash' }] },
    });
  });

  it('refuses a changed or missing object, a path outside the build, and an oversize pack', async () => {
    const { request, prefix } = await uploadBuild();
    await services.storage.upload(request.pmtiles!.path, randomBytes(40_000), {
      contentType: 'application/octet-stream',
      cacheControl: 'no-store',
    });
    expect(await errorOf(register(request))).toEqual({
      code: 'MAP_PACK_HASH_MISMATCH',
      details: { path: request.pmtiles!.path },
    });

    const build = await uploadBuild();
    const fresh = build.request;
    const missing = { ...fresh.assets[0]!, path: `${build.prefix}sprites/v4/light.png` };
    expect(await errorOf(register({ ...fresh, assets: [...fresh.assets, missing] }))).toEqual({
      code: 'MAP_PACK_OBJECT_MISSING',
      details: { path: missing.path },
    });

    const elsewhere = { ...fresh.style!, path: `photos/${prefix.split('/')[2]!}/style.json` };
    expect(await errorOf(register({ ...fresh, style: elsewhere }))).toEqual({
      code: 'VALIDATION_FAILED',
      details: { issues: [{ path: '/style/path', code: 'outside_build_prefix' }] },
    });
    const otherArea = {
      ...fresh.style!,
      path: fresh.style!.path.replace(tax.area.code, 'hcmc-other'),
    };
    expect((await errorOf(register({ ...fresh, style: otherArea }))).code).toBe(
      'VALIDATION_FAILED',
    );

    const heavy = { ...fresh.pmtiles!, bytes: String(MAX_MAP_PACK_BYTES) };
    expect(await errorOf(register({ ...fresh, pmtiles: heavy }))).toEqual({
      code: 'MAP_PACK_TOO_LARGE',
      details: {
        bytes: MAX_MAP_PACK_BYTES + build.styleBytes + 3_000 + 2_000,
        maxBytes: MAX_MAP_PACK_BYTES,
      },
    });
    expect((await errorOf(register({ ...fresh, maxZoom: 9 }))).code).toBe('VALIDATION_FAILED');
    expect(await prisma.mapPack.count()).toBe(0);
  });
});

describe('the map pack list', () => {
  it('lists every area’s packs, or one area’s, and refuses a build for an unknown area', async () => {
    const { request } = await uploadBuild();
    const { mapPack } = await register(request);
    const list = (areaId?: string) =>
      services.mapPacks
        .listMapPacks({ ...(areaId === undefined ? {} : { areaId }) }, admin())
        .then((answer) => answer.mapPacks.map((pack) => pack.id));
    expect(await list()).toEqual([mapPack!.id]);
    expect(await list(tax.area.id)).toEqual([mapPack!.id]);
    expect(await list(newId())).toEqual([]);
    expect(await errorOf(register({ ...request, areaId: newId() }))).toEqual({
      code: 'RESOURCE_NOT_FOUND',
      details: { resource: 'AREA' },
    });
  });
});

describe('publishing a map pack', () => {
  it('publishes, retires the previous one, and shows the live pack on /areas', async () => {
    const first = (await register((await uploadBuild()).request)).mapPack!;
    expect(
      (await services.queries.listAreas({}, device())).areas.find((a) => a.id === tax.area.id)!
        .mapPack,
    ).toBeUndefined();
    const { mapPack } = await publish(first.id);
    expect(mapPack!.status).toBe(mapPackStatusProto.toProto(MapPackStatus.PUBLISHED));
    expect(await publish(first.id)).toEqual({ mapPack });

    const second = (await register((await uploadBuild()).request)).mapPack!;
    await publish(second.id);
    const rows = await prisma.mapPack.findMany({ orderBy: { version: 'asc' } });
    expect(rows.map((row) => row.status)).toEqual([MapPackStatus.RETIRED, MapPackStatus.PUBLISHED]);
    expect(rows[0]!.retiredAt).not.toBeNull();
    expect((await errorOf(publish(first.id))).code).toBe('INVALID_STATE');

    const area = (await services.queries.listAreas({}, device())).areas.find(
      (a) => a.id === tax.area.id,
    )!;
    // The published pack's styles as public URLs, for a web map (the console's picker).
    const base = testConfig().get('GCS_PUBLIC_BASE_URL', { infer: true });
    expect(area.mapPack).toEqual({
      version: 2,
      bytes: second.totalBytes,
      styleUrl: `${base}/${second.style!.path}`,
      ...(second.styleDark == null ? {} : { styleDarkUrl: `${base}/${second.styleDark.path}` }),
    });
    const audits = (await outboxPayloads(prisma, AUDIT_RECORD.subject)).filter(
      (row) => row.action === AuditAction.MAP_PACK_PUBLISHED,
    );
    expect(audits.map((row) => row.metadata)).toEqual([
      { before: { previousVersion: null }, after: { version: 1 } },
      { before: { previousVersion: 1 }, after: { version: 2 } },
    ]);
  });
});
