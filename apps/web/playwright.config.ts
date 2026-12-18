import { defineConfig, devices } from '@playwright/test';
import { BROWSER_WS } from './e2e/screens/browser';
import { GATEWAY, SCREENS_STACK, WEB } from './e2e/support/stack';

/**
 * The tourist web app's end to end (K15, conventions §12.8), against a running stack, one worker —
 * the rate limits and the mail are shared — and a development build, which carries the fake Google
 * hook. Two projects, as the console's:
 *
 * - `chromium`, the flows (e2e/*.spec.ts), in this machine's Chromium: `pnpm e2e`.
 * - `screens` (e2e/screens/), every state of every frame: axe and the scroll check at three widths
 *   in light and dark, and a baseline named by its frame, drawn by the pinned Playwright image. It
 *   needs the fresh screens stack, with the web on 5184: `pnpm test:screens` (e2e/README.md).
 */
const port = new URL(WEB).port;

// A production build's own output is printed only if it fails: Next writes a type error to stdout,
// which the webServer's default `stdout: 'ignore'` would drop, leaving "Failed to type check." alone.
const quietBuild = (build: string): string =>
  `log=$(mktemp) && (${build} > "$log" 2>&1 || { cat "$log" >&2; rm -f "$log"; exit 1; }) && rm -f "$log"`;

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: { animations: 'disabled', caret: 'hide' },
  },
  snapshotPathTemplate: '{testDir}/screens/__screenshots__/{arg}{ext}',
  // On CI a JSON report too: a test that passed only on its retry is read from it (e2e.yml), so a
  // flaky run keeps its evidence instead of passing in silence.
  // A passing run prints only the reporter's lines: no advice about slow files.
  reportSlowTests: null,
  reporter:
    process.env.CI === undefined
      ? 'list'
      : [
          ['list'],
          ['html', { open: 'never' }],
          ['json', { outputFile: 'test-results/results.json' }],
        ],
  use: {
    baseURL: WEB,
    locale: 'en-US',
    trace: 'retain-on-failure',
    viewport: { width: 360, height: 800 },
    timezoneId: 'Asia/Ho_Chi_Minh',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: 'screens/**',
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 800 } },
    },
    {
      name: 'screens',
      testMatch: 'screens/**/*.screen.ts',
      timeout: 900_000,
      retries: 1,
      expect: {
        timeout: 30_000,
        toHaveScreenshot: { animations: 'disabled', caret: 'hide' },
      },
      use: {
        browserName: 'chromium',
        connectOptions: { wsEndpoint: BROWSER_WS, exposeNetwork: '<loopback>' },
        // Grayscale text: LCD (subpixel) anti-aliasing puts colored fringes on glyph edges that
        // round differently from one host to another, even in the same image, so a baseline drawn
        // on one machine moved by a few pixels on CI's. Sent to the server with the connection.
        launchOptions: { args: ['--disable-lcd-text'] },
        reducedMotion: 'reduce',
        timezoneId: 'Asia/Ho_Chi_Minh',
      },
    },
  ],
  webServer: {
    // `E2E_PRODUCTION=1`: a production build, whose service worker the offline flow needs (K11).
    // The screens: a production build that keeps the development aids and has no worker
    // (`NEXT_PUBLIC_DEV_TOOLS=1`, src/env.ts) — a development server holds every compiled route in
    // memory, gigabytes over a run, and a machine that swaps misses the gateway's deadlines.
    command:
      process.env.E2E_PRODUCTION === '1' || SCREENS_STACK
        ? `${quietBuild('pnpm build')} && pnpm exec next start --port ${port}`
        : `pnpm exec next dev --port ${port}`,
    url: `${WEB}/settings`,
    reuseExistingServer: true,
    timeout: process.env.E2E_PRODUCTION === '1' || SCREENS_STACK ? 600_000 : 120_000,
    // The screens' own stack has its own web app: its own build folder and its gateway.
    env: SCREENS_STACK
      ? {
          NEXT_DIST_DIR: '.next-screens',
          NEXT_PUBLIC_API_ORIGIN: GATEWAY,
          GATEWAY_INTERNAL_URL: GATEWAY,
          // The screens stack's bucket (its own port), for the pages' Content Security Policy.
          MEDIA_ORIGINS: 'http://localhost:24443',
          NEXT_PUBLIC_DEV_TOOLS: '1',
        }
      : {},
  },
});
