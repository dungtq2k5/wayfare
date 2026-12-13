'use client';

import type * as FakeGoogle from './fake-google';
import { GoogleButton } from './google-button';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/** The slice of Google Identity Services the apps use. */
interface GoogleIdentity {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        nonce: string;
        callback: (response: { credential: string }) => void;
        ux_mode: 'popup';
        context: 'signin';
        locale?: string;
      }): void;
      renderButton(
        parent: HTMLElement,
        options: {
          theme: 'outline' | 'filled_black';
          text: 'continue_with';
          size: 'large';
          shape: 'rectangular';
          width: number;
          locale: string;
        },
      ): void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

const GIS_SCRIPT = 'https://accounts.google.com/gsi/client';

/** The stack's fake issuer's module, or null where it must not exist (a production build). */
export type FakeGoogleLoader = (() => Promise<typeof FakeGoogle>) | null;

function loadGis(): Promise<GoogleIdentity> {
  if (window.google !== undefined) return Promise.resolve(window.google);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT;
    script.async = true;
    script.onload = () =>
      window.google === undefined ? reject(new Error('GIS')) : resolve(window.google);
    script.onerror = () => reject(new Error('GIS'));
    document.head.append(script);
  });
}

/**
 * *Continue with Google* (the web's WA1b, the console's K7; ADR 0062): Google's own Identity
 * Services button — `outline` in light, `filled_black` in dark, Google's rules — carrying a nonce
 * the gateway issued for this attempt (`requestNonce`: the web's bound to the browser's device, the
 * console's to its `wf_gn` cookie). Each attempt spends the nonce, so the button is drawn again with
 * a fresh one. With no Web client configured it is not offered, except in a development build
 * against the fake issuer, where round 33's own Google button stands in and the tests reach the
 * callback.
 */
export function GoogleSignIn({
  clientId,
  locale,
  label,
  requestNonce,
  loadFake,
  onCredential,
  disabled,
  divider,
}: {
  /** The OAuth Web client; empty, Google is not offered. */
  clientId: string;
  locale: string;
  /** The fake button's words, in the page's language. */
  label: string;
  /** A fresh nonce from the gateway. Stable: defined once, outside the component. */
  requestNonce: () => Promise<string>;
  /**
   * The fake issuer's loader: the app's own, its flags read inline there, so its build folds it to
   * null and a production build has no import — and no chunk — of the fake.
   */
  loadFake: FakeGoogleLoader;
  onCredential: (idToken: string) => Promise<void>;
  disabled: boolean;
  /** Under the button — the "or" — only when Google is offered. */
  divider?: ReactNode;
}) {
  const [mode, setMode] = useState<'pending' | 'google' | 'fake' | 'off'>('pending');
  const [nonce, setNonce] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const slot = useRef<HTMLDivElement>(null);

  const credential = useCallback(
    async ({ credential: idToken }: { credential: string }) => {
      try {
        await onCredential(idToken);
      } finally {
        setAttempt((value) => value + 1);
      }
    },
    [onCredential],
  );

  useEffect(() => {
    let live = true;
    void (async () => {
      // A development build against the stack's fake issuer uses it even with a Web client set: a
      // real Google token would not verify there.
      const fake = loadFake === null ? null : await loadFake();
      const next =
        fake !== null && (await fake.fakeIssuer()) ? 'fake' : clientId !== '' ? 'google' : 'off';
      if (live) setMode(next);
    })();
    return () => {
      live = false;
    };
  }, [clientId, loadFake]);

  useEffect(() => {
    if (mode === 'pending' || mode === 'off') return;
    let live = true;
    requestNonce().then(
      (fresh) => live && setNonce(fresh),
      () => live && setMode('off'),
    );
    return () => {
      live = false;
    };
  }, [mode, attempt, requestNonce]);

  useEffect(() => {
    if (mode !== 'google' || nonce === null || slot.current === null) return;
    const parent = slot.current;
    loadGis().then(
      (google) => {
        google.accounts.id.initialize({
          client_id: clientId,
          nonce,
          callback: (response) => void credential(response),
          ux_mode: 'popup',
          context: 'signin',
          locale,
        });
        parent.replaceChildren();
        google.accounts.id.renderButton(parent, {
          theme: document.documentElement.classList.contains('dark') ? 'filled_black' : 'outline',
          text: 'continue_with',
          size: 'large',
          shape: 'rectangular',
          width: parent.clientWidth,
          locale,
        });
      },
      () => setMode('off'),
    );
  }, [mode, nonce, credential, locale, clientId]);

  useEffect(() => {
    if (loadFake === null || mode !== 'fake' || nonce === null) return;
    let undo: (() => void) | undefined;
    void loadFake().then(({ exposeCallback }) => {
      undo = exposeCallback(nonce, credential);
    });
    return () => undo?.();
  }, [mode, nonce, credential, loadFake]);

  if (mode === 'off') return null;
  if (mode === 'pending') return <div aria-hidden className="h-10" />;
  if (mode === 'fake') {
    return (
      <>
        <GoogleButton
          disabled={disabled || nonce === null}
          onClick={() => {
            // Development only: the fake issuer's stand-in for Google's chooser.
            const email = window.prompt('Fake Google account (development)');
            if (email === null || email.trim() === '' || nonce === null) return;
            if (loadFake === null) return;
            void loadFake()
              .then(({ mintFake }) => mintFake(email.trim(), nonce))
              .then((idToken) => credential({ credential: idToken }));
          }}
        >
          {label}
        </GoogleButton>
        {divider}
      </>
    );
  }
  // Google's iframe is a light document: under the dark page's `color-scheme` the browser paints it
  // an opaque white box, so its slot keeps a light scheme and the iframe stays transparent.
  return (
    <>
      <div
        ref={slot}
        className="flex h-10 w-full justify-center scheme-light"
        aria-busy={nonce === null}
      />
      {divider}
    </>
  );
}
