# System tests

The built services, running together, proved through what a client sees: the gateway's HTTP and
socket, Mailpit's API and the NATS monitor. Nothing here imports service code. One test per path
that crosses a service boundary:

| File | Proves |
| :---- | :---- |
| `ready.system.ts` | every service answers `/health/ready`; every JetStream consumer the services declare is on the broker |
| `identity.system.ts` | a device registers and trades its secret for a token; a person signs up, confirms the mail, signs in |
| `place.system.ts` | staff create a Place; narration's job finishes (the admin socket hears it through Redis); the Place goes ACTIVE; a device finds it nearby, by code and in a sync; its QR redirects |
| `billing.system.ts` | an owner is approved (the notice reaches their socket through Redis); billing opens FREE; the fake checkout grants a plan; catalog's place limit follows |
| `analytics.system.ts` | the runtime lane counts a device in its area this hour; a consented event is accepted |
| `links.system.ts` | `/.well-known/assetlinks.json` is served (a bare 404 with no certificate) |

A wait is a poll with a deadline; a failure names the step and what never arrived. There are no
retries.

## Running it

The suite only talks to URLs (`src/support/env.ts`, all overridable), so it runs against either of two
stacks. Both need the dev stack's infrastructure (`docker compose up -d --wait`) and `pnpm db:setup`.

- **The images**, as CI runs it: `docker compose --profile apps up -d --build --wait`. Use this to prove
  the images themselves. It builds six images, which needs memory to spare.
- **Services booted on the host from `dist`**: `pnpm turbo run build --filter='./services/*'`, then
  `node --env-file=.env .` in each service, billing with `PAYMENTS_PROVIDER=fake` (its `.env` may hold a
  Stripe sandbox key). Reach for this one day to day: it is quicker and light on memory.

Then, either way:

```bash
pnpm system:prepare   # the super admin the suite signs in as (idempotent)
pnpm test:system
```

Hold the heavy lock (`flock -w 7200 /tmp/wayfare-heavy.lock …`) on a shared machine.

**Reruns.** Each run signs up two accounts, and `/auth/register` allows ten per IP per fifteen minutes:
about five runs fit in that window. The suite reuses one Area (`system-tests`, far from the pilot) and
one plan with a monthly price, so reruns need no reset. On a stack whose gateway cached its live areas
before the Area existed, the analytics path may miss the count for up to five minutes.

## What this suite doesn't cover

`pnpm verify:spine` (after `pnpm walks`) still proves delivery across the broker: every subject the
walks publish reached its stream, every durable drained (nothing pending or awaiting an ack), and
the dead-letter stream is empty. The suite can't assert those on a used stack, where earlier runs
leave their own messages, so the two stay side by side. The walks (`pnpm walks`) also go much wider:
erasure, recovery, offline packs, pronunciation, the owner's venues.
