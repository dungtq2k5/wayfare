import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LEGAL_DOCUMENT_VERSIONS } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { LEGAL_LANGUAGES, LEGAL_PAGES, legalText, parseLegal, parseSpans } from './legal';

const ROOT = resolve(__dirname, '..', '..', 'content', 'legal');

describe('the legal text (K12)', () => {
  it.each(Object.entries(LEGAL_PAGES))(
    '%s: the current version is committed in English and Vietnamese',
    (page, document) => {
      for (const lang of LEGAL_LANGUAGES) {
        const file = join(ROOT, page, `${LEGAL_DOCUMENT_VERSIONS[document]}.${lang}.md`);
        expect(existsSync(file), file).toBe(true);
      }
    },
  );

  it('reads the page language, and English with the line for any other', () => {
    expect(legalText('privacy', 'vi', null, ROOT)).toMatchObject({ lang: 'vi', translated: true });
    expect(legalText('privacy', 'ja', null, ROOT)).toMatchObject({ lang: 'en', translated: false });
  });

  it('opens a committed version by ?v=, and the current one for any other', () => {
    expect(legalText('terms', 'en', '2026-09-01', ROOT)?.version).toBe('2026-09-01');
    expect(legalText('terms', 'en', '1999-01-01', ROOT)?.version).toBe(
      LEGAL_DOCUMENT_VERSIONS.TERMS_OF_SERVICE,
    );
  });

  it('parses headings and paragraphs, skipping the title', () => {
    expect(parseLegal('# Title\n\n## One\n\nText\nmore.')).toEqual([
      { kind: 'heading', text: 'One' },
      { kind: 'paragraph', spans: [{ text: 'Text more.' }] },
    ]);
  });

  it('parses bold and italic runs inside a line', () => {
    expect(parseSpans('**A device number.** Opens *Explore* first.')).toEqual([
      { text: 'A device number.', strong: true },
      { text: ' Opens ' },
      { text: 'Explore', em: true },
      { text: ' first.' },
    ]);
  });

  it('parses an autolinked email address as its own run', () => {
    expect(parseSpans('Write to us at <support@wayfare.app>. We answer.')).toEqual([
      { text: 'Write to us at ' },
      { text: 'support@wayfare.app', email: true },
      { text: '. We answer.' },
    ]);
  });

  it('parses a list, an item two spaces in belonging to the one above', () => {
    expect(parseLegal('- **One** a\n  - under\n- Two')).toEqual([
      {
        kind: 'list',
        items: [
          {
            spans: [{ text: 'One', strong: true }, { text: ' a' }],
            items: [{ spans: [{ text: 'under' }], items: [] }],
          },
          { spans: [{ text: 'Two' }], items: [] },
        ],
      },
    ]);
  });

  it('parses a table under its section, skipping the alignment row', () => {
    expect(
      parseLegal('## 7. How long\n\n| What | How long |\n| :-- | :-- |\n| *Logs* | 30 days |'),
    ).toEqual([
      { kind: 'heading', text: '7. How long' },
      {
        kind: 'table',
        label: '7. How long',
        head: [[{ text: 'What' }], [{ text: 'How long' }]],
        rows: [[[{ text: 'Logs', em: true }], [{ text: '30 days' }]]],
      },
    ]);
  });

  it.each([
    ['a third-level heading', '### Small'],
    ['a quote', '> Draft: later'],
    ['a numbered list', '1. First'],
    ['an item nested twice', '- a\n  - b\n    - c'],
    ['a nested item with no parent', '  - b'],
    ['a link', 'See [this](https://wayfare.app).'],
    ['a web autolink', 'See <https://wayfare.app>.'],
    ['an angle-bracketed word', 'Press <Enter> now'],
    ['a bare address in brackets with no host', 'Write to <support@local>'],
    ['a stray asterisk', 'Five * stars'],
    ['a row narrower than its header', '| a | b |\n| - | - |\n| only |'],
    ['a table with no alignment row', '| a | b |\n| c | d |'],
  ])('refuses %s rather than drawing it wrong', (_form, markdown) => {
    expect(() => parseLegal(markdown)).toThrow(/^Legal text: no form for/);
  });

  it.each(Object.keys(LEGAL_PAGES))('%s: every installed text parses, in each language', (page) => {
    for (const lang of LEGAL_LANGUAGES) {
      const file = join(ROOT, page, `2026-09-01.${lang}.md`);
      expect(parseLegal(readFileSync(file, 'utf8')).length, file).toBeGreaterThan(3);
    }
  });
});
