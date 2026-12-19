import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

const root = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/**
 * SWC with decorator metadata: Vitest's default transform emits none, and Nest's DI would then
 * resolve `undefined` in a way that looks like a broken provider (conventions §17.2).
 */
const swcPlugin = (): Plugin =>
  swc.vite({
    tsconfigFile: false,
    module: { type: 'es6' },
    jsc: {
      target: 'es2023',
      parser: { syntax: 'typescript', decorators: true },
      transform: {
        legacyDecorator: true,
        decoratorMetadata: true,
        useDefineForClassFields: false,
        // A component a spec renders compiles as the apps do: React's automatic JSX runtime.
        react: { runtime: 'automatic' },
      },
      keepClassNames: true,
    },
  }) as Plugin;

/** Workspace packages resolve to source, so `test` needs no build. Exact matches only. */
const alias = [
  { find: /^@wayfare\/contracts$/, replacement: root('./packages/contracts/src/index.ts') },
  {
    find: /^@wayfare\/contracts\/grpc$/,
    replacement: root('./packages/contracts/src/grpc/index.ts'),
  },
  {
    find: /^@wayfare\/contracts\/testing$/,
    replacement: root('./packages/contracts/src/testing/index.ts'),
  },
  // Specs reach the client's transport, not its 700 generated files.
  { find: /^@wayfare\/api-client$/, replacement: root('./packages/api-client/src/fetch.ts') },
  { find: /^@wayfare\/core$/, replacement: root('./packages/core/src/index.ts') },
  { find: /^@wayfare\/i18n$/, replacement: root('./packages/i18n/src/index.ts') },
  { find: /^@wayfare\/nest-common$/, replacement: root('./packages/nest-common/src/index.ts') },
  {
    find: /^@wayfare\/nest-common\/storage$/,
    replacement: root('./packages/nest-common/src/providers/storage/index.ts'),
  },
  {
    find: /^@wayfare\/nest-common\/testing$/,
    replacement: root('./packages/nest-common/src/testing/index.ts'),
  },
];

const unit = (
  name: string,
  dir: string,
  include: string[],
  extra: { alias?: typeof alias; inline?: RegExp[]; dedupe?: string[] } = {},
) => ({
  plugins: [swcPlugin()],
  resolve: { alias: [...(extra.alias ?? []), ...alias], dedupe: extra.dedupe },
  test: {
    name: `unit:${name}`,
    root: root(dir),
    include,
    environment: 'node',
    setupFiles: [root('./vitest.setup.ts')],
    env: { OTEL_SDK_DISABLED: 'true' },
    ...(extra.inline ? { server: { deps: { inline: extra.inline } } } : {}),
  },
});

/**
 * A service's integration suites against its real `_test` database (conventions §17.2): one global
 * setup per service, which reads its own `.env` and never writes `process.env`; the suites run
 * serially, since they share the database.
 */
const integration = (name: string, include: string[]) => ({
  plugins: [swcPlugin()],
  resolve: { alias },
  test: {
    name: `integration:${name}`,
    root: root(`./services/${name}`),
    include,
    environment: 'node',
    globalSetup: ['test/setup/global-setup.ts'],
    setupFiles: [
      root('./vitest.setup.ts'),
      root('./vitest.integration.setup.ts'),
      'test/setup/env.ts',
    ],
    // @google-cloud/storage's request stream (teeny-request@11.0.1) puts more than ten listeners
    // on one short-lived PassThrough per call: not ours, not a leak, and it fills the run's
    // output. Quiet in the integration runs only; the services keep the warning.
    execArgv: ['--disable-warning=MaxListenersExceededWarning'],
    env: { OTEL_SDK_DISABLED: 'true' },
    // One database: suites run serially (conventions §17.2).
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});

/**
 * The mobile app's specs render its hooks (`@wayfare/ui/testing`) with the web's React and
 * `react-dom` (React Native's React has no `react-dom` of its own version), and read `react-native`
 * from a fake: its real entry is Flow, which only Metro reads. zustand and React Query are inlined,
 * so they share it.
 */
const fromWeb = createRequire(root('./apps/web/package.json'));
const mobileTest = {
  alias: [
    { find: /^react$/, replacement: fromWeb.resolve('react') },
    { find: /^react\/jsx-runtime$/, replacement: fromWeb.resolve('react/jsx-runtime') },
    { find: /^react-dom\/client$/, replacement: fromWeb.resolve('react-dom/client') },
    { find: /^react-native$/, replacement: root('./apps/mobile/src/testing/react-native.ts') },
  ],
  inline: [/zustand/, /@tanstack\/react-query/, /react-i18next/, /@wayfare\/ui/],
  // The app's own React Query for `@wayfare/ui/testing`'s provider too: one copy, one context.
  dedupe: ['@tanstack/react-query'],
};

/**
 * The source the coverage figure counts: every app's, service's and package's `src`, and the
 * mobile app's routes and its native modules' bindings, which live beside it. Each tier's run
 * adds the files no test loaded, at 0 %, looking from each project's root, so the globs are
 * relative to it.
 */
export const coverageInclude = ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}', 'modules/*/src/**/*.ts'];

/**
 * What isn't counted, each for its reason: nothing is left out for being hard to test.
 * SonarCloud's `sonar.coverage.exclusions` names the same globs, so no braces here
 * (packages/config/guards/coverage-exclusions.spec.ts).
 */
export const coverageExclude = [
  // Not ours.
  '**/node_modules/**',
  // The tests themselves.
  '**/*.spec.ts',
  '**/*.spec.tsx',
  // Generated: the gRPC code, the i18n argument types, the API client's operations.
  '**/generated/**',
  // Bootstrap: a process's start and its tracing, run by the stack, not by a test.
  '**/src/main.ts',
  '**/src/instrumentation.ts',
  // Next.js's `.well-known` route handlers: the include globs never match a dot folder. Each is a
  // one-line call into a counted module beside the pages (`src/app-links.ts`).
  '**/src/app/.well-known/**',
  // Nest's module wiring: declarations, no logic.
  '**/*.module.ts',
  // Operators' scripts (seeding the system rows, recovery), run by hand.
  '**/src/scripts/**',
  // Test support: shared fixtures and fakes the specs import, and core's GPS trace generator.
  '**/src/testing/**',
  'packages/core/src/geofence/trace-generator.ts',
  // The system tests: a test suite of their own, run against a stack, never a source to cover.
  'packages/system-tests/**',
  // Type-only.
  '**/*.d.ts',
  // The UI's pages, screens, layouts and components: proved by the screens suites, the flows and
  // Maestro. A decision doesn't hide in one: it goes in a `.ts` beside it, which counts.
  'apps/**/*.tsx',
  'packages/ui/**/*.tsx',
];

/**
 * The project's bar: 90 % of lines and branches over its logic, every package having reached it.
 * It is never lowered. A new file is held by SonarCloud's 80 % on new code and the rule for tests
 * (conventions §17.2), so a well-tested file at 92 % never fails a pull request. Checked on the
 * merged report alone (`pnpm coverage:report`): one tier by itself is short of it.
 */
const coverageBar = { lines: 90, branches: 90 };

/**
 * Under Stryker (`pnpm mutation:<package>`), only that package's unit project: its Vitest runner has
 * no project option, and every other project would run for each mutant. Unset, every project.
 */
const mutationProject = process.env.MUTATION_PACKAGE;
const onlyForMutation = <T extends { test?: { name?: string } }>(projects: T[]): T[] =>
  mutationProject === undefined
    ? projects
    : projects.filter((project) => project.test?.name === `unit:${mutationProject}`);

export default defineConfig({
  test: {
    // Both tiers write a blob report (`test:coverage`, `test:integration:coverage`); the merge
    // makes one lcov, which SonarCloud reads in CI's `sonar` job (architecture §12).
    coverage: {
      provider: 'v8',
      include: coverageInclude,
      exclude: coverageExclude,
      thresholds: process.argv.includes('--merge-reports') ? coverageBar : {},
      reporter: ['text-summary', 'json-summary', 'html', 'lcov'],
    },
    projects: onlyForMutation([
      unit('contracts', './packages/contracts', ['src/**/*.spec.ts']),
      unit('core', './packages/core', ['src/**/*.spec.ts']),
      unit('nest-common', './packages/nest-common', ['src/**/*.spec.ts']),
      unit('i18n', './packages/i18n', ['src/**/*.spec.ts']),
      unit('mobile', './apps/mobile', ['src/**/*.spec.ts'], mobileTest),
      unit('console', './apps/console', ['src/**/*.spec.ts', 'e2e/screens/*.spec.ts']),
      unit('web', './apps/web', ['src/**/*.spec.ts', 'e2e/screens/*.spec.ts']),
      unit('ui', './packages/ui', ['src/**/*.spec.ts']),
      unit('design-tokens', './packages/design-tokens', ['src/**/*.spec.ts']),
      unit('api-client', './packages/api-client', ['src/**/*.spec.ts']),
      unit('identity', './services/identity', ['src/**/*.spec.ts']),
      unit('catalog', './services/catalog', ['src/**/*.spec.ts', 'prisma/seed/**/*.spec.ts']),
      unit('narration', './services/narration', ['src/**/*.spec.ts']),
      unit('billing', './services/billing', ['src/**/*.spec.ts']),
      unit('analytics', './services/analytics', ['src/**/*.spec.ts']),
      // Its e2e specs boot the whole app, so under Stryker each mutant would rerun them all: mutation
      // measures the unit tier, as for every service, and the e2e proves the rest.
      unit(
        'gateway',
        './services/gateway',
        mutationProject === 'gateway'
          ? ['src/**/*.spec.ts']
          : ['src/**/*.spec.ts', 'test/e2e/**/*.spec.ts'],
      ),
      unit('config', './packages/config', ['markdownlint/**/*.spec.ts']),
      // Repo-wide rules as tests (conventions §17.4); also a named step in pr.yml.
      unit('guards', './packages/config', ['guards/**/*.spec.ts']),
      // The built services together, over HTTP only (pnpm test:system): never in `unit:*`.
      {
        resolve: { alias },
        test: {
          name: 'system',
          root: root('./packages/system-tests'),
          include: ['src/**/*.system.ts'],
          globalSetup: ['src/global-setup.ts'],
          environment: 'node',
          testTimeout: 90_000,
          hookTimeout: 60_000,
        },
      },
      integration('identity', ['test/integration/**/*.spec.ts', 'test/contract/**/*.spec.ts']),
      integration('catalog', ['test/integration/**/*.spec.ts']),
      integration('narration', ['test/integration/**/*.spec.ts']),
      integration('billing', ['test/integration/**/*.spec.ts']),
      integration('analytics', ['test/integration/**/*.spec.ts']),
    ]),
  },
});
