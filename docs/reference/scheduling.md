# Scheduled jobs

The thirty-one jobs, what each runs, where it runs, and how you know one stopped. An **axis**, not a flow: several flows depend on these and none of them owns the schedule.

The decision behind the mechanism is [ADR 0019](../decisions/0019-bullmq-for-in-service-work.md): repeats on BullMQ, never `@Cron`. How a job is written and tested is development-conventions §7.3 and §17.2; this page says what exists.

---

## The mechanism

- **One scheduler per service**, `JobScheduler` in `packages/nest-common/src/jobs/jobs.module.ts`. Each backend service owns one BullMQ queue, `<service>-jobs`, and one worker with concurrency 1. The gateway has no jobs.
- **A job is a class with `name`, `everyMs` and `run(now)`**, in a file named `<subject>-<verb>.job.ts`. It runs every `everyMs` from when it was first scheduled, unless it also declares a `cron`: then it runs on that pattern in the business time zone, `Asia/Ho_Chi_Minh`. Only analytics' four jobs have a cron, because only they belong to an hour or a day of the business calendar.
- **Starting a service reconciles the schedule.** Every job in the code is upserted under its name, so any number of replicas schedule it once, and a schedule whose job has left the code is removed.
- **Every run is recorded** in the service's own `job_runs` table (rdm-spec §2.12) by `JobRunRecorder`: started, then succeeded or failed. A failure adds one to `consecutive_failures`, stores the error's message (500 characters at most), logs `scheduled job failed`, and never touches `last_succeeded_at`.
- **Readiness checks only that Redis answers** for the queue. A failing job does not make its service unready.

## The thirty-one

"24 h" and the like are intervals; a time of day is a cron, in `Asia/Ho_Chi_Minh`.

### identity

| Job | Runs | What it does |
| :---- | :---- | :---- |
| `notifications-prune` | 24 h | Deletes notifications past their `expires_at` (90 days after they were written), 1,000 at a time |
| `owner-pii-redact` | 24 h | Clears the national ID and its last four digits of a decided owner registration 180 days after its review (180 days after `updated_at` for a withdrawn one), 200 at a time, with one audit record per registration. Never a pending one |
| `account-recoveries-advance` | 15 min | Sends the recovery link of a case whose hold has ended, then expires any live case past its `expires_at`, with an audit record and an email. Each phase takes at most 100 cases a run; the rest wait for the next run |
| `devices-prune` | 24 h | Deletes an unclaimed install unseen for 400 days, 1,000 a transaction, and emits `identity.device.forgotten` for each one not already forgotten, so catalog drops its saved Places. Its sessions lose the device and its legal acceptances go with it. Never a claimed install |
| `sessions-prune` | 24 h | Deletes sessions 30 days after they expire, revoked or not, 1,000 at a time |
| `action-tokens-prune` | 24 h | Deletes emailed-link tokens 7 days after they expire, 1,000 at a time |
| `audit-prune` | 24 h | Deletes audit records older than 730 days, 1,000 at a time |
| `email-deliveries-prune` | 24 h | Deletes records of emails sent more than 400 days ago, 1,000 at a time |
| `outbox-prune` | 24 h | Deletes outbox rows published more than 7 days ago, 1,000 at a time. An unpublished row is never deleted |
| `pack-updates-push` | cron 09:00 | Asks catalog (`AreaVersions`) for each active area's published map pack version and content version, and pushes `pack-update` to the Android devices holding a changed area (I-16) with a token, then records where the area stands (I-17). An area seen for the first time is only recorded ([ADR 0068](../decisions/0068-identity-sends-two-pushes-through-fcm-http-v1.md)) |

### catalog

| Job | Runs | What it does |
| :---- | :---- | :---- |
| `pending-uploads-reap` | 15 min | Deletes the objects, then the row, of an upload never confirmed in time, or confirmed 14 days ago and named by no pending submission. Also deletes the leftover original of an upload confirmed in the last day |
| `photo-objects-cleanup` | 15 min | Deletes each object listed in `orphaned_objects`, then its row |
| `map-packs-prune` | 24 h | Deletes the objects of a map pack retired 30 days ago, except any a kept pack still names |
| `offline-snapshots-prune` | 24 h | Deletes offline snapshots older than 30 days, always keeping the newest in each folder. Storage only |
| `outbox-prune` | 24 h | Deletes outbox rows published more than 7 days ago, 1,000 at a time. An unpublished row is never deleted |
| `processed-events-prune` | 24 h | Deletes a consumer's record of an event once the stream can no longer redeliver it (its `max_age` plus a day), 1,000 at a time |

### narration

| Job | Runs | What it does |
| :---- | :---- | :---- |
| `synthesis-recover` | 5 min, and at start | Re-queues the tasks of a job whose heartbeat stopped (5 minutes stale), re-adds queued tasks whose queue item is gone, and activates orphaned coalesced tasks |
| `synthesis-jobs-prune` | 24 h | Deletes finished synthesis jobs 14 days on, with their tasks |
| `audio-assets-gc` | 24 h | Deletes audio whose `last_referenced_at` is more than 180 days old, 500 a run: the object, then the row. That column is set when the audio is made and moved only when a synthesis task publishes it; the tier-2 stream's publish doesn't move it, so audio still served can age out |
| `translation-cache-prune` | 24 h | Deletes translation cache rows unused for 365 days |
| `localization-overrides-prune` | 24 h | Deletes reverted staff corrections 400 days on. An active correction is never pruned |
| `outbox-prune` | 24 h | Deletes outbox rows published more than 7 days ago, 1,000 at a time. An unpublished row is never deleted |
| `processed-events-prune` | 24 h | Deletes a consumer's record of an event once the stream can no longer redeliver it (its `max_age` plus a day), 1,000 at a time |

### billing

| Job | Runs | What it does |
| :---- | :---- | :---- |
| `billing-webhooks-recover` | 5 min, and at start | Re-queues a Stripe event still `RECEIVED` more than a minute after it arrived whose queue item is gone, 500 a run |
| `billing-events-prune` | 24 h | Deletes Stripe events received more than 400 days ago, 1,000 at a time |
| `billing-accounts-reconcile` | 24 h, and at start | Opens a Free billing account for any verified owner without one |
| `outbox-prune` | 24 h | Deletes outbox rows published more than 7 days ago, 1,000 at a time. An unpublished row is never deleted |
| `processed-events-prune` | 24 h | Deletes a consumer's record of an event once the stream can no longer redeliver it (its `max_age` plus a day), 1,000 at a time |

### analytics

| Job | Runs | What it does |
| :---- | :---- | :---- |
| `heatmap-flush` | hourly, at :05 | Re-counts every cell-hour counter Redis still holds (8 days) into `location_cell_hourly`, for cells with at least 5 devices. An estimate only ever rises |
| `runtime-flush` | hourly, at :05 | Writes each finished hour's active-device estimate into `runtime_activity_hourly` |
| `daily-rollup` | 03:00 | Rebuilds `place_daily_stats` and `activity_daily_stats` from the raw events, for yesterday and the 7 days before it |
| `raw-prune` | 04:00 | Deletes raw events older than 90 days, 5,000 at a time, and an analytics id's consent history 400 days after its last consent decision |

Every retention number above is a named constant in `packages/contracts/src/limits/retention.ts`; the reason for each is in rdm-spec §7. Offline snapshots are the exception: they reuse `MAP_PACK_RETENTION_DAYS` and have no row of their own in rdm-spec §7, which also calls `map-packs-prune` `map-packs-gc`.

## Order

- **Between jobs, none is required.** `daily-rollup` runs an hour before `raw-prune`, but it reads 8 days and the prune starts at 90, so neither waits for the other.
- **Inside a job, storage goes before the row.** `audio-assets-gc`, `photo-objects-cleanup` and `pending-uploads-reap` delete the object first and the row second: a failure between the two leaves a row that the next run retries, never an object nothing names. `map-packs-prune` deletes the objects, then stamps `objects_deleted_at`; its row stays.

## What guards a job against itself

- **One schedule, however many replicas**, because the schedule is keyed by the job's name.
- **`synthesis-recover` runs under a lock.** Every run, scheduled or at start, takes a transaction-scoped Postgres advisory lock, so replicas never sweep twice. The two billing jobs that also run at start take none; they rely on being idempotent.
- **Row-by-row jobs lock their rows** with `FOR UPDATE SKIP LOCKED` (`account-recoveries-advance`, `owner-pii-redact`, `pending-uploads-reap`), so a second run skips what the first holds.
- **The three runs at start are not recorded** in `job_runs`, and happen only in a process that runs workers; a failure there is only a log line, `boot recovery failed` or `boot reconcile failed`.

## How you know one stopped

There is no page for it yet ([known gaps](./known-gaps.md), row 15). Until there is:

1. Read the service's `job_runs` row: `last_succeeded_at`, `consecutive_failures`, `last_error`.
2. A job with **no row** has never run. Compare against the list above, since a job that never ran writes nothing.
3. Search the service's logs for `scheduled job failed`.

rdm-spec §2.12 defines *stale* as more than twice the cadence since `last_succeeded_at`. Nothing computes it yet.

## Switching jobs off

- **Tests and seeds** build the app with `jobs: false`: no queue, no worker, nothing scheduled. In narration and billing that flag also stops the work-queue workers.
- **`JOBS_ENABLED=false`** exists in analytics only, for the screenshot stack, where a rollup mid-run would change what a frame shows.
- **To run one by hand:** `pnpm --filter @wayfare/analytics job <name> [--day YYYY-MM-DD]` for analytics, recorded like a scheduled run. For the others, from the service's directory (it reads that `.env`), `node ../gateway/scripts/nudge-job.mjs <service>-jobs <job>` adds one run to the queue; the worker runs it and it is recorded in `job_runs`.

## What is not a scheduled job

- **Work queues** (`billing-webhooks`, `narration-synthesis`, `narration-ui-bundles`, `narration-dictionary-fanout`): items are added when there is work, and the service's own table is the record, not `job_runs`.
- **The outbox relay** polls every 200 ms in every service that publishes events.
- **JetStream consumers** run when an event arrives.
- **Narration's `modules/jobs/`** is about synthesis jobs, the records staff see. It is not the scheduler.
