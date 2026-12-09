import { createHash } from 'node:crypto';
// The check that keeps "You have  places" out of production (rdm-spec N-6).
import { describe, expect, it } from 'vitest';
import { icuArguments, icuArgumentTypes, sameIcuArguments } from './icu-arguments';
import { committedLocales } from './client';
import {
  bundleSourceHash,
  NAMESPACES,
  readBundle,
  readUiBundle,
  sourceHashOf,
  UI_NAMESPACES,
} from './locales';

/** Every string in a bundle, flat or nested (email), with its path. */
function strings(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) =>
    strings(inner, path === '' ? key : `${path}.${key}`),
  );
}

/** The bodies of a message's `one {…}` branches, nested arguments and all. */
function oneBranches(message: string): string[] {
  const bodies: string[] = [];
  for (const match of message.matchAll(/(?<![\w=])one\s*\{/g)) {
    let depth = 1;
    let at = match.index + match[0].length;
    const start = at;
    for (; at < message.length && depth > 0; at++) {
      if (message[at] === '{') depth++;
      else if (message[at] === '}') depth--;
    }
    bodies.push(message.slice(start, at - 1));
  }
  return bodies;
}

describe('icuArgumentTypes', () => {
  it('reads a doubled apostrophe as a literal one, and an unclosed brace to the message’s end', () => {
    expect([...icuArgumentTypes("It''s {name}")]).toEqual([
      ['name', { kind: 'plain', options: [] }],
    ]);
    expect([...icuArgumentTypes('Hello {name')]).toEqual([
      ['name', { kind: 'plain', options: [] }],
    ]);
  });

  it('reads a select’s options, a quoted brace in one as text and an argument in one as an argument', () => {
    expect([...icuArgumentTypes("{g, select, a {It'{'s {x}} other {y}}")]).toEqual([
      ['g', { kind: 'select', options: ['a', 'other'] }],
      ['x', { kind: 'plain', options: [] }],
    ]);
  });

  it('keeps the more specific kind of an argument seen twice, and joins two selects’ options', () => {
    expect(icuArgumentTypes('{g} then {g, select, a {A} other {B}}').get('g')).toEqual({
      kind: 'select',
      options: ['a', 'other'],
    });
    expect(
      icuArgumentTypes('{g, select, a {A} other {B}} and {g, select, b {C} other {D}}').get('g'),
    ).toEqual({ kind: 'select', options: ['a', 'other', 'b'] });
  });

  it('reads a quoted option name as its text, in a select and a plural alike', () => {
    expect(icuArgumentTypes("{g, select, 'a' {one} b {two}}").get('g')).toEqual({
      kind: 'select',
      options: ['a', 'b'],
    });
    expect(
      [...icuArgumentTypes("{n, plural, 'x' one {# of {total}} other {#}}")].map(([name]) => name),
    ).toEqual(['n', 'total']);
  });

  it('keeps a select when the same argument is later seen plain, and reads a quoted type as no type', () => {
    expect(icuArgumentTypes('{g, select, a {A} other {B}} then {g}').get('g')?.kind).toBe('select');
    expect(icuArgumentTypes("{n, 'number', x}").get('n')?.kind).toBe('plain');
  });

  it('reads no argument in a number’s skeleton or a quoted date style', () => {
    expect([...icuArgumentTypes('{n, number, ::currency/{x}}')]).toEqual([
      ['n', { kind: 'number', options: [] }],
    ]);
    expect([...icuArgumentTypes("{n, date, 'short' }")]).toEqual([
      ['n', { kind: 'date', options: [] }],
    ]);
  });
});

describe('icuArguments', () => {
  it('reads plain, typed and nested arguments, and ignores quoted braces', () => {
    expect(icuArguments('Hello {name}')).toEqual(new Set(['name']));
    expect(icuArguments('{count, plural, one {# place} other {# places}}')).toEqual(
      new Set(['count']),
    );
    expect(icuArguments('{count, plural, other {# of {total}}}')).toEqual(
      new Set(['count', 'total']),
    );
    // ICU quoting runs to the closing apostrophe; an unclosed one quotes the rest of the message.
    expect(icuArguments("A literal '{brace}' and {name}")).toEqual(new Set(['name']));
    expect(icuArguments("Unclosed '{brace} and {name}")).toEqual(new Set());
    expect(icuArguments('no arguments at all')).toEqual(new Set());
  });
});

describe('sameIcuArguments', () => {
  it('passes a faithful translation and refuses a dropped or invented placeholder', () => {
    expect(sameIcuArguments('You have {count} places', 'Bạn có {count} địa điểm')).toBe(true);
    expect(sameIcuArguments('You have {count} places', 'Bạn có  địa điểm')).toBe(false);
    expect(sameIcuArguments('Hello {name}', 'Xin chào {name} {title}')).toBe(false);
    // The same arguments in another order are still the same arguments.
    expect(sameIcuArguments('{a} then {b}', '{b} sau {a}')).toBe(true);
    // As many arguments, one renamed: not the same.
    expect(sameIcuArguments('{a} {b}', '{a} {c}')).toBe(false);
  });
});

describe('the shipped UI bundles', () => {
  it.each(
    UI_NAMESPACES.flatMap((ns) =>
      committedLocales(ns)
        .filter((locale) => locale !== 'en')
        .map((locale) => [ns, locale] as const),
    ),
  )('%s: %s carries every English key, with the same arguments and some text', (ns, locale) => {
    const source = readUiBundle('en', ns);
    const translated = readUiBundle(locale, ns);
    const byKey = (left: string, right: string) => left.localeCompare(right);
    expect(Object.keys(translated).sort(byKey)).toEqual(Object.keys(source).sort(byKey));
    for (const [key, message] of Object.entries(source)) {
      expect(sameIcuArguments(message, translated[key]!), key).toBe(true);
      // An empty English piece (a sentence's tail) may stay empty; any other text may not.
      if (message.trim() !== '') expect(translated[key]!.trim(), key).not.toBe('');
    }
  });

  it.each(UI_NAMESPACES)(
    '%s: no plural branch is `one` in a locale that never puts 1 in `one`',
    (ns) => {
      // Vietnamese, Japanese, Chinese and Korean read 1 as `other`: their `one {…}` never matches,
      // so "exactly one" is written `=1 {…}` there (a band-1 price once read as the top band).
      for (const locale of committedLocales(ns)) {
        if (new Intl.PluralRules(locale).select(1) === 'one') continue;
        for (const [key, message] of Object.entries(readUiBundle(locale, ns))) {
          expect(/(^|[\s{}])one\s*\{/.test(message), `${locale}/${ns} ${key}`).toBe(false);
        }
      }
    },
  );

  it.each(NAMESPACES)(
    '%s: an English `one {…}` branch counts with `#`, never spells 1 out',
    (ns) => {
      // In English `one` and `=1` pick the same number, but a machine translation keeps the branch
      // keys: in French `one` also takes 0, in Russian 21, and in Vietnamese or Thai it takes nothing.
      // So "One field…" or a price band's first value is written `=1 {…}`, which is exact everywhere.
      const spelled = strings(readBundle('en', ns)).flatMap(([key, message]) =>
        oneBranches(message)
          .filter((body) => !body.includes('#'))
          .map(() => key),
      );
      expect(spelled).toEqual([]);
    },
  );

  it('hashes the English source, and only the English source', () => {
    const hash = bundleSourceHash('tourist');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(bundleSourceHash('tourist')).toBe(hash);
    expect(bundleSourceHash('console')).not.toBe(hash);
  });

  it('orders the keys by code units, not by the host’s collation', () => {
    // localeCompare puts `account.after` first; code units put `account.aMonth` first ('M' < 'f').
    const messages = { 'account.after': 'After', 'account.aMonth': '{amount} a month' };
    const inCodeUnits = [
      JSON.stringify(['account.aMonth', '{amount} a month']),
      JSON.stringify(['account.after', 'After']),
    ].join('\n');
    expect(sourceHashOf(messages)).toBe(createHash('sha256').update(inCodeUnits).digest('hex'));
    expect(sourceHashOf({ 'account.aMonth': '{amount} a month', 'account.after': 'After' })).toBe(
      sourceHashOf(messages),
    );
  });
});
