import { categoryIcon } from '@wayfare/ui/category-icon';

/** A category's icon in its tile: decorative, the name beside it says what it is. */
export function CategoryIcon({ code, size = 'sm' }: { code: string; size?: 'sm' | 'md' }) {
  const Icon = categoryIcon(code);
  return (
    <span
      aria-hidden
      className={
        size === 'md'
          ? 'inline-flex size-10 shrink-0 items-center justify-center rounded-md border border-border text-foreground'
          : 'inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-foreground'
      }
    >
      <Icon className={size === 'md' ? 'size-5' : 'size-4'} />
    </span>
  );
}
