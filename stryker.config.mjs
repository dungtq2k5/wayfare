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
