'use client';

import { authGoogleNonce } from '@wayfare/api-client';
import { GoogleSignIn as Google } from '@wayfare/ui/google-sign-in';
import type { FakeGoogleLoader } from '@wayfare/ui/google-sign-in';
import { GOOGLE_CLIENT_ID } from '../env';
import { useConsole } from '../i18n/provider';

/** Signed out, with no device: the nonce rides this browser's `wf_gn` cookie. */
/**
 * The stack's fake issuer, only where `DEVELOPMENT` holds — its flags read inline, since an imported
 * constant is not folded: a production build folds this to null, and has no chunk of the fake.
 */
const loadFake: FakeGoogleLoader =
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_DEV_TOOLS === '1'
    ? () => import('@wayfare/ui/fake-google')
    : null;

const requestNonce = async (): Promise<string> =>
  (await authGoogleNonce({ anonymous: true })).data.nonce;

/** *Continue with Google* on the console (K7), in the page's language. */
export function GoogleSignIn({
  onCredential,
  disabled,
}: {
  onCredential: (idToken: string) => Promise<void>;
  disabled: boolean;
}) {
  const { t, locale } = useConsole();
  return (
    <Google
      clientId={GOOGLE_CLIENT_ID}
      locale={locale}
      label={t('signIn.google')}
      requestNonce={requestNonce}
      loadFake={loadFake}
      onCredential={onCredential}
      disabled={disabled}
    />
  );
}
