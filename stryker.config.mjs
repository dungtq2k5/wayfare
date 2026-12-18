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
    reads: ['/packages/contracts/src', '/packages/nest-common/src', '/packages/i18n'],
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
