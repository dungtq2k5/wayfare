# Wayfare

Wayfare narrates a city to the people walking through it. A tourist opens the Android app or the web app, picks a language, and walks: when they come near a landmark or a venue, the phone tells its story, in their language, without a tap. Venue owners list and promote their places from a web console, and staff curate the content there.

The pilot covers the District 1 landmark triangle and Vĩnh Khánh street in Ho Chi Minh City. Stories are written in Vietnamese and served in English, Vietnamese, Japanese, Simplified Chinese and Korean.

## What is in this repository

| Path | What it is |
| :---- | :---- |
| `apps/mobile` | The tourist's Android app (Expo, React Native): the map, the walk, the player, offline packs |
| `apps/web` | The tourist's web app (Next.js): the same content in a browser, installable as a PWA |
| `apps/console` | The web console (Next.js) for staff and venue owners |
| `services/gateway` | The only public API: REST and WebSocket in front of the five services below |
| `services/identity` | Devices, accounts, sessions, roles, email |
| `services/catalog` | Places, venues, tours, areas, map packs, sync |
| `services/narration` | Translation, text-to-speech, the pronunciation dictionary |
| `services/billing` | Plans, subscriptions and boosts, through Stripe |
| `services/analytics` | Consented usage events and the dashboards' numbers |
| `packages/*` | Code the apps and services share: contracts, the API client, UI, i18n, design tokens, the geofence engine |
| `infra/` | Docker Compose files, the map-tiles build, the load test |
| `docs/` | The specifications. Start at [`docs/README.md`](./docs/README.md) |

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
```

Each service owns its own database, and no service reads another's tables. The reasons behind every choice are in [`docs/decisions/`](./docs/decisions/).

## Run it locally

You need **Node 24.14**, **pnpm 10** and **Docker**. The Android app also needs the Android SDK and a phone or an emulator.

```bash
pnpm install

# Each service and web app reads a .env beside its .env.example.
for example in services/*/.env.example apps/*/.env.example; do
  cp -n "$example" "${example%.example}"
done

pnpm keys:dev                                   # local signing keys and secrets, written into the .env files
docker compose up -d --wait                     # Postgres per service, NATS, Redis, the storage emulator, Mailpit
pnpm db:setup                                   # migrations, database objects, system rows
pnpm --filter @wayfare/catalog storage:setup    # the media bucket
pnpm build
pnpm dev                                        # every service and both web apps, watching

# In a second terminal, once the services answer: the seeds talk to them (billing opens the owners'
# accounts from identity's events, and catalog asks billing for them).
pnpm seed:dev                                   # the pilot's places, venues, tours, plans and owners
```

| What | Where |
| :---- | :---- |
| The API | `http://localhost:13000/api/v1` |
| The console | `http://localhost:5173` |
| The tourist web app | `http://localhost:5174` |

The containers' ports are their defaults plus 10000 (Postgres 15433 to 15437, Redis 16379, NATS 14222), so the stack runs beside other projects'. Every port binds `127.0.0.1` only.

### Accounts

- **Development accounts.** Set `SEED_ACCOUNT_PASSWORD` in `services/identity/.env` before `pnpm seed:dev`. The seed then creates `moderator@wayfare.test`, `tourist@wayfare.test` and the Vĩnh Khánh venue owners with that password.
- **The first super admin.** Set `BOOTSTRAP_SUPER_ADMIN_EMAIL` and `BOOTSTRAP_SUPER_ADMIN_PASSWORD` for one run of `pnpm --filter @wayfare/identity bootstrap:super-admin`, then remove them.

### The Android app

```bash
pnpm --filter @wayfare/mobile android    # builds and installs the development build
pnpm mobile:reverse                      # lets a USB-connected phone reach the local stack
pnpm --filter @wayfare/mobile dev
```

The app is a development build, not Expo Go ([ADR 0025](./docs/decisions/0025-expo-development-builds-not-expo-go.md)), and Android only ([ADR 0059](./docs/decisions/0059-the-native-app-is-android-only.md)).

### Stripe

Billing runs without a Stripe account: its tests use a fake payments provider, and the three Stripe-backed owner routes answer `503`. To take a test payment:

1. Put a **restricted test key** (`rk_test_…`) in `services/billing/.env` as `STRIPE_SECRET_KEY`.
2. Run `stripe listen --forward-to localhost:13000/api/webhooks/stripe` and paste the secret it prints as `STRIPE_WEBHOOK_SECRET`.
3. Set the `STRIPE_PRICE_*` price IDs and run `pnpm seed:dev` again, so the plans carry your sandbox's prices.

The variables are listed in [architecture §14](./docs/architecture-and-tech-stack.md).

### Map tiles

`pnpm tiles:build --area <code>` builds an area's offline map pack, uploads it and registers it. See [`infra/tiles/README.md`](./infra/tiles/README.md).

## Test it

| Command | What it runs |
| :---- | :---- |
| `pnpm test` | The unit tests |
| `pnpm test:integration` | The services against real Postgres, NATS and Redis (needs `docker compose up -d --wait`) |
| `pnpm --filter @wayfare/console e2e`, `pnpm --filter @wayfare/web e2e` | The browser flows and the screenshot suites (Playwright) |
| `pnpm typecheck`, `pnpm lint`, `pnpm lint:md`, `pnpm format:check` | The static checks |

The Android app's flows run on a phone with Maestro (`apps/mobile/.maestro/`). CI runs everything except those on every pull request; the pipelines are described in [architecture §13](./docs/architecture-and-tech-stack.md).

## Contribute

Read [`docs/development-conventions.md`](./docs/development-conventions.md) before a first commit. Commits follow Conventional Commits, checked by a git hook that `pnpm install` sets up. What is known to be broken is listed in [`docs/reference/known-gaps.md`](./docs/reference/known-gaps.md).

## Licence

Copyright © 2026 the Wayfare authors.

Wayfare is free software under the [GNU Affero General Public License, version 3](./LICENSE) or, at your option, any later version. If you run a modified Wayfare for other people over a network, the licence asks you to offer them your source.
