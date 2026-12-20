import { z } from 'zod';
import { MAX_OBJECT_PATH_LENGTH } from '../limits/objects';
import { zUuidV7 } from '../common/ids';
import { zServedLanguage } from '../common/languages';
import { zSha256Hex } from '../events/event-definition';
import { MapPackStatus } from './enums';
import { zDatasetVersion, zPlaceSummary } from './sync';
import { zInstant } from '../common/time';

/** The most a map pack may weigh, the archive and its assets together (architecture §6). */
export const MAX_MAP_PACK_BYTES = 60_000_000;

/**
 * The glyph files a map pack carries with real glyphs, per font stack (architecture §6): the
 * scripts a name in Vietnam plausibly carries. Latin, Latin Extended A and B, Greek and Coptic,
 * Cyrillic and its supplement, Latin Extended Additional (without U+1E00–1EFF Vietnamese names lose
 * letters), Greek Extended and general punctuation. Each file holds 256 code points. Another
 * script's range is left out: the map logs a missing file for it, harmless, and the pack stays
 * small (every range would be 768 files a pack, most of them empty).
 */
export const MAP_PACK_GLYPH_RANGES = [
  '0-255',
  '256-511',
  '512-767',
  '768-1023',
  '1024-1279',
  '1280-1535',
  '7680-7935',
  '7936-8191',
  '8192-8447',
  '8448-8703',
] as const;

/** Where a pack's objects live in the media bucket (rdm-spec C-14): `maps/<areaCode>/<buildId>/`. */
export const mapPackPrefix = (areaCode: string, buildId: string) => `maps/${areaCode}/${buildId}/`;

/** A build's id: the first 16 hex characters of its `pack_sha256` (rdm-spec C-14). */
export const mapPackBuildId = (packSha256: string) => packSha256.slice(0, 16);

/** What a style's `pack_sha256` line hashes in place of its build's own prefix (rdm-spec C-14). */
export const MAP_PACK_PREFIX_TOKEN = '{prefix}';

/**
 * A pack's `pack_sha256` (rdm-spec C-14): `sha256` over one line per object, `<path under the
 * prefix> <sha256>\n`, sorted by path (code units), the archive, the styles and every asset. A
 * style's sha256 is its text's with the prefix written as `MAP_PACK_PREFIX_TOKEN`; the caller
 * passes that one. The hash function is the caller's, so contracts imports no crypto.
 */
export function mapPackSha256(
  prefix: string,
  objects: readonly { path: string; sha256: string }[],
  sha256: (text: string) => string,
): string {
  const lines = objects.map((object) => {
    if (!object.path.startsWith(prefix)) throw new Error(`${object.path} is outside ${prefix}`);
    return `${object.path.slice(prefix.length)} ${object.sha256}\n`;
  });
  return sha256(lines.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(''));
}

/**
 * An object path in the media bucket: relative, with no empty, `.` or `..` segment. A space and
 * an `@` are allowed: glyph folders are named by their font stack (`fonts/Noto Sans Regular/…`)
 * and high-density sprites by their scale (`sprites/v4/light@2x.png`).
 */
const zObjectPath = z
  .string()
  .min(1)
  .max(MAX_OBJECT_PATH_LENGTH)
  .regex(/^[A-Za-z0-9._\-/ @]+$/)
  .refine((path) => path.split('/').every((part) => part !== '' && part !== '.' && part !== '..'), {
    message: 'Expected a relative path',
  });

/** One uploaded object of a map pack, as the build claims it; the server re-hashes it. */
export const zMapPackObject = z
  .object({ path: zObjectPath, sha256: zSha256Hex, bytes: z.number().int().min(1) })
  .strict();
/** One map pack object. */
export type MapPackObject = z.output<typeof zMapPackObject>;

/** `POST /admin/map-packs` body (api-endpoints-plan §3.6): every object with its hash. */
export const zRegisterMapPackInput = z
  .object({
    areaId: zUuidV7,
    pmtiles: zMapPackObject,
    style: zMapPackObject,
    /** The dark flavour's style; absent for a pack built before there was one (light only). */
    styleDark: zMapPackObject.optional(),
    assets: z.array(zMapPackObject).max(500),
    source: z.string().trim().min(1).max(64),
    sourceDate: z.iso.date(),
    minZoom: z.number().int().min(0).max(22),
    maxZoom: z.number().int().min(0).max(22),
    buildTool: z.string().trim().min(1).max(64),
  })
  .strict()
  .refine((input) => input.maxZoom >= input.minZoom, {
    path: ['maxZoom'],
    message: 'maxZoom is below minZoom',
  });
/** A validated registration. */
export type RegisterMapPackInput = z.output<typeof zRegisterMapPackInput>;

/** A map pack as the console lists it. */
export const zMapPack = z
  .object({
    id: zUuidV7,
    areaId: zUuidV7,
    version: z.number().int().min(1),
    status: z.enum(MapPackStatus),
    pmtiles: zMapPackObject,
    style: zMapPackObject,
    styleDark: zMapPackObject.nullable(),
    assets: z.array(zMapPackObject),
    totalBytes: z.number().int().min(0),
    source: z.string(),
    sourceDate: z.iso.date(),
    minZoom: z.number().int(),
    maxZoom: z.number().int(),
    buildTool: z.string(),
    publishedAt: zInstant.nullable(),
    retiredAt: zInstant.nullable(),
    createdAt: zInstant,
    createdById: zUuidV7,
    /** Who registered it; `name` is `null` unless the caller may see names (api §0's rule). */
    createdBy: z.object({ id: zUuidV7, name: z.string().nullable() }).strict(),
  })
  .strict();
/** A console map pack. */
export type MapPack = z.output<typeof zMapPack>;

/** One downloadable object of an offline pack: its bucket path, its public URL, and its check. */
export const zOfflineAsset = z
  .object({
    path: z.string().min(1),
    url: z.url(),
    sha256: zSha256Hex,
    bytes: z.number().int().min(1),
  })
  .strict();
/** One offline asset. */
export type OfflineAsset = z.output<typeof zOfflineAsset>;

/** A Place's narration in the pack's language. */
export const zOfflineAudio = zOfflineAsset.extend({ placeId: zUuidV7 }).strict();
/** One offline narration. */
export type OfflineAudio = z.output<typeof zOfflineAudio>;

/** The published map pack as a device downloads it. */
export const zOfflineMapPack = z
  .object({
    version: z.number().int().min(1),
    pmtiles: zOfflineAsset,
    style: zOfflineAsset,
    /** The dark flavour's style, or null for a pack published before there was one. */
    styleDark: zOfflineAsset.nullable(),
    assets: z.array(zOfflineAsset),
  })
  .strict();
/** An offline map pack. */
export type OfflineMapPack = z.output<typeof zOfflineMapPack>;

/**
 * `GET /offline/areas/:areaId/manifest` (api-endpoints-plan §2.4): every asset with its `sha256`,
 * verified before activation. `datasetVersion` is delta sync's cap.
 */
export const zOfflineManifest = z
  .object({
    areaId: zUuidV7,
    lang: zServedLanguage,
    datasetVersion: zDatasetVersion,
    mapPack: zOfflineMapPack.nullable(),
    places: zOfflineAsset,
    photos: z.array(zOfflineAsset),
    audio: z.array(zOfflineAudio),
    totalBytes: z.number().int().min(0),
  })
  .strict();
/** An offline manifest. */
export type OfflineManifest = z.output<typeof zOfflineManifest>;

/**
 * `GET /offline/areas/:areaId/manifest/diff` (api-endpoints-plan §2.4): delta sync since
 * `fromDatasetVersion` with its assets, a new snapshot, and the map pack only when it changed.
 * `drop` names the paths of the replaced pack; a device drops what it holds for `removedPlaceIds`.
 */
export const zOfflineManifestDiff = z
  .object({
    areaId: zUuidV7,
    lang: zServedLanguage,
    fromDatasetVersion: zDatasetVersion,
    datasetVersion: zDatasetVersion,
    changedPlaceIds: z.array(zUuidV7),
    removedPlaceIds: z.array(zUuidV7),
    places: zOfflineAsset,
    photos: z.array(zOfflineAsset),
    audio: z.array(zOfflineAudio),
    mapPack: zOfflineMapPack.nullable(),
    drop: z.array(z.string().min(1)),
    totalBytes: z.number().int().min(0),
  })
  .strict();
/** An offline manifest diff. */
export type OfflineManifestDiff = z.output<typeof zOfflineManifestDiff>;

/** A saved Place, as the favourites list shows it (api-endpoints-plan §2.3). */
export const zFavorite = z
  .object({
    placeId: zUuidV7,
    savedAt: zInstant,
    place: zPlaceSummary.omit({ distanceM: true, walkingEtaMinutes: true, sponsored: true }),
  })
  .strict();
/** A favourite. */
export type Favorite = z.output<typeof zFavorite>;
