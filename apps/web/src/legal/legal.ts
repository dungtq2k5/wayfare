import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareStrings, LEGAL_DOCUMENT_VERSIONS, LegalDocument } from '@wayfare/contracts';

/** The three documents, by their pages' paths (K12). */
export const LEGAL_PAGES = {
  privacy: LegalDocument.PRIVACY_POLICY,
  terms: LegalDocument.TERMS_OF_SERVICE,
  'owner-agreement': LegalDocument.OWNER_AGREEMENT,
} as const;

export type LegalPage = keyof typeof LEGAL_PAGES;

/** The languages the legal text launches in (K12, the product owner). */
export const LEGAL_LANGUAGES = ['en', 'vi'] as const;

/** A run of text, bold (`**…**`) or italic (`*…*`) where the file marks it. */
export interface LegalSpan {
  readonly text: string;
  readonly strong?: true;
  readonly em?: true;
  /** An autolinked address (`<name@host>`), drawn as a `mailto:` link. */
  readonly email?: true;
}

/** A list item, and the items nested under it. */
export interface LegalItem {
  readonly spans: readonly LegalSpan[];
  readonly items: readonly LegalItem[];
}

/** One block of a document. */
export type LegalBlock =
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'paragraph'; readonly spans: readonly LegalSpan[] }
  | { readonly kind: 'list'; readonly items: readonly LegalItem[] }
  | {
      readonly kind: 'table';
      /** Its section's heading: the name its scroll box is read by. */
      readonly label: string;
      readonly head: readonly (readonly LegalSpan[])[];
      readonly rows: readonly (readonly (readonly LegalSpan[])[])[];
    };

export interface LegalText {
  readonly version: string;
  /** The language the text is in: the page's, or English when not translated. */
  readonly lang: string;
  readonly translated: boolean;
  readonly blocks: readonly LegalBlock[];
  /** Every version committed, newest first, for `?v=`. */
  readonly versions: readonly string[];
}

/** The committed text's folder: `apps/web/content/legal`. */
export const LEGAL_ROOT = join(process.cwd(), 'content', 'legal');

/** A form the page can't draw: the text is changed rather than drawn wrong (a spec reads every file). */
function unknownForm(line: string): never {
  throw new Error(`Legal text: no form for "${line}"`);
}

/**
 * `**bold**`, `*italic*` and an autolinked email address (`<name@host>`) in a line, the rest as
 * plain runs; a stray `*`, and any other `<…>`, is refused.
 */
export function parseSpans(line: string): LegalSpan[] {
  const spans: LegalSpan[] = [];
  const marked = /\*\*([^*]+)\*\*|\*([^*]+)\*|<([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/g;
  let at = 0;
  for (const match of line.matchAll(marked)) {
    if (match.index > at) spans.push({ text: line.slice(at, match.index) });
    spans.push(
      match[1] !== undefined
        ? { text: match[1], strong: true }
        : match[2] !== undefined
          ? { text: match[2], em: true }
          : { text: match[3]!, email: true },
    );
    at = match.index + match[0].length;
  }
  if (at < line.length) spans.push({ text: line.slice(at) });
  if (spans.some((span) => /[*`<>[\]]/.test(span.text))) unknownForm(line);
  return spans;
}

/** `- item` lines, an item two spaces in belonging to the one above; nothing deeper. */
function parseList(lines: readonly string[]): LegalItem[] {
  const items: { spans: LegalSpan[]; items: LegalItem[] }[] = [];
  for (const line of lines) {
    const match = /^( {2})?- (.+)$/.exec(line) ?? unknownForm(line);
    const item = { spans: parseSpans(match[2]!), items: [] };
    const parent = items.at(-1);
    if (match[1] === undefined) items.push(item);
    else if (parent === undefined) unknownForm(line);
    else parent.items.push(item);
  }
  return items;
}

/** A `| … |` table under `label`: its header, the alignment row, then rows as wide as the header. */
function parseTable(lines: readonly string[], label: string): LegalBlock {
  const cells = (line: string) =>
    (/^\|(.*)\|$/.exec(line.trim()) ?? unknownForm(line))[1]!
      .split('|')
      .map((cell) => parseSpans(cell.trim()));
  const [head = '', align = '', ...rows] = lines;
  const columns = cells(head).length;
  if (!/^\|(\s*:?-+:?\s*\|)+$/.test(align.trim())) unknownForm(align);
  const body = rows.map((row) => {
    const parsed = cells(row);
    return parsed.length === columns ? parsed : unknownForm(row);
  });
  return { kind: 'table', label, head: cells(head), rows: body };
}

/**
 * The Markdown the files use, and only that: `#` (the title, skipped), `##`, paragraphs, `-` lists
 * nested one level, tables, `**bold**` and `*italic*`. Anything else is refused, never dropped.
 */
export function parseLegal(markdown: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let section = '';
  for (const chunk of markdown.split(/\n{2,}/).map((part) => part.replace(/^\n+|\s+$/g, ''))) {
    if (chunk === '' || (/^# [^\n]+$/.test(chunk) && blocks.length === 0)) continue;
    const lines = chunk.split('\n');
    if (chunk.startsWith('#')) {
      const heading = /^## ([^\n#]+)$/.exec(chunk) ?? unknownForm(lines[0]!);
      section = heading[1]!.trim();
      blocks.push({ kind: 'heading', text: section });
    } else if (chunk.startsWith('|')) blocks.push(parseTable(lines, section));
    else if (chunk.startsWith('-')) blocks.push({ kind: 'list', items: parseList(lines) });
    else {
      const odd = lines.find((line) => /^(\s|#|>|\||-|\d+\.\s)/.test(line));
      if (odd !== undefined) unknownForm(odd);
      blocks.push({ kind: 'paragraph', spans: parseSpans(lines.join(' ')) });
    }
  }
  return blocks;
}

/**
 * A legal page's text (K12): the current version from `LEGAL_DOCUMENT_VERSIONS`, or `?v=`'s earlier
 * one; in the page's language when translated, else in English with `translated` false.
 */
export function legalText(
  page: LegalPage,
  lang: string,
  requestedVersion: string | null,
  root = LEGAL_ROOT,
): LegalText | null {
  const folder = join(root, page);
  const versions = [
    ...new Set(
      readdirSync(folder)
        .map((file) => /^(\d{4}-\d{2}-\d{2})\.[a-z-]+\.md$/i.exec(file)?.[1])
        .filter((version): version is string => version !== undefined),
    ),
  ].sort((a, b) => compareStrings(b, a));
  const version =
    requestedVersion !== null && versions.includes(requestedVersion)
      ? requestedVersion
      : LEGAL_DOCUMENT_VERSIONS[LEGAL_PAGES[page]];
  const own = join(folder, `${version}.${lang}.md`);
  const english = join(folder, `${version}.en.md`);
  const file = existsSync(own) ? own : existsSync(english) ? english : null;
  if (file === null) return null;
  return {
    version,
    lang: file === own ? lang : 'en',
    translated: file === own,
    blocks: parseLegal(readFileSync(file, 'utf8')),
    versions,
  };
}
