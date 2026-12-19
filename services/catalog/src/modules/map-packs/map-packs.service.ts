import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_RECORD,
  AuditAction,
  AuditActorType,
  AuditResourceType,
  dateOf,
  mapPackBuildId,
  mapPackPrefix,
  mapPackSha256,
  MAP_PACK_PREFIX_TOKEN,
  MapPackStatus,
  MAX_MAP_PACK_BYTES,
  newId,
  zRegisterMapPackInput,
  zUuidV7,
} from '@wayfare/contracts';
import type { MapPackObject, RegisterMapPackInput } from '@wayfare/contracts';
import type { catalogGrpc } from '@wayfare/contracts/grpc';
import {
  OutboxService,
  parseRpcRequest,
  requireAccountContext,
  rpcError,
} from '@wayfare/nest-common';
import type { AccountContext, RequestContext } from '@wayfare/nest-common';
import { STORAGE_PROVIDER } from '@wayfare/nest-common/storage';
import type { StorageProvider } from '@wayfare/nest-common/storage';
import { z } from 'zod';
import { taxonomyAuditRecord } from '../places/domain/place-audit';
import { PrismaService } from '../prisma/prisma.service';
import type { CatalogTx } from '../sync/sync.service';
import type { MapPackAssets } from './domain/map-pack-objects';
import { packBytes } from './domain/map-pack-objects';
import { toMapPack } from './map-pack.mapper';

const listFields = z.object({ areaId: zUuidV7.optional() });
const packIdField = z.object({ mapPackId: zUuidV7 });

/** How many objects are re-hashed at once. */
const REHASH_CONCURRENCY = 4;

/** A build id as a pack's paths carry it: `maps/<areaCode>/<buildId>/`. */
const BUILD_ID_IN_PATH = /^maps\/[^/]+\/([0-9a-f]{16})\//;

const sha256Hex = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** An object's SHA-256 and length, read as a stream. */
async function hashOf(storage: StorageProvider, path: string): Promise<MapPackObject> {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of storage.read(path)) {
    const buffer = chunk as Buffer;
    hash.update(buffer);
    bytes += buffer.length;
  }
  return { path, sha256: hash.digest('hex'), bytes };
}

/**
 * The map packs (rdm-spec C-14, api-endpoints-plan §3.6). A registration is trusted for nothing:
 * every object must lie under its build's prefix and is re-hashed from the bucket; the version is
 * the server's. Publishing retires the area's previous pack in the same transaction.
 */
@Injectable()
export class MapPacksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async listMapPacks(
    request: catalogGrpc.ListMapPacksRequest,
    context: RequestContext,
  ): Promise<catalogGrpc.ListMapPacksResponse> {
    requireAccountContext(context);
    const { areaId } = parseRpcRequest(listFields, { areaId: request.areaId ?? undefined });
    const rows = await this.prisma.mapPack.findMany({
      where: areaId === undefined ? {} : { areaId },
      orderBy: [{ areaId: 'asc' }, { version: 'desc' }],
    });
    return { mapPacks: rows.map(toMapPack) };
  }

  async registerMapPack(
    request: catalogGrpc.RegisterMapPackRequest,
    context: RequestContext,
  ): Promise<catalogGrpc.RegisterMapPackResponse> {
    const actor = requireAccountContext(context);
    const object = (value: catalogGrpc.MapPackObject | undefined) =>
      value === undefined ? undefined : { ...value, bytes: Number(value.bytes) };
    const input = parseRpcRequest(zRegisterMapPackInput, {
      areaId: request.areaId,
      pmtiles: object(request.pmtiles),
      style: object(request.style),
      styleDark: object(request.styleDark ?? undefined),
      assets: request.assets.map(object),
      source: request.source,
      sourceDate: request.sourceDate,
      minZoom: request.minZoom,
      maxZoom: request.maxZoom,
      buildTool: request.buildTool,
    });
    const area = await this.prisma.area.findUnique({
      where: { id: input.areaId },
      select: { code: true },
    });
    if (area === null) throw rpcError('RESOURCE_NOT_FOUND', { resource: AuditResourceType.AREA });

    // The build id the paths claim; the pack's own hash must name the same one (below).
    const buildId = BUILD_ID_IN_PATH.exec(input.pmtiles.path)?.[1] ?? '';
    const prefix = mapPackPrefix(area.code, buildId);
    const claimed: [string, MapPackObject][] = [
      ['/pmtiles/path', input.pmtiles],
      ['/style/path', input.style],
      ...(input.styleDark === undefined
        ? []
        : [['/styleDark/path', input.styleDark] as [string, MapPackObject]]),
      ...input.assets.map((asset, index): [string, MapPackObject] => [
        `/assets/${index}/path`,
        asset,
      ]),
    ];
    const outside = claimed.filter(([, item]) => !item.path.startsWith(prefix));
    if (outside.length > 0) {
      throw rpcError('VALIDATION_FAILED', {
        issues: outside.map(([path]) => ({ path, code: 'outside_build_prefix' })),
      });
    }
    const claimedBytes = packBytes(claimed.map(([, item]) => item));
    if (claimedBytes > MAX_MAP_PACK_BYTES) {
      throw rpcError('MAP_PACK_TOO_LARGE', { bytes: claimedBytes, maxBytes: MAX_MAP_PACK_BYTES });
    }
    // The styles first, two small reads: their token forms go into the pack's hash, which names
    // the build and finds a duplicate before every other object is read again.
    const styles = input.styleDark === undefined ? [input.style] : [input.style, input.styleDark];
    const tokenSha = new Map<string, string>();
    for (const style of styles) tokenSha.set(style.path, await this.styleTokenSha(style, prefix));
    const packSha256 = mapPackSha256(
      prefix,
      claimed.map(([, item]) => ({
        path: item.path,
        sha256: tokenSha.get(item.path) ?? item.sha256,
      })),
      sha256Hex,
    );
    const sameBuild = mapPackBuildId(packSha256) === buildId;
    if (sameBuild) await this.refuseRegistered(this.prisma, input.areaId, packSha256);
    await this.rehash(claimed.map(([, item]) => item).filter((item) => !tokenSha.has(item.path)));
    if (!sameBuild) {
      throw rpcError('VALIDATION_FAILED', {
        issues: [{ path: '/pmtiles/path', code: 'build_id_not_the_pack_hash' }],
      });
    }

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`catalog:map-packs:${input.areaId}`}))`;
      await this.refuseRegistered(tx, input.areaId, packSha256);
      const latest = await tx.mapPack.aggregate({
        where: { areaId: input.areaId },
        _max: { version: true },
      });
      const version = (latest._max.version ?? 0) + 1;
      const created = await tx.mapPack.create({
        data: { ...this.columns(input, version, actor.userId), packSha256 },
      });
      await this.audit(tx, actor, AuditAction.MAP_PACK_REGISTERED, created.id, {
        after: {
          areaId: input.areaId,
          version,
          pmtilesBytes: input.pmtiles.bytes,
          buildTool: input.buildTool,
        },
      });
      return created;
    });
    return { mapPack: toMapPack(row) };
  }

  async publishMapPack(
    request: catalogGrpc.PublishMapPackRequest,
    context: RequestContext,
  ): Promise<catalogGrpc.PublishMapPackResponse> {
    const actor = requireAccountContext(context);
    const { mapPackId } = parseRpcRequest(packIdField, request);
    const row = await this.prisma.$transaction(async (tx) => {
      const [pack] = await tx.$queryRaw<{ area_id: string; status: string }[]>`
        SELECT area_id, status FROM map_packs WHERE id = ${mapPackId}::uuid FOR UPDATE`;
      if (pack === undefined) {
        throw rpcError('RESOURCE_NOT_FOUND', { resource: AuditResourceType.MAP_PACK });
      }
      if (pack.status === String(MapPackStatus.PUBLISHED)) {
        return tx.mapPack.findUniqueOrThrow({ where: { id: mapPackId } });
      }
      if (pack.status !== String(MapPackStatus.BUILDING)) {
        throw rpcError('INVALID_STATE', { status: pack.status });
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`catalog:map-packs:${pack.area_id}`}))`;
      const now = new Date();
      const previous = await tx.mapPack.findFirst({
        where: { areaId: pack.area_id, status: MapPackStatus.PUBLISHED },
        select: { id: true, version: true },
      });
      if (previous !== null) {
        await tx.mapPack.update({
          where: { id: previous.id },
          data: { status: MapPackStatus.RETIRED, retiredAt: now },
        });
      }
      const published = await tx.mapPack.update({
        where: { id: mapPackId },
        data: { status: MapPackStatus.PUBLISHED, publishedAt: now },
      });
      await this.audit(tx, actor, AuditAction.MAP_PACK_PUBLISHED, mapPackId, {
        before: { previousVersion: previous?.version ?? null },
        after: { version: published.version },
      });
      return published;
    });
    return { mapPack: toMapPack(row) };
  }

  /**
   * A style checked like any object, then hashed as `pack_sha256` takes it: its text with the
   * build's prefix written as the token (rdm-spec C-14). A style is small JSON, read whole.
   */
  private async styleTokenSha(style: MapPackObject, prefix: string): Promise<string> {
    if ((await this.storage.stat(style.path)) === null) {
      throw rpcError('MAP_PACK_OBJECT_MISSING', { path: style.path });
    }
    const chunks: Buffer[] = [];
    for await (const chunk of this.storage.read(style.path)) chunks.push(chunk as Buffer);
    const data = Buffer.concat(chunks);
    if (sha256Hex(data) !== style.sha256 || data.length !== style.bytes) {
      throw rpcError('MAP_PACK_HASH_MISMATCH', { path: style.path });
    }
    return sha256Hex(data.toString('utf8').replaceAll(prefix, MAP_PACK_PREFIX_TOKEN));
  }

  /** Re-hashes every object from the bucket; the first missing or different one is refused. */
  private async rehash(objects: readonly MapPackObject[]): Promise<void> {
    const queue = [...objects];
    const worker = async (): Promise<void> => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
        if ((await this.storage.stat(next.path)) === null) {
          throw rpcError('MAP_PACK_OBJECT_MISSING', { path: next.path });
        }
        const actual = await hashOf(this.storage, next.path);
        if (actual.sha256 !== next.sha256 || actual.bytes !== next.bytes) {
          throw rpcError('MAP_PACK_HASH_MISMATCH', { path: next.path });
        }
      }
    };
    await Promise.all(Array.from({ length: REHASH_CONCURRENCY }, worker));
  }

  private columns(input: RegisterMapPackInput, version: number, createdById: string) {
    const assets: MapPackAssets = {
      style: input.style,
      ...(input.styleDark === undefined ? {} : { styleDark: input.styleDark }),
      files: input.assets,
    };
    return {
      id: newId(),
      areaId: input.areaId,
      version,
      status: MapPackStatus.BUILDING,
      pmtilesObjectPath: input.pmtiles.path,
      pmtilesSha256: input.pmtiles.sha256,
      pmtilesBytes: BigInt(input.pmtiles.bytes),
      styleObjectPath: input.style.path,
      darkStyleObjectPath: input.styleDark?.path ?? null,
      assets: assets as unknown as object,
      source: input.source,
      sourceDate: dateOf(input.sourceDate),
      minZoom: input.minZoom,
      maxZoom: input.maxZoom,
      buildTool: input.buildTool,
      createdById,
    };
  }

  private async audit(
    tx: CatalogTx,
    actor: AccountContext,
    action: AuditAction,
    mapPackId: string,
    metadata: { before?: Record<string, unknown>; after?: Record<string, unknown> },
  ): Promise<void> {
    await this.outbox.add(
      tx,
      AUDIT_RECORD,
      taxonomyAuditRecord({
        actor: { type: AuditActorType.USER, userId: actor.userId },
        action,
        resource: AuditResourceType.MAP_PACK,
        resourceId: mapPackId,
        metadata,
        origin: actor.origin,
        now: new Date(),
      }),
    );
  }

  /**
   * One pack per content in an area, whatever registers it — the build, the console or a hand-made
   * call: the same `pack_sha256` already registered and not retired is
   * `MAP_PACK_ALREADY_REGISTERED`. A glyph-, sprite- or style-only change is a new pack.
   */
  private async refuseRegistered(
    db: Pick<CatalogTx, 'mapPack'>,
    areaId: string,
    packSha256: string,
  ): Promise<void> {
    const existing = await db.mapPack.findFirst({
      where: { areaId, packSha256, status: { not: MapPackStatus.RETIRED } },
      select: { id: true },
    });
    if (existing !== null) {
      throw rpcError('MAP_PACK_ALREADY_REGISTERED', { mapPackId: existing.id });
    }
  }
}
