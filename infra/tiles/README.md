# infra/tiles — map packs

`pnpm tiles:build --area <code>` builds an area's self-hosted map pack ([architecture §6](../../docs/architecture-and-tech-stack.md), [ADR 0023](../../docs/decisions/0023-self-hosted-pmtiles-no-tile-vendor.md)) and uploads it to the media bucket under `maps/<areaCode>/<buildId>/`, where `buildId` is the first 16 hex characters of the whole pack's hash (`pack_sha256`, rdm-spec C-14: every object's path and SHA-256, each style hashed with its prefix written as `{prefix}`). A pack that differs in any file, a glyph or a sprite included, lands in a new folder and registers as a new version; the same pack again is "already registered". It writes the `POST /admin/map-packs` body to `.cache/build/<code>/register.json`, then **registers the pack** (`register.mjs`): it signs in as a staff account holding `map_pack.manage` (`TILES_ADMIN_EMAIL` and `TILES_GATEWAY_URL` from the shell or the gitignored `infra/tiles/.env`; the password asked for in an interactive shell, else `TILES_ADMIN_PASSWORD`), as the `console` client — a `mobile` caller must send an app version, which a minimum version would refuse — sends the body, and signs out. Catalog re-hashes every object; the same pack already registered for the area answers `409 MAP_PACK_ALREADY_REGISTERED`, which the build reports as "already registered". **The gateway and catalog must be running**, seeing the bucket the build uploaded to. **Publishing stays in the console.**

## What it does

1. **The area's box.** For a seeded area it reads `services/catalog/prisma/seed/pilot-*/area.json`. An area an admin created takes `--bbox <w,s,e,n> --area-id <uuid>`. The box is widened by 500 m on every side.
2. **The archive.** `pmtiles extract` cuts the area from the pinned Protomaps daily planet build, from zoom `MIN_ZOOM` to the build's maximum (z15). It fetches only the byte ranges it needs, so it takes seconds and little memory; no service needs to be running.
3. **The glyphs.** For each font stack the style uses, it takes the ten ranges in `MAP_PACK_GLYPH_RANGES` from the pinned `protomaps/basemaps-assets` commit: Latin, Greek, Cyrillic, the Vietnamese block and punctuation. U+1E00–1EFF is among them, which Vietnamese street names need; the build fails without it. Another script's range is left out: the map logs a missing file for it, which is harmless.
4. **The sprites.** It takes both flavours' sprites (`sprites/v4/light` and `sprites/v4/dark`, 1× and 2×) from the same commit; the glyph stacks are the union of the two flavours'.
5. **The styles.** `upload.mjs` generates two, `style.json` (`BASEMAPS_FLAVOR`, light) and `style-dark.json` (`BASEMAPS_DARK_FLAVOR`), from the pinned `@protomaps/basemaps` package, labels in `BASEMAPS_LANG`, with **absolute** URLs under `GCS_PUBLIC_BASE_URL`: `pmtiles://…/map.pmtiles`, the shared glyphs and each flavour's own sprite. The registration body names the dark one as `styleDark`.
   - The web client registers the `pmtiles://` protocol handler and uses the style as it is.
   - The mobile client replaces the `GCS_PUBLIC_BASE_URL` prefix with the pack's local directory at activation.
6. **The budget and the upload.** Over `MAX_MAP_PACK_BYTES` (60 MB, the archive and its assets together) the build stops before uploading. The objects are immutable: `Cache-Control: public, max-age=31536000, immutable`. Storage settings are catalog's own, read from `services/catalog/.env`: `GCS_BUCKET_MEDIA`, `GCS_API_ENDPOINT` (locally, fake-gcs) and `GOOGLE_APPLICATION_CREDENTIALS`.

`--no-upload` stops after step 4, leaving the files in `.cache/build/<code>/`, and registers nothing; so does a build without the credentials, which says what's missing.

Locally, run `pnpm --filter @wayfare/catalog storage:setup` once so the media bucket exists with its CORS rules; the second rule lets a browser make range reads.

## Moving a pin forward

Every input is pinned in `versions.env`. Protomaps removes old daily builds after a while; when `PROTOMAPS_BUILD_URL` answers `404`, pick a newer date from <https://maps.protomaps.com/builds/>. Check its maximum zoom with `.cache/pmtiles-<version>/pmtiles show <url>` and set `MAX_ZOOM` to match. Then rebuild, register and publish. The previous pack is retired, and its objects are deleted 30 days later (`map-packs-prune`).

When `BASEMAPS_VERSION` moves, move `BASEMAPS_ASSETS_COMMIT` with it: the style names the font stacks and sprites that commit provides.

## After a lost bucket

The emulator keeps its objects in a named volume, so `docker compose down` and `up` keep them. `docker compose down -v` does not — and then narration's `audio_assets` and catalog's rows still name files that are gone. To come back:

1. `pnpm --filter @wayfare/catalog storage:setup` — the bucket and its CORS rules.
2. `pnpm tiles:build --area <code>` for every registered pack. The build is deterministic, so the same bytes land on the same `maps/<areaCode>/<buildId>/` paths and the existing rows stay valid; nothing is re-registered. Register a new pack only if a pin in `versions.env` has moved since. A pack registered before `pack_sha256` named its folder by the archive's hash alone, so its rebuild lands in a new folder: register and publish that one instead.
3. `pnpm recover:narration` — retries the jobs that failed while the bucket was gone, and regenerates the Places whose audio objects went with it.

Photos are not recoverable: the seed commits none, so whatever a walk uploaded is gone for good. Delete the Places that hold them, or replace their photos through the console.

## Licences and attribution

- **Map data:** © OpenStreetMap contributors, under the [ODbL](https://opendatacommons.org/licenses/odbl/), as processed by [Protomaps](https://protomaps.com). The style's source `attribution` carries both credits, and every client shows it.
- **The style:** generated by `@protomaps/basemaps`, BSD-3-Clause.
- **The glyphs and sprites:** from `protomaps/basemaps-assets`. The Noto fonts are under the SIL Open Font License; the sprites derive from the MIT-licensed `tangrams/icons`.
- Nothing here is committed: `.cache/` is ignored.
