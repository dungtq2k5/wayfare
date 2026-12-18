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
