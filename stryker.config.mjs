/**
 * StrykerJS mutation testing for ONE package's unit project, named by `MUTATION_PACKAGE` (the
 * `mutation:<package>` scripts set it). Coverage says a line ran; a killed mutant says a test
 * noticed the line change.
 *
 * Stryker runs from the root, since the unit projects live in the root Vitest config, which keeps
 * only the package's unit project while `MUTATION_PACKAGE` is set. `ignorePatterns` copies only
 * what that suite reads into the sandbox, which lives outside the checkout (`~/.cache/`) so
 * Syncthing never sees the copies. Reports, and the incremental file, go to
 * `reports/mutation/<package>/`.
 *
 * What is mutated (conventions M3): the code a unit test can reach. A file is skipped when no
 * unit test reaches it, or reaches it only at import level, under 10 % of its mutants covered: its
 * score would only measure the skip list. Each skip names the suite that does test it, mostly an
 * integration spec. A file a unit test reaches further stays in, its uncovered paths included.
 *
 * @example MUTATION_PACKAGE=core pnpm exec stryker run
 */
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * Each package: what its suite reads outside its own directory (the sandbox allowlist), what it
 * doesn't mutate beyond specs and barrels, each with its reason, and its floor, the score under
 * which a run fails (`thresholds.break`). A floor sits just under the last measured score and only
 * goes up.
 */
/** What every service's unit specs read outside the service, through the aliases to source. */
const SERVICE_READS = [
  '/packages/contracts/src',
  '/packages/nest-common/src',
  '/packages/core/src',
  '/packages/i18n',
];

/**
 * What every service skips: no decision of its own, or proved by another tier. The process
 * entrypoint and its tracing (the system tests and CI's images job boot them), the warm-up main.ts
 * calls at boot, Nest wiring, operator scripts, and the Prisma client (every integration spec).
 */
const SERVICE_SKIP = [
  'main.ts',
  'instrumentation.ts',
  'warm-up.ts',
  'app.module.ts',
  '**/*.module.ts',
  'scripts/**',
  'modules/prisma/**',
];

const PACKAGES = {
  core: {
    reads: ['/packages/contracts/src'],
    skip: [
      // Test support: the GPS traces the geofence specs replay. Outside the coverage bar and
      // core's build; the specs that use it are its check.
      'geofence/trace-generator.ts',
    ],
    // 90.77% after the first triage, 2026-12-18 (84.42% at its first full run).
    floor: 90,
  },
  contracts: {
    reads: [],
    skip: [
      // ts-proto's output, generated from proto/: not code this repo writes.
      'generated/**',
      // Fixtures and fakes the specs import (`@wayfare/contracts/testing`), outside the coverage bar.
      'testing/**',
      // A data table, which fields each audit record may keep: mutating its names measures nothing;
      // identity's audit specs guard what it allows.
      'audit/allowlist.ts',
      // No unit:contracts test reaches these (conventions M3); the consumers' suites test them:
      // the gateway's e2e and nest-common's guards.
      'access/app-version.ts',
      // nest-common's permission guard and identity's role specs.
      'access/permissions.ts',
      // billing's integration and the gateway's e2e.
      'billing/schemas.ts',
      // catalog's integration and the gateway's e2e.
      'catalog/place-forms.ts',
      'catalog/submissions.ts',
      'catalog/tours.ts',
      // catalog's and narration's specs.
      'common/media.ts',
      // identity's integration and the gateway's e2e.
      'identity/forms.ts',
      'identity/owner-registration.ts',
      // The gateway's e2e.
      'identity/its-you.ts',
      // narration's specs.
      'limits/jobs.ts',
      'narration/limits.ts',
      // narration's integration and the gateway's e2e.
      'narration/pronunciation.ts',
      // identity's integration and the gateway's e2e.
      'notifications/schemas.ts',
      // nest-common's socket emitter and the gateway's socket e2e.
      'realtime/socket-events.ts',
    ],
    // 67.91% at its first full run, 2026-12-18 (concurrency 2).
    floor: 67,
  },
  identity: {
    dir: 'services/identity',
    // Its unit specs import these through the aliases to source; i18n reads its locales too.
    reads: SERVICE_READS,
    skip: [
      // The process entrypoint and its tracing: booted by the system tests and CI's images job.
      'main.ts',
      'instrumentation.ts',
      // Nest wiring, no decisions.
      '**/*.module.ts',
      'app.module.ts',
      // Operator scripts, run by hand (seed, bootstrap, push:test).
      'scripts/**',
      // Called by main.ts at boot; the system tests' first requests prove it.
      'warm-up.ts',
      // The client of PostgreSQL itself: every integration spec.
      'modules/prisma/**',
      // gRPC controllers: unpack and delegate; the integration specs below call the services
      // under them, the gateway's e2e the wire.
      '**/*-grpc.controller.ts',
      // Mappers only their services' integration specs reach (admin-users, audit-logs, auth,
      // email, users); the two with unit specs stay in.
      'modules/admin-users/admin-user.mapper.ts',
      'modules/audit/audit-log.mapper.ts',
      'modules/auth/session.mapper.ts',
      'modules/email/email-delivery.mapper.ts',
      'modules/users/user.mapper.ts',
      // Below, what only the integration tier reaches (conventions M3): Prisma, a transaction or
      // the outbox. The spec named is the one that fails when the file is flipped.
      // account-links.spec, account-flows.spec.
      'modules/account-links/**',
      // account-recoveries.spec.
      'modules/account-recoveries/**',
      'modules/scheduled/account-recoveries-advance.job.ts',
      // account-flows.spec.
      'modules/account-security/**',
      'modules/password/**',
      'modules/sessions/**',
      // admin-users.spec.
      'modules/admin-recoveries/**',
      'modules/admin-users/admin-users.service.ts',
      'modules/billing-port/**',
      // roles.spec, admin-users.spec.
      'modules/access/access.service.ts',
      'modules/roles/**',
      // auth.spec.
      'modules/auth/auth.service.ts',
      // email.spec, email-webhooks.spec.
      'modules/email-change/**',
      'modules/email-webhooks/**',
      // google.spec.
      'modules/google/google.service.ts',
      'modules/google/domain/prove-its-you.ts',
      // notifications.spec, billing-notifications.spec, submission-notifications.spec.
      'modules/notifications/**',
      'modules/notification-create/**',
      'modules/boost-ended/**',
      'modules/entitlements-changed/**',
      'modules/payment-failed/**',
      'modules/place-status/place-status.consumer.ts',
      'modules/submission-reviewed/**',
      // owner-registrations.spec, pilot-d4-owners.spec.
      'modules/owner-registrations/owner-registrations.service.ts',
      'modules/owner-review/**',
      'modules/scheduled/owner-pii-redact.job.ts',
      // pushes.spec.
      'modules/catalog-port/**',
      'modules/push/push.service.ts',
      // retention.spec, notifications.spec.
      'modules/scheduled/*-prune.job.ts',
      // revocation.spec.
      'modules/revocation/**',
      // system-catalog.spec.
      'modules/system-catalog/**',
      // users.spec, erasure.spec.
      'modules/users/users.service.ts',
    ],
    // 48.99% at its first full run, 2026-12-18 (77.23% of covered mutants: the rest is the Prisma
    // and outbox paths of services the integration tier owns).
    floor: 48,
  },
  catalog: {
    dir: 'services/catalog',
    reads: [
      ...SERVICE_READS,
      // The pilot corpus spec checks its owners and plans against identity's and billing's seeds.
      '/services/identity/prisma/seed/pilot-d4/owners.json',
      '/services/billing/prisma/seed/pilot-d4/plans.json',
    ],
    skip: [
      ...SERVICE_SKIP,
      // Reached by no unit test, or under 10 % at import level; the integration spec named tests it.
      // place-queries.spec, taxonomy-admin.spec.
      'modules/areas/areas.service.ts',
      'modules/place-queries/**',
      'modules/taxonomy-admin/**',
      // entitlements.spec, owner-erased.spec: the peers' clients and the events they answer.
      'modules/billing-port/billing-service-grpc.client.ts',
      'modules/identity-port/identity-service-grpc.client.ts',
      'modules/entitlements-changed/**',
      'modules/owner-entitlements/**',
      // boosts.spec.
      'modules/boosts-changed/**',
      // system-categories.spec.
      'modules/categories/**',
      'modules/system-catalog/**',
      // favorites.spec, owner-erased.spec.
      'modules/favorites/**',
      'modules/device-claimed/**',
      'modules/device-forgotten/**',
      'modules/user-erased/**',
      // insights.spec.
      'modules/insights/**',
      // jobs.spec, offline-retention.spec, uploads.spec.
      'modules/jobs/**',
      // localizations.spec, language-sync.spec, localization-sources.spec.
      'modules/localizations/**',
      'modules/localization-failed/**',
      'modules/localization-ready/**',
      'modules/localization-sources/**',
      // map-packs.spec.
      'modules/map-packs/**',
      // offline.spec.
      'modules/offline/domain/manifest.ts',
      'modules/offline/offline-grpc.controller.ts',
      'modules/offline/offline.service.ts',
      // places-admin.spec, submissions.spec.
      'modules/owner-places/**',
      'modules/places/domain/place-audit.ts',
      'modules/places/place.mapper.ts',
      'modules/places/places-grpc.controller.ts',
      'modules/places/places.service.ts',
      'modules/submission-review/**',
      'modules/submissions/submission.mapper.ts',
      'modules/submissions/submissions-grpc.controller.ts',
      'modules/submissions/submissions.service.ts',
      // tours.spec.
      'modules/tour-queries/**',
      'modules/tours/domain/tour-stops.ts',
      'modules/tours/tour.mapper.ts',
      'modules/tours/tours-grpc.controller.ts',
      'modules/tours/tours.service.ts',
      // uploads.spec.
      'modules/uploads/upload.mapper.ts',
      'modules/uploads/uploads-grpc.controller.ts',
      'modules/uploads/uploads.service.ts',
      'providers/image/**',
    ],
    // 60.00% at its first full run, 2026-12-18 (80.53% of covered mutants).
    floor: 59,
  },
  narration: {
    dir: 'services/narration',
    reads: SERVICE_READS,
    skip: [
      ...SERVICE_SKIP,
      // Reached by no unit test, or under 10 % at import level; the integration spec named tests it.
      // on-demand.spec, hotset.spec, tts-stream.spec: the peers' clients and what serves a phone.
      'modules/billing/**',
      'modules/catalog/**',
      'modules/narration/**',
      'modules/hotset/**',
      'modules/tts-stream/**',
      // corrections.spec, its prune jobs included.
      'modules/corrections/correction.mapper.ts',
      'modules/corrections/corrections-grpc.controller.ts',
      'modules/corrections/corrections.service.ts',
      'modules/scheduled/localization-overrides-prune.job.ts',
      'modules/scheduled/synthesis-jobs-prune.job.ts',
      'modules/scheduled/translation-cache-prune.job.ts',
      // pronunciations.spec.
      'modules/pronunciations/**',
      'modules/dictionary-fanout/**',
      // admin.spec, pipeline.spec.
      'modules/jobs/job.mapper.ts',
      'modules/jobs/jobs-grpc.controller.ts',
      'modules/jobs/jobs.service.ts',
      // pipeline.spec, recovery.spec, tasks-locks.spec.
      'modules/menu-content/**',
      'modules/place-content/**',
      'modules/tour-content/**',
      'modules/progress/**',
      'modules/synthesis/**',
      'modules/tasks/tasks.service.ts',
      // ui-bundles.spec.
      'modules/ui-bundles/**',
      'modules/ui-bundle-jobs/**',
    ],
    // 74.26% at its first full run, 2026-12-18 (79.69% of covered mutants).
    floor: 74,
  },
  billing: {
    dir: 'services/billing',
    reads: SERVICE_READS,
    skip: [
      ...SERVICE_SKIP,
      // Reached by no unit test, or under 10 % at import level; the integration spec named tests it.
      // accounts.spec, erasure.spec: accounts, the peers' clients and the events they answer.
      'modules/accounts/account.mapper.ts',
      'modules/accounts/accounts.service.ts',
      'modules/catalog/**',
      'modules/identity/**',
      'modules/owner-verified/**',
      'modules/user-erased/**',
      // webhooks.spec: receiving, verifying and replaying Stripe's events.
      'modules/billing-events/billing-event.mapper.ts',
      'modules/billing-events/billing-events.service.ts',
      'modules/webhooks/webhooks.service.ts',
      'providers/payments/stripe-webhook.verifier.ts',
      // boosts.spec.
      'modules/boosts/boosts.service.ts',
      'modules/boosts-ledger/boosts-ledger.service.ts',
      // plans.spec.
      'modules/entitlements/domain/would-unpublish.ts',
      'modules/plans/plans.service.ts',
      'modules/system-plans/**',
    ],
    // 55.90% at its first full run, 2026-12-18 (71.36% of covered mutants).
    floor: 55,
  },
  analytics: {
    dir: 'services/analytics',
    reads: SERVICE_READS,
    skip: [
      ...SERVICE_SKIP,
      // Reached by no unit test, or under 10 % at import level; the integration spec named tests it.
      // The env schema: every integration spec's config parses it, and the services boot with it.
      'config/**',
      // events.spec.
      'modules/events/events.service.ts',
      // jobs.spec: the rollup, the flushes and the prune.
      'modules/scheduled/daily-rollup.job.ts',
      'modules/scheduled/heatmap-flush.job.ts',
      'modules/scheduled/raw-prune.job.ts',
      'modules/scheduled/runtime-flush.job.ts',
    ],
    // 55.92% at its first full run, 2026-12-18 (63.43% of covered mutants).
    floor: 55,
  },
  gateway: {
    dir: 'services/gateway',
    reads: SERVICE_READS,
    skip: [
      ...SERVICE_SKIP,
      // Reached by no unit test, or under 10 % at import level; the e2e specs named test it
      // (test/e2e/<name>.e2e.spec.ts).
      // account-links.
      'modules/email-change/**',
      'modules/email-webhooks/**',
      'modules/password/**',
      // account-links, admin, analytics.
      'modules/admin-recoveries/admin-recoveries.controller.ts',
      'modules/admin-recoveries/admin-recoveries.service.ts',
      'modules/admin-recoveries/dto/admin-recovery-response.dto.ts',
      'modules/admin-recoveries/dto/admin-recovery.dto.ts',
      'modules/roles/**',
      // account-links, admin, recoveries.
      'modules/admin-users/admin-users.controller.ts',
      'modules/admin-users/dto/admin-user-response.dto.ts',
      'modules/admin-users/dto/admin-user.dto.ts',
      // account-links, auth, google.
      'modules/auth/**',
      // admin.
      'modules/audit-logs/audit-logs.controller.ts',
      'modules/audit-logs/audit-logs.service.ts',
      'modules/audit-logs/dto/audit-log-response.dto.ts',
      'modules/audit-logs/dto/audit-log.dto.ts',
      // admin, analytics.
      'modules/catalog/catalog-service-grpc.client.ts',
      // analytics.
      'modules/admin-analytics/**',
      'modules/analytics/**',
      'modules/analytics-client/**',
      'modules/owner-stats/**',
      // analytics, boosts, catalog.
      'modules/places/dto/place-response.dto.ts',
      'modules/places/dto/place.dto.ts',
      'modules/places/places.controller.ts',
      'modules/places/places.service.ts',
      // app-links.
      'modules/app-links/**',
      // auth, billing, devices.
      'modules/dev/**',
      // auth, devices.
      'modules/devices/devices.controller.ts',
      'modules/devices/devices.service.ts',
      'modules/devices/dto/device-response.dto.ts',
      'modules/devices/dto/device.dto.ts',
      // billing.
      'modules/admin-plans/admin-plans.controller.ts',
      'modules/admin-plans/admin-plans.service.ts',
      'modules/admin-plans/dto/admin-plan-response.dto.ts',
      'modules/admin-plans/dto/admin-plan.dto.ts',
      'modules/owner-billing/**',
      'modules/stripe-webhooks/**',
      // billing, boosts.
      'modules/admin-billing/admin-billing.controller.ts',
      'modules/admin-billing/admin-billing.service.ts',
      'modules/admin-billing/dto/admin-billing-response.dto.ts',
      'modules/admin-billing/dto/admin-billing.dto.ts',
      'modules/billing/billing-service-grpc.client.ts',
      // billing, google, users.
      'modules/users/dto/legal-acceptance-response.dto.ts',
      'modules/users/dto/user-response.dto.ts',
      'modules/users/dto/user.dto.ts',
      'modules/users/users.controller.ts',
      'modules/users/users.service.ts',
      // boosts.
      'modules/owner-boosts/**',
      // boosts, catalog.
      'modules/admin-places/admin-places.controller.ts',
      'modules/admin-places/admin-places.service.ts',
      'modules/admin-places/dto/admin-place-response.dto.ts',
      'modules/admin-places/dto/admin-place.dto.ts',
      // boosts, submissions.
      'modules/owner-places/dto/owner-place-response.dto.ts',
      'modules/owner-places/dto/owner-place.dto.ts',
      'modules/owner-places/owner-places.controller.ts',
      'modules/owner-places/owner-places.service.ts',
      // catalog.
      'modules/codes/**',
      'modules/uploads/**',
      // catalog, offline, taxonomy.
      'modules/areas/**',
      // catalog, submissions, tours.
      'modules/qr/**',
      // catalog, taxonomy.
      'modules/categories/**',
      // catalog, tours.
      'modules/sync/**',
      // every e2e spec boots the app through it.
      'configure-app.ts',
      // hotset.
      'modules/i18n/**',
      // hotset, narration, pronunciations.
      'modules/narration/dto/narration-response.dto.ts',
      'modules/narration/dto/narration.dto.ts',
      'modules/narration/narration.controller.ts',
      'modules/narration/narration.service.ts',
      // narration.
      'modules/narration-client/**',
      // narration, pronunciations.
      'modules/admin-narration/admin-narration.controller.ts',
      'modules/admin-narration/admin-narration.service.ts',
      'modules/admin-narration/dto/admin-narration-response.dto.ts',
      'modules/admin-narration/dto/admin-narration.dto.ts',
      // notifications.
      'modules/notifications/**',
      // offline.
      'modules/admin-map-packs/admin-map-packs.controller.ts',
      'modules/admin-map-packs/admin-map-packs.service.ts',
      'modules/admin-map-packs/dto/admin-map-pack-response.dto.ts',
      'modules/admin-map-packs/dto/admin-map-pack.dto.ts',
      'modules/favorites/**',
      'modules/offline/**',
      // owner-registration.
      'modules/admin-owner-registrations/admin-owner-registrations.controller.ts',
      'modules/admin-owner-registrations/admin-owner-registrations.service.ts',
      'modules/admin-owner-registrations/dto/admin-owner-registration-response.dto.ts',
      'modules/admin-owner-registrations/dto/admin-owner-registration.dto.ts',
      'modules/owner-registration/dto/owner-registration-response.dto.ts',
      'modules/owner-registration/dto/owner-registration.dto.ts',
      'modules/owner-registration/owner-registration.controller.ts',
      'modules/owner-registration/owner-registration.service.ts',
      // pronunciations.
      'modules/admin-corrections/**',
      'modules/admin-localizations/admin-localizations.controller.ts',
      'modules/admin-localizations/admin-localizations.service.ts',
      'modules/admin-localizations/dto/admin-localization-response.dto.ts',
      'modules/admin-localizations/dto/admin-localization.dto.ts',
      'modules/admin-pronunciations/admin-pronunciations.controller.ts',
      'modules/admin-pronunciations/admin-pronunciations.service.ts',
      'modules/admin-pronunciations/dto/admin-pronunciation-response.dto.ts',
      'modules/admin-pronunciations/dto/admin-pronunciation.dto.ts',
      // recoveries.
      'modules/account-recoveries/**',
      // route-contract.
      'modules/identity/dto/owner-contact.dto.ts',
      'modules/identity/identity-service-grpc.client.ts',
      // sockets.
      'redis-io.adapter.ts',
      // submissions.
      'modules/admin-submissions/**',
      'modules/owner-submissions/**',
      // taxonomy.
      'modules/admin-areas/admin-areas.controller.ts',
      'modules/admin-areas/admin-areas.service.ts',
      'modules/admin-areas/dto/admin-area-response.dto.ts',
      'modules/admin-areas/dto/admin-area.dto.ts',
      'modules/admin-categories/admin-categories.controller.ts',
      'modules/admin-categories/admin-categories.service.ts',
      'modules/admin-categories/dto/admin-category-response.dto.ts',
      'modules/admin-categories/dto/admin-category.dto.ts',
      // tours.
      'modules/admin-tours/**',
      'modules/tours/**',
    ],
    // 71.72% at its first full run, 2026-12-18 (79.12% of covered mutants), its unit specs only.
    floor: 71,
  },
  'nest-common': {
    reads: ['/packages/contracts/src'],
    skip: [
      // Fixtures and fakes the services' specs import (`@wayfare/nest-common/testing`).
      'testing/**',
      // Reached by no unit test, or under 10 % at import level; the suite named tests it.
      // The services' seed specs (identity's, catalog's, billing's).
      'config/seeds.ts',
      // Each service's readiness and the system tests.
      'grpc/grpc-health.controller.ts',
      // Each service's prune jobs' integration specs.
      'jobs/prune.ts',
      // Loaded by each service's instrumentation.ts at boot; CI's images job.
      'observability/instrumentation.ts',
    ],
    // 71.84% at its first full run, 2026-12-18 (78.50% of covered mutants).
    floor: 71,
  },
  'api-client': {
    reads: ['/packages/contracts/src'],
    // Orval's output, generated from openapi.json: not code this repo writes.
    skip: ['generated/**'],
    // 90.72% at its first full run, 2026-12-18 (every mutant covered).
    floor: 90,
  },
  i18n: {
    reads: ['/packages/contracts/src'],
    // The ICU argument types, generated from the locales (pnpm i18n:types).
    skip: ['generated/**'],
    // 75.04% at its first full run, 2026-12-18 (77.24% of covered mutants).
    floor: 75,
  },
  web: {
    dir: 'apps/web',
    reads: [...SERVICE_READS, '/packages/api-client/src', '/packages/ui/src'],
    // `.tsx` is never mutated (the screens suites and the flows prove the UI).
    skip: [
      'testing/**',
      // Reached by no unit test, or under 10 % at import level: Next.js loads it at boot (the
      // screens stack); the theme's values only the screens suite draws.
      'instrumentation.ts',
      'theme.ts',
    ],
    // 79.14% at its first full run, 2026-12-19 (80.60% of covered mutants).
    floor: 79,
  },
  console: {
    dir: 'apps/console',
    reads: [...SERVICE_READS, '/packages/api-client/src', '/packages/ui/src'],
    skip: [
      'testing/**',
      // Reached by no unit test, or under 10 % at import level; the screens that use them, and the
      // console's Playwright suites, test them: the audit reads' query keys, the role-code
      // comparison, and the theme cookie's constants.
      'content/history-key.ts',
      'operations/role-codes.ts',
      'theme.ts',
    ],
    // 84.01% at its first full run, 2026-12-19 (85.30% of covered mutants).
    floor: 84,
  },
  mobile: {
    dir: 'apps/mobile',
    // Its unit project resolves React through the web app's copy (vitest.config.mts).
    reads: [
      ...SERVICE_READS,
      '/packages/api-client/src',
      '/packages/ui/src',
      '/apps/web/package.json',
    ],
    skip: [
      'testing/**',
      // Written by scripts/build-notification-artwork.mjs: not code this repo writes.
      '**/generated/**',
      // Under 10 % at import level: the language picker's flows (Maestro) test the list.
      'i18n/languages.ts',
    ],
    // 86.95% at its first full run, 2026-12-19 (87.19% of covered mutants), without the two files
    // skipped since.
    floor: 86,
  },
};

const name = process.env.MUTATION_PACKAGE;
if (!(name in PACKAGES)) {
  throw new Error(
    `MUTATION_PACKAGE must be one of ${Object.keys(PACKAGES).join(', ')}, not "${name}"`,
  );
}
const target = PACKAGES[name];
const reports = `reports/mutation/${name}`;
const dir = target.dir ?? `packages/${name}`;
const keep = [
  '/package.json',
  '/vitest.config.mts',
  '/vitest.setup.ts',
  `/${dir}`,
  ...target.reads,
];

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: 'vitest',
  plugins: ['@stryker-mutator/vitest-runner'],
  coverageAnalysis: 'perTest',
  // Leave the sandbox's files as they are: SWC never type-checks, and a `// @ts-nocheck` Stryker
  // would prepend breaks the specs that compare generated files byte for byte (i18n's types).
  disableTypeChecks: false,
  concurrency: 2,
  mutate: [
    `${dir}/src/**/*.ts`,
    `!${dir}/src/**/*.spec.ts`,
    `!${dir}/src/**/index.ts`,
    ...target.skip.map((file) => `!${dir}/src/${file}`),
  ],
  // Everything is ignored, then the paths in `keep` are let back in.
  ignorePatterns: [
    '/*',
    '/packages/*',
    '/services/*',
    '/apps/*',
    ...keep.map((path) => `!${path}`),
    'dist',
    '.next',
    '/apps/mobile/android',
    '/apps/mobile/ios',
    '/apps/mobile/google-services.json',
  ],
  tempDirName: join(homedir(), '.cache', 'wayfare-stryker'),
  incremental: true,
  incrementalFile: `${reports}/incremental.json`,
  thresholds: { break: target.floor },
  reporters: ['html', 'json', 'clear-text', 'progress'],
  htmlReporter: { fileName: `${reports}/index.html` },
  jsonReporter: { fileName: `${reports}/mutation.json` },
};
