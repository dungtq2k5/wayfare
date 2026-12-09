import { safeNext } from '@wayfare/ui/next';

/** The sign-in page that returns to `path` (C5's line when `signedOut`). */
export function signInHref(path: string | null, signedOut = false): string {
  const params = new URLSearchParams();
  const next = safeNext(path);
  if (next !== null && next !== '/') params.set('next', next);
  if (signedOut) params.set('signedOut', '1');
  const query = params.toString();
  return query === '' ? '/sign-in' : `/sign-in?${query}`;
}
