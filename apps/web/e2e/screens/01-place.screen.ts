// A Place from a code (round 37's WQ1–WQ4, WQ6, and WQ1b's phone too old for the app) and languages (WL1–WL2b).
import { expect, test } from '../support/test';
import { admin } from '../support/places';
import { resetRateLimits } from '../support/stack';
import { state } from '../support/state';
import { language, slowAudio } from './helpers';
import { from, look, tabsThrough } from './look';

test.beforeEach(() => resetRateLimits());

test('WQ1 the Place’s page', async ({ page }) => {
  await page.goto(`/p/${state().church.code}`);
  await expect(page.getByRole('button', { name: /^Play the story/ })).toBeVisible();
  await look(page, 'wq1-place', { extra: ['720', '1440'] });
  await from(page);
  await tabsThrough(page, [/^Save to favourites$/, /^Play the story/]);
});

test.describe('on an Android older than the app installs on (7.0)', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (Linux; Android 6.0.1; SM-G920F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Mobile Safari/537.36',
  });
  test('WQ1b the app needs Android 7', async ({ page }) => {
    await page.goto(`/p/${state().church.code}`);
    await expect(page.getByText(/^The app needs Android 7 or newer\./)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open in the app' })).toHaveCount(0);
    await look(page, 'wq1b-android-too-old');
  });
});

test('WQ2 playing', async ({ page }) => {
  await slowAudio(page);
  await page.goto(`/p/${state().church.code}`);
  await page.getByRole('button', { name: /^Play the story/ }).click();
  await expect(page.getByText(/^Playing ·/)).toBeVisible();
  await look(page, 'wq2-playing');
});

test('WQ3 not in your language', async ({ page, context }) => {
  // A long-tail language not written for this Place: English, said so, the audio's language named.
  await language(context, 'fr');
  await page.goto(`/p/${state().church.code}`);
  await expect(page.getByRole('button', { name: /anglais|English/i }).first()).toBeVisible();
  await look(page, 'wq3-not-in-your-language');
});

test('WQ4 no longer on Wayfare', async ({ page }) => {
  // *Near here* lists only Places whose story is ready in the page's language, and the seed's are
  // still being translated when the run starts: the frame waits until no narration job is left.
  const actor = await admin();
  await expect
    .poll(
      async () => {
        let left = 0;
        for (const status of ['RUNNING', 'QUEUED']) {
          const { meta } = await actor.call<{ meta: { total: number } }>(
            'GET',
            `/admin/narration/jobs?status=${status}&pageSize=1`,
          );
          left += meta.total;
        }
        return left;
      },
      { timeout: 600_000, intervals: [5_000] },
    )
    .toBe(0);
  await page.goto(`/p/${state().gone.code}`);
  await expect(
    page.getByRole('heading', { name: 'This place is no longer on Wayfare' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Near here' })).toBeVisible();
  await look(page, 'wq4-no-longer-listed');
});

test.describe('a browser in a language Wayfare doesn’t speak', () => {
  test.use({ locale: 'sw-KE' });
  test('WQ6 first visit’s language', async ({ page }) => {
    await page.goto(`/p/${state().church.code}`);
    await expect(page.getByText(/^Shown in English — your browser's language/)).toBeVisible();
    await look(page, 'wq6-first-visit-language');
  });
});

test('WL1 the language picker', async ({ page }) => {
  await page.goto('/map');
  await page.getByRole('button', { name: /^Language/ }).click();
  await expect(page.getByRole('listbox', { name: 'Language' })).toBeVisible();
  // Each script's face loads lazily, a subset at a time, once its text is drawn: the picker's own
  // names are loaded before the frame, so no capture catches a glyph in another script's face.
  await page.evaluate(() =>
    Promise.all(
      [
        ['Noto Sans JP', '日本語'],
        ['Noto Sans KR', '한국어'],
        ['Noto Sans SC', '简体中文'],
        ['Noto Sans TC', '繁體中文'],
      ].map(([family, text]) => document.fonts.load(`400 16px "${family}"`, text)),
    ),
  );
  await look(page, 'wl1-language-picker', { extra: ['720', '1440'], viewportOnly: true });
  // The options keep one Tab stop between them (the chosen language) and the arrows move within;
  // the list holds focus only by script, never as a Tab stop of its own.
  const list = page.getByRole('listbox', { name: 'Language' });
  await expect(list).toHaveAttribute('tabindex', '-1');
  await page.getByRole('option', { name: /English/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator(':focus')).toHaveAttribute('role', 'option');
  await expect(page.locator(':focus')).not.toHaveAccessibleName(/English/);
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator(':focus')).not.toHaveAttribute('role', 'listbox');
});

test('WL2 switching while a story plays', async ({ page }) => {
  await slowAudio(page);
  await page.goto(`/p/${state().church.code}`);
  await page.getByRole('button', { name: /^Play the story/ }).click();
  await expect(page.getByText(/^Playing ·/)).toBeVisible();
  await page.getByRole('button', { name: /^Language/ }).click();
  await page.getByRole('option', { name: /日本語/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.getByRole('button', { name: /日本語|Japanese/ }).first()).toBeVisible();
  await look(page, 'wl2-switching-while-playing');
});

test('WL2b a language the story isn’t in yet', async ({ page, context }) => {
  await language(context, 'de');
  await page.goto(`/p/${state().opera.code}`);
  await expect(page.getByRole('button', { name: /Englisch|English/i }).first()).toBeVisible();
  await look(page, 'wl2b-not-in-the-language-yet');
});
