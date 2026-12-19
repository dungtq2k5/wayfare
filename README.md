<!-- markdownlint-disable-next-line MD033 -->
# <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/mark-dark.svg"><img src="docs/assets/readme/mark-light.svg" alt="Wayfare logo" width="40" align="top"></picture> Wayfare

Wayfare narrates a city to the people walking through it. A tourist opens the Android app or the web app, picks a language and walks. Near a landmark or a venue, the phone tells its story in their language, without a tap. Venue owners list and promote their places from a web console, and staff curate the content there.

The pilot covers the District 1 landmark triangle and Vĩnh Khánh street in Ho Chi Minh City. Stories are written in Vietnamese and served in English, Vietnamese, Japanese, Simplified Chinese and Korean.

This repository holds the five backend services behind one gateway, the Android app (`apps/mobile`), the tourist web app (`apps/web`), the console (`apps/console`), and the files to run them.

## Contents

- [Screens](#screens)
- [What is in here](#what-is-in-here)
- [Documentation](#documentation)
- [Setup, from A to Z](#setup-from-a-to-z)
- [The web apps](#the-web-apps)
- [The mobile app](#the-mobile-app)
- [Running the tests](#running-the-tests)
- [Docker images](#docker-images)
- [Licence](#licence)

## Screens

Every screen is designed in Figma, in Light and Dark: the Android app at phone width, the web app at 360, 720 and 1440 px, and the console at desktop width. Six of them:

| Android: a walk under way | Android: the player |
| :---- | :---- |
| [![The map during a walk, with the walk bar and the mini player](docs/assets/readme/walk.png)](docs/assets/readme/walk.png) | [![The player telling a Place's story](docs/assets/readme/player.png)](docs/assets/readme/player.png) |
| **Android: a Place** | **Web: a Place's page, from its QR code** |
| [![A landmark's detail page](docs/assets/readme/place.png)](docs/assets/readme/place.png) | [![The web app's Place page](docs/assets/readme/web-place.png)](docs/assets/readme/web-place.png) |
| **Console: the staff's Places list** | **Console: an owner's stats** |
| [![The console's Places list](docs/assets/readme/console-places.png)](docs/assets/readme/console-places.png) | [![An owner's analytics overview](docs/assets/readme/console-stats.png)](docs/assets/readme/console-stats.png) |

## What is in here

The repository is a pnpm and Turborepo monorepo in three parts:

- `apps/` holds the clients;
- `services/` holds the backends;
- `packages/` holds the code they share.

| Client | Port | What it is |
| :---- | :---- | :---- |
| [`apps/mobile`](apps/mobile/) | — | The tourist's Android app: Expo (React Native) with Expo Router, NativeWind and MapLibre. It has the map, the walk, the player and offline packs. See [The mobile app](#the-mobile-app) |
| [`apps/web`](apps/web/) | `5174` | The tourist's web app: Next.js (App Router), installable as a PWA. A QR code on a Place opens it when the app isn't installed. See [The web apps](#the-web-apps) |
| [`apps/console`](apps/console/) | `5173` | The console (Next.js), for staff and venue owners: content, review, operations, billing and stats |

| Service | Port | Speaks | Owns |
| :---- | :---- | :---- | :---- |
| [`gateway`](services/gateway/) | `13000` | HTTP, WebSocket | The only public surface: auth, rate limits, composition. It owns no database |
| [`identity`](services/identity/) | `20051` | gRPC | Devices, accounts, sessions, roles, audit, email, pushes |
| [`catalog`](services/catalog/) | `20052` | gRPC | Places, venues, tours, areas, map packs, sync (PostGIS) |
| [`narration`](services/narration/) | `20053` | gRPC | Translation, text-to-speech, the pronunciation dictionary |
| [`billing`](services/billing/) | `20054` | gRPC | Plans, subscriptions, boosts and payouts, through Stripe |
| [`analytics`](services/analytics/) | `20055` | gRPC | Consented usage events and the dashboards' numbers |

Each gRPC service also answers `/health/ready` on its ops port (`3101` to `3105`) and serves metrics on `9101` to `9105`.

| Also | What it is |
| :---- | :---- |
| [`packages/contracts`](packages/contracts/) | Values the services and clients share: ids, error codes, limits, the event registry, and the gRPC `.proto` files and their generated types |
| [`packages/core`](packages/core/) | Pure domain rules the server and the clients share: ranking, walking time, the geofence engine, and the content fallback chain |
| [`packages/api-client`](packages/api-client/) | The clients' REST client, **generated** from the gateway's OpenAPI document, and the one fetch every request goes through |
| [`packages/nest-common`](packages/nest-common/) | The services' shared Nest spine: the gRPC client base, the outbox, JetStream, HTTP plumbing, observability, health and the schema checks |
| [`packages/ui`](packages/ui/) | The web apps' components: shadcn/ui on Radix, themed by the design tokens, plus the console's page patterns |
| [`packages/design-tokens`](packages/design-tokens/) | The Figma design tokens, built by Style Dictionary into the NativeWind preset and the web CSS; never hand-edited |
| [`packages/i18n`](packages/i18n/) | Message bundles: the apps' UI text, the server's emails and pushes |
| [`packages/config`](packages/config/) | Shared tsconfig, ESLint and Nest presets, the dev-key script, and the repo-wide guard specs |
| [`packages/system-tests`](packages/system-tests/) | The built services running together, driven only through the gateway |
| [`infra/`](infra/) | Docker Compose files and the service Dockerfile, the map-tiles build, the load test |

```mermaid
flowchart LR
  mobile[Android app] --> gateway
  web[Web app] --> gateway
  console[Console] --> gateway
  gateway[gateway<br/>REST + WebSocket] -- gRPC --> identity & catalog & narration & billing & analytics
  identity & catalog & narration & billing & analytics -- events --> nats[(NATS JetStream)]
  identity --> idb[(Postgres)]
  catalog --> cdb[(Postgres + PostGIS)]
  narration --> ndb[(Postgres)]
  billing --> bdb[(Postgres)]
  analytics --> adb[(Postgres)]
  catalog & narration --> bucket[(Object storage)]
  billing --> stripe[Stripe]
  identity --> fcm[FCM]
```

Each service owns its own database, and no service reads another's tables.

**Backing services:** everything comes from `compose.yaml`, which includes `infra/docker/compose.yaml`:

- five Postgres instances, one per service, on `15433` to `15437`;
- Redis (`16379`);
- NATS with JetStream (`14222`), plus `nats-test` on `14223` for the suites;
- Mailpit (SMTP on `1025`, the inbox on `http://localhost:8025`);
- a GCS emulator for the media bucket (`4443`);
- Jaeger for traces (`http://localhost:16686`).

Every port binds `127.0.0.1` only, so the stack runs beside other projects'.

## Documentation

**[`docs/README.md`](docs/README.md) is the map.** Every document there has exactly one job, and that page says which. The entry points worth knowing:

| If you want to | Read |
| :---- | :---- |
| Know what the product is | [`docs/product-overview.md`](docs/product-overview.md) |
| Write code in this repo | [`docs/development-conventions.md`](docs/development-conventions.md), then [`docs/architecture-and-tech-stack.md`](docs/architecture-and-tech-stack.md) |
| Know why something is the way it is | [`docs/decisions/`](docs/decisions/): 69 ADRs, append-only |
| Find a table, a column or an endpoint | [`docs/rdm-spec.md`](docs/rdm-spec.md), [`docs/api-endpoints-plan.md`](docs/api-endpoints-plan.md) |
| Follow an end-to-end path | [`docs/reference/flows/`](docs/reference/flows/) |
| Know what runs on a schedule, and what is cached | [`docs/reference/scheduling.md`](docs/reference/scheduling.md), [`docs/reference/caching.md`](docs/reference/caching.md) |
| Know what is currently broken | [`docs/reference/known-gaps.md`](docs/reference/known-gaps.md) |

## Setup, from A to Z

### Prerequisites

| Tool | Version | Why |
| :---- | :---- | :---- |
| Node | **24.21.0**, from `.nvmrc` | `nvm use` picks it up |
| pnpm | **10**, pinned by `packageManager` | The workspaces |
| Docker + Compose | any current | The backing services |
| Android SDK, JDK 17 or newer | — | Only for the Android app, with a phone or an emulator |

### 1. Install

```bash
pnpm install
```

### 2. The `.env` files

Each service and web app reads a `.env` beside its `.env.example`:

```bash
for example in services/*/.env.example apps/*/.env.example; do
  cp -n "$example" "${example%.example}"
done
pnpm keys:dev    # local signing keys and secrets, written into those .env files
```

The variables, and which service reads each one, are listed in [architecture §14](docs/architecture-and-tech-stack.md#14-environment-variables).

### 3. Start the backing services

```bash
docker compose up -d --wait
```

### 4. Create the databases, then build

```bash
pnpm db:setup                                   # migrations, database objects, system rows
pnpm --filter @wayfare/catalog storage:setup    # the media bucket
pnpm build
```

### 5. Run

```bash
pnpm dev    # every service and both web apps, watching
```

| Reach | At |
| :---- | :---- |
| The API | `http://localhost:13000/api/v1` |
| The console | `http://localhost:5173` |
| The tourist web app | `http://localhost:5174` |
| Mailpit, where every email lands | `http://localhost:8025` |

### 6. Seed the pilot, and the accounts

The seeds talk to the running services: billing opens the owners' accounts from identity's events, and catalog asks billing for them. Run them in a second terminal once the services answer:

```bash
pnpm seed:dev    # the pilot's places, venues, tours, plans and owners
```

- **Development accounts.** Set `SEED_ACCOUNT_PASSWORD` in `services/identity/.env` before `pnpm seed:dev`. The seed then creates `moderator@wayfare.test`, `tourist@wayfare.test` and the Vĩnh Khánh venue owners with that password.
- **The first super admin.** Set `BOOTSTRAP_SUPER_ADMIN_EMAIL` and `BOOTSTRAP_SUPER_ADMIN_PASSWORD` for one run of `pnpm --filter @wayfare/identity bootstrap:super-admin`, then remove them.

### 7. Optional: Stripe, and the map tiles

Billing runs without a Stripe account: its tests use a fake payments provider, and the three Stripe-backed owner routes answer `503`. To take a test payment:

1. Put a **restricted test key** (`rk_test_…`) in `services/billing/.env` as `STRIPE_SECRET_KEY`.
2. Run `stripe listen --forward-to localhost:13000/api/webhooks/stripe`, and paste the secret it prints as `STRIPE_WEBHOOK_SECRET`.
3. Set the `STRIPE_PRICE_*` price IDs and run `pnpm seed:dev` again, so the plans carry your sandbox's prices.

`pnpm tiles:build --area <code>` builds an area's offline map pack, uploads it and registers it. See [`infra/tiles/README.md`](infra/tiles/README.md).

## The web apps

`apps/web` and `apps/console` are Next.js apps rendered on the server ([ADR 0060](docs/decisions/0060-the-web-apps-are-nextjs.md)). Both call the gateway's public API only.

- **The client is generated.** `packages/api-client` is built from the gateway's OpenAPI document, so a breaking change to an endpoint fails the apps' typecheck.
- **One design system.** The design tokens come from Figma (`packages/design-tokens`), and the components are shadcn/ui in `packages/ui`, shared by both apps ([ADR 0061](docs/decisions/0061-tokens-are-shared-components-are-per-platform.md)). Components use semantic tokens only.
- **Security headers.** Each app's `src/proxy.ts` sets a per-request nonce and the Content-Security-Policy.
- **The tourist web app** is what a printed QR code opens when the Android app isn't installed. Its service worker keeps an app shell offline, and a page already opened stays readable without a connection.

## The mobile app

`apps/mobile` is the tourist's product on Android: the map, *Start walk* and the stories it tells on its own, the player, offline packs, saved Places and the account. Owners and staff use the console. The app is a development build, not Expo Go ([ADR 0025](docs/decisions/0025-expo-development-builds-not-expo-go.md)), and Android only ([ADR 0059](docs/decisions/0059-the-native-app-is-android-only.md)).

```bash
pnpm --filter @wayfare/mobile android    # builds and installs the development build
pnpm mobile:reverse                      # lets a USB-connected phone reach the local stack
pnpm --filter @wayfare/mobile dev        # Metro
```

- **The same API as the web apps,** through the generated `@wayfare/api-client`, with the rules both need in `@wayfare/core`.
- **Offline first:** the Places synced into SQLite, map packs as PMTiles, and every asset checked by SHA-256 before it's used.
- **Push notifications** go through Firebase Cloud Messaging, sent by identity ([ADR 0068](docs/decisions/0068-identity-sends-two-pushes-through-fcm-http-v1.md)). A build that pushes needs `apps/mobile/google-services.json`, which each developer downloads from the Firebase project. It is private and git-ignored. Without it, the app builds and runs, and receives no pushes.
- **It is not started by `pnpm dev`.** Metro and the build are their own commands.

## Running the tests

| Command | What it runs |
| :---- | :---- |
| `pnpm test` | The unit tests, every workspace |
| `pnpm test:integration` | The services against real Postgres, NATS and Redis (needs `docker compose up -d --wait`) |
| `pnpm test:system` | The built services together, driven through the gateway only |
| `pnpm --filter @wayfare/web e2e`, `pnpm --filter @wayfare/console e2e` | The browser flows (Playwright) |
| `pnpm --filter @wayfare/web test:screens`, `pnpm --filter @wayfare/console test:screens` | The screenshot suites |
| `pnpm typecheck`, `pnpm lint`, `pnpm lint:md`, `pnpm format:check` | The static checks |

**The screens suites** drive every state of every screen and check each one three ways:

- what it says;
- **axe** accessibility, in Light and Dark;
- a **screenshot baseline**.

They run on their own stack (`infra/docker/compose.screens.yaml`), with a pinned Playwright browser server, so a baseline draws the same on every machine. When a change is meant to move a screen, `test:screens:update` redraws the baselines that changed, and the new PNGs are reviewed in the diff like code.

**The Android app's flows** run with Maestro (`apps/mobile/.maestro/`), on an emulator for most of them and on a real phone for the few that need one (the camera, a real walk). They aren't part of CI.

**CI** runs everything else on every pull request (`.github/workflows/pr.yml` and `e2e.yml`, described in [architecture §13](docs/architecture-and-tech-stack.md)). Its `sonar` job sends one coverage report, merged from the unit and integration tiers, to SonarCloud and waits for the quality gate. The coverage bar is 90 % of the logic: the UI is proved by the screens suites and the flows instead.

**Mutation testing**, `pnpm mutation:<package>`, runs StrykerJS against one package's unit tests and fails when the score falls under that package's floor in `stryker.config.mjs`. Every package with logic has a target: `core`, `contracts`, the five services, `gateway`, `nest-common`, `api-client`, `i18n`, `web`, `console` and `mobile`. The report goes to `reports/mutation/<package>/index.html`.

It isn't part of `pnpm test` or the pull request checks, and it's heavy (the web's run peaks near 5 GB), so run one package at a time, alone. The `mutation` workflow (`.github/workflows/mutation.yml`) runs every package weekly, on Sunday at 03:00 Vietnam time, or by hand, and fails naming each package under its floor.

**The guard specs** in `packages/config/guards/` check the code against the documents. They cover the env schemas against architecture §14, the ADRs' structure, the ERD against the rdm-spec, and the API client against the OpenAPI document.

## Docker images

One Dockerfile builds every service: `infra/docker/Dockerfile.service`, with a `SERVICE` build arg.

```bash
docker build -f infra/docker/Dockerfile.service \
  --build-arg SERVICE=gateway \
  --build-arg GIT_SHA="$(git rev-parse HEAD)" \
  -t wayfare-gateway .
```

`docker compose --profile apps up -d --wait` runs the five services and the gateway from their images against the same backing services, on the same ports as `pnpm dev`. CI's `images` job builds them all and runs the system tests against them. Migrations run from the deploy step, never from a booting service.

## Licence

Copyright © 2026 the Wayfare authors.

Wayfare is free software under the [GNU Affero General Public License, version 3](./LICENSE) or, at your option, any later version. It is distributed in the hope that it will be useful, but **without any warranty**; see the licence for details.

**Section 13 is the clause that matters for a service like this one.** If you run a modified Wayfare for other people over a network, you must offer them the source of your modified version. Running it unmodified, or using it internally, triggers nothing.
