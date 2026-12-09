'use client';

import { useEffect, useRef, useState } from 'react';

/** What an emailed link carries in its fragment, which never reaches a server (K8). */
export interface LinkFragment {
  readonly token: string | null;
  readonly id: string | null;
}

/**
 * Reads `#token=` (and `#id=`) once, then strips the fragment from the address bar, so the token
 * is neither bookmarked nor shown. `null` until read.
 */
export function useLinkFragment(): LinkFragment | null {
  const [fragment, setFragment] = useState<LinkFragment | null>(null);
  // Read once: a second run of the effect comes after the fragment is gone.
  const read = useRef<LinkFragment | null>(null);
  useEffect(() => {
    if (read.current === null) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      read.current = { token: params.get('token'), id: params.get('id') };
      if (window.location.hash !== '') {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}`,
        );
      }
    }
    setFragment(read.current);
  }, []);
  return fragment;
}
