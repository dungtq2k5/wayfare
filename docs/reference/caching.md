# Caching

What is cached, where, keyed how, and what makes it go away. An **axis**, not a flow: every flow touches this and none of them owns it.

The decisions are ADRs [0021](../decisions/0021-one-redis-four-roles.md) (one Redis, four roles, `noeviction`), [0033](../decisions/0033-translation-and-tts-behind-provider-interfaces.md) (cached audio survives a provider outage) and [0040](../decisions/0040-catalog-holds-the-localization-read-model.md) (catalog's copy of localizations is a read model, not a cache). The wire rules, `ETag` and `Cache-Control`, are api-endpoints-plan §0.7.

**The rule everything here follows:** a cache holds nothing that is the only copy. Every value can be rebuilt from Postgres, object storage or Stripe, so losing Redis loses time, never data. The one exception in Redis is a queue's in-flight work, which is not a cache (ADR 0019).

**There is no cache helper.** Each cache below is a hand-written read, then a write with an expiry, in the service that owns the value.

---

## 1. Redis

Every Redis client a request reads through fails fast (no offline queue, one retry), so a dead Redis is an error within milliseconds, never a hang. BullMQ's connections and the gateway's socket.io adapter keep retrying instead.

### Read caches

| Key | Holds | Lives | Goes away by | Redis down |
| :---- | :---- | :---- | :---- | :---- |
| `offline:manifest:<areaId>:<lang>:<cap>:<packVersion>` | An area's whole offline manifest (catalog) | 1 hour | Its key changing: a new sync cap or a newly published map pack. Never deleted | Recomputed: fails open |
| `narration:voices:<provider>:<voice languageCode>` | A provider's voice list (narration) | 6 hours | Expiry only. A provider failure is never cached | Asks the provider: fails open |
| `billing:invoices:<stripeCustomerId>` | An owner's invoice list from Stripe (billing) | 5 minutes | Expiry only | Asks Stripe: fails open |

### Revocation

The gateway checks every account token against two keys identity keeps, in one read per request (`packages/nest-common/src/auth/redis-keys.ts`).

| Key | Holds | Lives | Written by |
| :---- | :---- | :---- | :---- |
| `identity:token-cutoff:<userId>` | The instant before which that account's tokens are refused | An access token's life plus a minute | identity, when a session is revoked; and the gateway, filling a miss from identity |
| `identity:revoked-family:<familyId>` | A mark that this refresh-token family was signed out | An access token's life | identity |

- **The cutoff can only rise.** Both writers go through one script that keeps the larger value, so a slow fill can never undo a revocation.
- **A missing cutoff is looked up** from identity, with a 500 ms deadline. A missing family mark means "not revoked".
- **Fails closed.** If Redis can't answer, or a cutoff missing from it can't be filled from identity within 500 ms, an account route answers `503`, never a pass. A public route runs the same check on any account token it is sent, and on failure treats the caller as anonymous. Device tokens are not checked.
- **Permissions are not cached anywhere.** They travel inside the access token, and a role change raises the account's cutoff, which retires the old token.

### Short-lived state, not caches

| Key | Holds | Lives | Redis down |
| :---- | :---- | :---- | :---- |
| `idem:<method> <route>:<caller>:<Idempotency-Key>` | The first answer to an idempotent request (2xx and 4xx only), and a 60-second lock while it runs | 24 hours | Fails open, with an alert in the log |
| `stream-ticket:<random>` | Which device, Place and language a stream ticket is for. Read once, then gone | 60 seconds | Fails closed: no stream |
| `identity:google-nonce:<hash>` | Who a Google sign-in nonce was issued to. Read once | 5 minutes | Fails closed |
| `narration:tts:<audioCacheKey>` | A lock: one synthesis per audio at a time; others wait for its file | 30 seconds, refreshed while it runs | The stream fails |

### Counters

- **Rate limits:** `rl:<class>:<ip|email|device|…>:<value>` fixed windows (the email hashed, the IP normalised), in the gateway only. They fail open, with an alert.
- **Analytics estimates:** `analytics:heatmap:<hour>:<cell>` (8 days) and `analytics:runtime:<hour>:<area>` (2 hours), written on ingest and flushed to Postgres hourly ([scheduling](./scheduling.md)).

## 2. Postgres and object storage

Narration's two expensive results are kept by the hash of their input, so the same input is never paid for twice.

| Cache | Key | Holds | Goes away by |
| :---- | :---- | :---- | :---- |
| `translation_cache` | SHA-256 of source language, target language and the normalised text. The provider is not in the key | The translation | Unused for 365 days |
| `audio_assets` | SHA-256 of the final SSML (after the pronunciation dictionary), language, voice and format | The row, and the object `audio/<key>.mp3` | Unreferenced for 180 days: the object, then the row |
| `ui_bundles` | Namespace, locale and the hash of the **English** source | A translated UI bundle | The keep-versions rule (rdm-spec N-6) |

- **A row whose object is missing is a miss:** the audio is synthesized again.
- **A pronunciation preview is never cached.**
- **Entitlements are not cached.** Catalog keeps `owner_entitlements`, a versioned copy fed by billing's event, to draw with; a limit is checked against billing at the moment of deciding.

**Objects are immutable.** A path's bytes never change, so each is stored with `public, max-age=31536000, immutable`, and its URL carries no version query:

| Object | Path |
| :---- | :---- |
| Audio | `audio/<cacheKey>.mp3` |
| Photo variants | `photos/<uploadId>/<thumb, card or full>.webp` |
| Offline snapshot | `offline/<areaCode>/<lang>/v<format>-<areaVersion>-<liveCount>.ndjson.gz` |
| Map pack | `maps/<areaCode>/<buildId>/…`, the build id being the start of the archive's SHA-256 |

An upload's original is `private, no-store`. No CDN sits in front of the bucket yet ([ADR 0065](../decisions/0065-the-pilots-staging-is-one-vm-with-docker-compose.md)).

## 3. Inside a process

| What | Lives | Refreshed by |
| :---- | :---- | :---- |
| Google's signing keys (identity) | As long as Google's own `Cache-Control` says, else 1 hour | A refetch when stale, or for an unknown key at most once a minute |
| The access-token public keys (gateway) | The process | A deploy |
| The set of live areas (gateway, for activity telemetry) | 5 minutes | Expiry |
| Each provider's circuit breaker (narration) | 60 seconds open, per process | A success |
| Configuration | The process | A restart |

No service uses an LRU or a cache library.

## 4. HTTP

Set by decorators in `packages/nest-common/src/http/`; a check at start refuses a public cache on a route that isn't public, and a private one on a route that is.

| Route | Answer |
| :---- | :---- |
| `GET /areas`, `GET /categories` | `public, max-age=300` |
| `GET /narration/places/:placeId/status` | `public, max-age=2` |
| `GET /offline/areas/:areaId/manifest` and `/diff` | `private, max-age=60` |
| `GET /sync/places`, `GET /sync/tours` | `private, no-cache` with an `ETag` of area, language and dataset version (`tours:`-prefixed for tours) |
| `GET /places/:id` | `private, no-cache` with an `ETag` of id, language, content version and whether it is a favourite |
| `GET /i18n/bundles/:namespace/:locale` | Ready: `public, max-age=3600, stale-while-revalidate=86400`, `ETag` = the source hash. Pending: `no-store` with `Retry-After` |
| `GET /q/:publicCode` | `no-store`, so every scan is counted |
| Routes that carry a session or a person's data, marked `@NoStore()` one by one (nothing enforces it: `GET /tours` sends no `Cache-Control`) | `private, no-store` |

A matching `If-None-Match` answers an empty `304`, which the API client returns as `undefined`.

## 5. The clients

### The Android app

- **The place corpus** lives in SQLite (`place_records`, `tour_records`, with a sync cursor per area and language). A delta sync updates it. The app syncs at start, when the install registers, when the connection comes back, and on returning to the foreground if the last check is over 15 minutes old; never from the background. A migration that clears the cursor forces a full sync.
- **Audio files:** `narration/<lang>/<placeId>-<first 16 hex of the SHA-256>.mp3`, verified by SHA-256 on download. At most 300 files per language and 3 languages. Least-recently-played goes first, whole languages before single files, and the language being played is never evicted.
- **UI bundles:** one file per locale with its source hash. The stored copy shows first and is then checked against the server.
- **Offline packs** are explicit downloads and are never evicted automatically.
- **TanStack Query** retries at most twice and never after a 4xx. A map pack's lookup and style never go stale; the pack plan does after 5 minutes. Only the areas list and the map-pack lookup are persisted, for 7 days.

### The web app

The service worker (production builds only):

| Cache | Matches | Strategy | Limit |
| :---- | :---- | :---- | :---- |
| `wayfare-audio` | Audio files, not the live stream | The whole file once, ranges served from it | None |
| `wayfare-photos` | Images | Cache first | 400 entries, 30 days |
| `wayfare-reads` | Place, narration status, areas and bundle reads (not *nearby*) | Network first, 6 s | 300 entries, 30 days |
| `wayfare-pages` | Navigations | Network first, 6 s | 100 entries, 30 days |

The worker also precaches the app's shell and an `/offline` page for a page never opened.

The browser's database has five stores: `device`, `opened`, `finished`, `analytics` (the queue) and `kv`. `kv` keeps the last *Nearby* answer, for offline, and small UI state (a tour's start, the install prompt's rest). There is no synced place corpus and no bundles. The Next.js server keeps the areas list and bundles for 300 seconds in production.

### The console

Nothing is stored between visits. In memory: categories, areas, the permission catalogue and the audit actions stay fresh for 30 minutes, an owner's plans for 5, and a QR sticker or a job's target name for the whole visit. The roles list and the admin plans page are always refetched.

## 6. Known weak spots

- **An invoice list can be 5 minutes behind a payment:** no webhook evicts `billing:invoices:`.
- **A committed translation changed on its own keeps its `ETag`,** because a bundle's hash is of the English source only. A client keeps the old text until the English source changes: a revalidation answers `304`.
- **The offline manifest's key leaves out the snapshot format and the bucket's base URL,** both written into the cached value. A deploy that changes either serves the old manifest for up to an hour.
- **The sync `ETag` is built twice,** in the gateway and in the Android app, with no shared builder.
- **The web's audio cache has no limit.**
