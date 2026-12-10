import { Languages } from 'lucide-react';
import { notFound } from 'next/navigation';
import { formatDate } from '../places/format';
import { languageName } from '../i18n/language-name';
import { requestLanguage, serverTranslator } from '../i18n/server';
import { cn } from '@wayfare/ui/cn';
import { ScrollBox } from '@wayfare/ui/list';
import { legalText } from './legal';
import type { LegalBlock, LegalItem, LegalPage, LegalSpan } from './legal';

const TITLES = {
  privacy: 'legal.privacy',
  terms: 'legal.terms',
  'owner-agreement': 'legal.ownerAgreement',
} as const;

/**
 * The first column's cells, pinned while their table scrolls: the header on muted, the rest on the
 * page's surface. Their right-edge rule is a 1 px `::after`, since a collapsed table's cell border
 * stays behind when the cell sticks.
 */
const STUCK =
  'group-data-overflowing/scroll:sticky group-data-overflowing/scroll:left-0 group-data-overflowing/scroll:z-10 group-data-overflowing/scroll:after:absolute group-data-overflowing/scroll:after:inset-y-0 group-data-overflowing/scroll:after:right-0 group-data-overflowing/scroll:after:w-px group-data-overflowing/scroll:after:bg-border';

/** A line's runs: bold and italic as elements, never as HTML from the string. */
function Spans({ spans }: { spans: readonly LegalSpan[] }) {
  return spans.map((span, index) =>
    span.strong === true ? (
      <strong key={index} className="font-semibold">
        {span.text}
      </strong>
    ) : span.em === true ? (
      <em key={index}>{span.text}</em>
    ) : span.email === true ? (
      <a
        key={index}
        href={`mailto:${span.text}`}
        className="rounded-sm text-primary underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {span.text}
      </a>
    ) : (
      span.text
    ),
  );
}

function Items({ items, nested = false }: { items: readonly LegalItem[]; nested?: boolean }) {
  return (
    <ul
      className={
        nested ? 'mt-1 flex list-disc flex-col gap-1 pl-5' : 'flex list-disc flex-col gap-2 pl-5'
      }
    >
      {items.map((item, index) => (
        <li key={index}>
          <Spans spans={item.spans} />
          {item.items.length === 0 ? null : <Items items={item.items} nested />}
        </li>
      ))}
    </ul>
  );
}

function Block({ block }: { block: LegalBlock }) {
  switch (block.kind) {
    case 'heading':
      return <h2 className="pt-2 text-lg font-semibold text-foreground">{block.text}</h2>;
    case 'paragraph':
      return (
        <p className="text-base text-foreground">
          <Spans spans={block.spans} />
        </p>
      );
    case 'list':
      return (
        <div className="text-base text-foreground">
          <Items items={block.items} />
        </div>
      );
    case 'table':
      // A wide table scrolls in its own box; the page never scrolls sideways (WG1 at 360). While it
      // scrolls, the first column stays put so every row keeps its label (handoff 37 §21).
      return (
        <ScrollBox label={block.label} className="group/scroll rounded-md border border-border">
          <table className="w-full text-left text-sm text-foreground">
            <thead className="bg-muted">
              <tr>
                {block.head.map((cell, index) => (
                  <th
                    key={index}
                    scope="col"
                    className={cn(
                      'px-3 py-2 align-top font-medium',
                      index === 0 && cn(STUCK, 'bg-muted'),
                    )}
                  >
                    <Spans spans={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, index) => (
                    <td
                      key={index}
                      className={cn(
                        'min-w-32 px-3 py-2 align-top',
                        index === 0 && cn(STUCK, 'bg-background'),
                      )}
                    >
                      <Spans spans={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      );
  }
}

/**
 * A legal page (WG1): an eyebrow, the title, the version and its date, the text at a 680 px
 * measure; in the page's language when translated, else English with one line saying it applies.
 */
export async function LegalPageView({
  page,
  version,
}: {
  page: LegalPage;
  version: string | null;
}) {
  const { lang } = await requestLanguage();
  const { t } = await serverTranslator();
  const text = legalText(page, lang, version);
  if (text === null) notFound();
  const date = formatDate(new Date(`${text.version}T00:00:00Z`), lang, 'UTC');
  return (
    <article className="mx-auto flex w-full max-w-170 flex-col gap-4 px-4 py-6">
      <p className="text-sm text-muted-foreground">{t('legal.eyebrow')}</p>
      <h1 className="text-2xl font-semibold text-foreground">{t(TITLES[page])}</h1>
      <p className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-secondary px-2 py-0.5 text-sm font-medium text-secondary-foreground">
          {t('legal.version', { version: text.version })}
        </span>
        <span className="text-xs text-muted-foreground">{t('legal.since', { date })}</span>
      </p>
      {text.translated ? null : (
        <p className="flex gap-2 rounded-md bg-info px-3 py-2 text-sm text-info-foreground">
          <Languages aria-hidden className="mt-0.5 size-5 shrink-0" />
          {t('legal.untranslated', { language: languageName(lang, lang) })}
        </p>
      )}
      <div lang={text.lang} className="flex flex-col gap-4">
        {text.blocks.map((block, index) => (
          <Block key={index} block={block} />
        ))}
      </div>
    </article>
  );
}
