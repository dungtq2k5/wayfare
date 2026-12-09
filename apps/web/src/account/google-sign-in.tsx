'use client';

import { authGoogleNonce } from '@wayfare/api-client';
import { GoogleSignIn as Google } from '@wayfare/ui/google-sign-in';
import type { FakeGoogleLoader } from '@wayfare/ui/google-sign-in';
import type { ReactNode } from 'react';
import { GOOGLE_CLIENT_ID } from '../env';
import { useWeb } from '../i18n/provider';

/** With the device's bearer: the nonce is bound to this browser's device (api-endpoints-plan §1.2). */
/**
 * The stack's fake issuer, only where `DEVELOPMENT` holds — its flags read inline, since an imported
 * constant is not folded: a production build folds this to null, and has no chunk of the fake.
 */
const loadFake: FakeGoogleLoader =
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_DEV_TOOLS === '1'
    ? () => import('@wayfare/ui/fake-google')
    : null;

const requestNonce = async (): Promise<string> => (await authGoogleNonce()).data.nonce;

/** *Continue with Google* on the web (WA1b), in the page's language. */
export function GoogleSignIn({
  onCredential,
  disabled,
  divider,
}: {
  onCredential: (idToken: string) => Promise<void>;
  disabled: boolean;
  /** Under the button — the "or" — only when Google is offered. */
  divider?: ReactNode;
}) {
  const { t, locale } = useWeb();
  return (
    <Google
      clientId={GOOGLE_CLIENT_ID}
      locale={locale}
      label={t('auth.google')}
      requestNonce={requestNonce}
      loadFake={loadFake}
      onCredential={onCredential}
      disabled={disabled}
      divider={divider}
    />
  );
}
