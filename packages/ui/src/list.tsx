'use client';

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';
import { Skeleton } from './surfaces';
import { pageCount, pageNumbers, pageRange } from './paging';

/** A list's column (P1): its label, and whether it sorts. */
export interface Column {
  readonly key: string;
  readonly label: string;
  readonly sortable?: boolean;
  /** Visually hidden header, for a column of row actions. */
  readonly hiddenLabel?: boolean;
  readonly className?: string;
}

export interface Sort {
  readonly key: string;
  readonly direction: 'ascending' | 'descending';
}

/**
 * The list page's table, and its cards below 768 px (round 33's rule: the cards never scroll
 * sideways). `rows` undefined is a first load: the header at once, skeleton rows under it. A table
 * wider than its box — cells that don't wrap, on a laptop with the sidebar — scrolls sideways
 * rather than clip its last column, where the row's actions live (conventions §12.8).
 */
export function DataList<T>({
  caption,
  columns,
  rows,
  rowKey,
  cell,
  card,
  sort,
  onSort,
  skeletonRows = 6,
  rowClassName,
  rowEnd,
}: {
  caption: string;
  columns: readonly Column[];
  rows: readonly T[] | undefined;
  rowKey: (row: T) => string;
  cell: (row: T, column: string) => ReactNode;
  card: (row: T) => ReactNode;
  sort?: Sort | undefined;
  onSort?: (sort: Sort) => void;
  skeletonRows?: number;
  /** A row's own class: a row that just changed takes the accent fill, which fades (round 33). */
  rowClassName?: (row: T) => string | undefined;
  /**
   * What ends each row and each card: a `RowChevron` for a row that opens a page, or the row's
   * menu. In the table it takes a last column of its own, labelled `rowEnd.label` for readers.
   */
  rowEnd?: { label: string; render: (row: T) => ReactNode };
}) {
  const shown: readonly Column[] =
    rowEnd === undefined
      ? columns
      : [...columns, { key: ROW_END, label: rowEnd.label, hiddenLabel: true, className: 'w-px' }];
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <ScrollBox label={caption} className="hidden md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-muted">
            <tr>
              {shown.map((column) => (
                <HeaderCell key={column.key} column={column} sort={sort} onSort={onSort} />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows === undefined
              ? Array.from({ length: skeletonRows }, (_, index) => (
                  <tr key={index} className="border-t border-border">
                    {shown.map((column) => (
                      <td key={column.key} className="px-4 py-4">
                        <Skeleton className="h-4 w-3/4" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    className={cn('border-t border-border', rowClassName?.(row))}
                  >
                    {shown.map((column) => (
                      <td
                        key={column.key}
                        className={cn('px-4 py-3 align-middle', column.className)}
                      >
                        {column.key === ROW_END ? rowEnd?.render(row) : cell(row, column.key)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </ScrollBox>
      <ul className="flex flex-col divide-y divide-border md:hidden" aria-label={caption}>
        {rows === undefined
          ? Array.from({ length: 3 }, (_, index) => (
              <li key={index} className="flex flex-col gap-2 p-4">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </li>
            ))
          : rows.map((row) => (
              <li
                key={rowKey(row)}
                className={cn('flex items-center gap-2 p-4', rowClassName?.(row))}
              >
                <div className="min-w-0 flex-1">{card(row)}</div>
                {rowEnd?.render(row)}
              </li>
            ))}
      </ul>
    </div>
  );
}

const ROW_END = '__rowEnd';

/**
 * A box that scrolls sideways when its content is wider than it: a table that doesn't fit. Only
 * while it scrolls is it a labelled box a keyboard can reach and scroll; one that fits costs no tab
 * stop. A group, not a region: a page's section often carries the name already, and two landmarks
 * of one name are one too many (axe landmark-unique).
 */
export function ScrollBox({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const scroller = useOverflowing();
  return (
    <div
      ref={scroller.ref}
      className={cn(
        'overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        className,
      )}
      {...(scroller.overflowing
        ? {
            role: 'group',
            'aria-label': label,
            // What's inside can style itself for the scroll: `group-data-overflowing/scroll:…`.
            'data-overflowing': '',
            tabIndex: 0, // NOSONAR: S6845, a labelled box that scrolls on its own must be reachable by keyboard (axe scrollable-region-focusable)
          }
        : {})}
    >
      {children}
    </div>
  );
}

/** Whether a box's content is wider than the box, kept current as either changes size. */
function useOverflowing() {
  const ref = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (box === null) return;
    const measure = () => setOverflowing(box.scrollWidth > box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    for (const child of box.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);
  return { ref, overflowing };
}

/** The end of a row that opens a page: the row's name is the link, this only shows it goes on. */
export function RowChevron() {
  return <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
}

/**
 * A phone-width card (round 33's table-to-cards rule): name and status, one line of facts, the
 * labelled time.
 */
export function ListCard({
  name,
  status,
  facts,
  time,
  children,
  wrapFacts = false,
}: {
  name: ReactNode;
  status?: ReactNode;
  facts?: ReactNode;
  /** The facts wrap rather than end in an ellipsis: a line that must never hide a part (a price). */
  wrapFacts?: boolean;
  time: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">{name}</div>
        {status}
      </div>
      {facts === undefined ? null : (
        <p className={cn('text-xs text-muted-foreground', wrapFacts ? 'break-words' : 'truncate')}>
          {facts}
        </p>
      )}
      {children}
      <p className="text-xs text-muted-foreground">{time}</p>
    </div>
  );
}

function HeaderCell({
  column,
  sort,
  onSort,
}: {
  column: Column;
  sort: Sort | undefined;
  onSort: ((sort: Sort) => void) | undefined;
}) {
  const active = sort?.key === column.key;
  const label =
    column.hiddenLabel === true ? <span className="sr-only">{column.label}</span> : column.label;
  if (column.sortable !== true || onSort === undefined) {
    // A fixed order (a queue's oldest first) is still announced on its column.
    return (
      <th
        scope="col"
        aria-sort={active ? sort.direction : undefined}
        className={cn('px-4 py-3 font-medium text-muted-foreground', column.className)}
      >
        {label}
      </th>
    );
  }
  const Icon = !active ? ArrowUpDown : sort.direction === 'ascending' ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? sort.direction : 'none'}
      className={cn(
        'px-4 py-3 font-medium',
        active ? 'text-foreground' : 'text-muted-foreground',
        column.className,
      )}
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() =>
          onSort({
            key: column.key,
            direction: active && sort.direction === 'descending' ? 'ascending' : 'descending',
          })
        }
      >
        {label}
        <Icon aria-hidden className="size-3" />
      </button>
    </th>
  );
}

/** Pages (P1): the range and total, then previous, the numbers and next; below 768 px no numbers. */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  labels,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  labels: {
    range: (range: { from: number; to: number; total: number }) => string;
    previous: string;
    next: string;
    page: (page: number) => string;
  };
}) {
  const pages = pageCount(total, pageSize);
  return (
    <nav
      aria-label={labels.range({ ...pageRange(page, pageSize, total), total })}
      className="flex items-center justify-between gap-4 text-sm"
    >
      <p className="text-muted-foreground">
        {labels.range({ ...pageRange(page, pageSize, total), total })}
      </p>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label={labels.previous}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        {pageNumbers(page, pages).map((slot, index) =>
          slot === 'gap' ? (
            <span
              key={`gap-${index}`}
              aria-hidden
              className="hidden px-2 text-muted-foreground md:inline"
            >
              …
            </span>
          ) : (
            <Button
              key={slot}
              variant={slot === page ? 'outline' : 'ghost'}
              size="icon"
              className="hidden md:inline-flex"
              aria-label={labels.page(slot)}
              aria-current={slot === page ? 'page' : undefined}
              onClick={() => onPage(slot)}
            >
              {slot}
            </Button>
          ),
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={labels.next}
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}

/** A cursor (P1d): newest first, *Load more* under the list, no total. */
export function LoadMore({
  label,
  busy,
  onLoad,
}: {
  label: string;
  busy?: string | undefined;
  onLoad: () => void;
}) {
  return (
    <div className="flex justify-center">
      <Button variant="outline" busy={busy} onClick={onLoad}>
        {label}
      </Button>
    </div>
  );
}

/** The search field: 36 px, with the search icon; it fills the width below 768 px. */
export function SearchField({
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & { 'aria-label': string }) {
  return (
    <div className={cn('relative w-full md:w-72', className)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        type="search"
        className="h-9 w-full rounded-md border border-input bg-background pr-3 pl-8 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        {...props}
      />
    </div>
  );
}

/** A filter's button: its name, its value and a chevron; it opens a menu of values. */
export function FilterButton({
  name,
  value,
  ...props
}: ComponentProps<'button'> & { name: string; value: string }) {
  return (
    <button
      type="button"
      className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      {...props}
    >
      <span className="text-muted-foreground">{name}</span>
      <span className="font-medium text-foreground">{value}</span>
      <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
    </button>
  );
}

/** A page's title block: the title, its line, and its primary action for someone who may take it. */
export function PageHeader({
  title,
  description,
  action,
  breadcrumb,
  badges,
  titleClassName,
}: {
  /** Text, or text with its own break opportunities (an event type's dots). */
  title: ReactNode;
  /** The title's own face: an event type in the code face. */
  titleClassName?: string;
  description?: string;
  action?: ReactNode;
  breadcrumb?: ReactNode;
  /** Chips beside the title: a kind, a status. */
  badges?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      {/* It takes the room the action leaves, so a long line wraps beside the action, not under. */}
      <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
        {breadcrumb}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className={cn('text-2xl font-semibold text-foreground', titleClassName)}>{title}</h1>
          {badges}
        </div>
        {description === undefined ? null : (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </header>
  );
}
