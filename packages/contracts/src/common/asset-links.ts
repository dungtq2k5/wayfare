import { z } from 'zod';

/** The Android app's package (its `android.package`), which every link host vouches for. */
export const ANDROID_APP_PACKAGE = 'app.wayfare';

/** A signing certificate's SHA-256 as Android prints it: 32 upper-case hex bytes, colon-separated. */
export const zCertFingerprint = z.string().regex(/^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/);

/** One Digital Asset Links statement: this host lets the app open its links. */
export interface AssetLinkStatement {
  readonly relation: readonly ['delegate_permission/common.handle_all_urls'];
  readonly target: {
    readonly namespace: 'android_app';
    readonly package_name: string;
    readonly sha256_cert_fingerprints: readonly string[];
  };
}

/**
 * `/.well-known/assetlinks.json` for a host the app claims with `autoVerify`: one statement naming
 * the package and every certificate it may be signed with (a debug key locally, the release key
 * live). Throws a `RangeError` on a fingerprint Android would never match.
 */
export function assetLinks(
  packageName: string,
  fingerprints: readonly string[],
): AssetLinkStatement[] {
  const bad = fingerprints.filter((print) => !zCertFingerprint.safeParse(print).success);
  if (bad.length > 0)
    throw new RangeError(`Not a SHA-256 certificate fingerprint: ${bad.join(', ')}`);
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: [...fingerprints],
      },
    },
  ];
}
