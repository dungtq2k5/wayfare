// Every message as Hermes formats it. Node has the whole of Intl, so the app's polyfills never
// install under the other specs; here the two APIs Hermes lacks are removed first, the app's own
// polyfill module is loaded, and every message with a placeholder or a plural is formatted in each
// bundled locale, as i18next-icu does on the phone. A message that can't be formatted comes back
// raw, braces and all.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const BUNDLE = ['en', 'vi', 'zh-Hans', 'ja', 'ko'] as const;
const messagesOf = (locale: string): Record<string, string> =>
  require(`@wayfare/i18n/locales/${locale}/tourist.json`) as Record<string, string>;

const native = { Locale: Intl.Locale, PluralRules: Intl.PluralRules };
type Formatter = (
  locale: string,
  key: string,
  message: string,
  args: Record<string, unknown>,
) => string;
let format: Formatter;
let astOf: (message: string) => unknown[];

/** Values for every argument a message names: a number for plurals and numbers, `other` for selects. */
function argsOf(
  ast: readonly unknown[],
  into: Record<string, unknown> = {},
): Record<string, unknown> {
  for (const node of ast as {
    type: number;
    value?: string;
    options?: Record<string, { value: unknown[] }>;
  }[]) {
    const name = node.value ?? '';
    if (node.type === 1) into[name] ??= 'x';
    if (node.type === 2 || node.type === 6) into[name] = 2;
    if (node.type === 3 || node.type === 4) into[name] = new Date(0);
    if (node.type === 5) into[name] = 'other';
    if (node.type === 8) into[name] = (chunks: string[]) => chunks.join('');
    for (const option of Object.values(node.options ?? {})) argsOf(option.value, into);
  }
  return into;
}

beforeAll(async () => {
  // What Hermes doesn't have.
  Reflect.deleteProperty(Intl, 'Locale');
  Reflect.deleteProperty(Intl, 'PluralRules');
  await import('./intl');
  const { default: i18next } = await import('i18next');
  const { default: ICU } = await import('i18next-icu');
  const { IntlMessageFormat } = await import('intl-messageformat');
  const instance = i18next.createInstance();
  await instance.use(ICU).init({
    lng: 'en',
    resources: {},
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  // Its own key per message: i18next-icu keeps one formatter per language and key.
  format = (locale, key, message, args) => {
    instance.addResource(locale, 'translation', key, message);
    // Any key: the messages here are read from the files, not the app's typed resources.
    const t = instance.getFixedT(locale) as unknown as (
      k: string,
      a: Record<string, unknown>,
    ) => string;
    return t(key, args);
  };
  astOf = (message) => new IntlMessageFormat(message, 'en').getAst();
});

afterAll(() => {
  Object.assign(Intl, native);
});

describe("every message on Hermes' Intl (ICU through the app's polyfills)", () => {
  it.each(BUNDLE)(
    'formats every %s message with a placeholder or a plural, leaving no brace',
    (locale) => {
      const unformatted = Object.entries(messagesOf(locale))
        .filter(([, message]) => message.includes('{'))
        .filter(([key, message]) =>
          format(locale, key, message, argsOf(astOf(message))).includes('{'),
        )
        .map(([key]) => key);
      expect(unformatted).toEqual([]);
    },
  );

  it.each(['zh-Hant', 'es-MX', 'fr-CA'])(
    'a %s plural, as a long-tail bundle would carry',
    (locale) => {
      expect(format(locale, 'plural', '{count, plural, other {# x}}', { count: 2 })).toBe('2 x');
    },
  );
});

describe('the polyfills load in the order they need', () => {
  it('Intl.Locale before Intl.PluralRules, then the plural data', () => {
    const source = readFileSync(fileURLToPath(new URL('./intl.ts', import.meta.url)), 'utf8');
    const at = (text: string) => source.indexOf(text);
    expect(at("'@formatjs/intl-locale/polyfill")).toBeGreaterThan(-1);
    expect(at("'@formatjs/intl-locale/polyfill")).toBeLessThan(
      at("'@formatjs/intl-pluralrules/polyfill"),
    );
    expect(at("'@formatjs/intl-pluralrules/polyfill")).toBeLessThan(
      at("'@formatjs/intl-pluralrules/locale-data/"),
    );
  });
});
