import type { Href } from 'expo-router';

/** A push's data (identity's message): its kind, and the area for a pack update. */
export interface PushData {
  kind?: unknown;
  areaId?: unknown;
}

/**
 * B7: where a tapped push opens. A pack update opens the area's pack in the language it is held
 * in (the app's own first), or the downloads list once it is gone; a security notice, the account,
 * or its sign-in when this phone is signed out (the account screen is empty then).
 */
export function pushRoute(
  data: PushData | null | undefined,
  packs: readonly { areaId: string; lang: string; state: string }[],
  used: readonly string[],
  language: string | null,
  signedIn: boolean,
): Href | null {
  if (data?.kind === 'account-security') return signedIn ? '/account' : '/account/sign-in';
  if (data?.kind !== 'pack-update' || typeof data.areaId !== 'string') return null;
  const held = packs.filter((pack) => pack.areaId === data.areaId && used.includes(pack.state));
  const pack = held.find((candidate) => candidate.lang === language) ?? held[0];
  if (pack === undefined) return '/settings/downloads';
  return { pathname: '/settings/pack', params: { areaId: pack.areaId, lang: pack.lang } };
}
