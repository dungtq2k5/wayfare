import { describe, expect, it } from 'vitest';
import { ANDROID_APP_PACKAGE, assetLinks, zCertFingerprint } from './asset-links';

const PRINT = Array.from({ length: 32 }, (_, i) =>
  i.toString(16).toUpperCase().padStart(2, '0'),
).join(':');

describe('assetLinks', () => {
  it('is the one statement Google’s format asks for, naming the package and every certificate', () => {
    expect(JSON.stringify(assetLinks(ANDROID_APP_PACKAGE, [PRINT]))).toBe(
      JSON.stringify([
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: 'app.wayfare',
            sha256_cert_fingerprints: [PRINT],
          },
        },
      ]),
    );
  });

  it('refuses a fingerprint Android would never match', () => {
    for (const print of [
      PRINT.toLowerCase(),
      PRINT.replaceAll(':', ''),
      PRINT.slice(3),
      `${PRINT}:00`,
    ]) {
      expect(zCertFingerprint.safeParse(print).success, print).toBe(false);
      expect(() => assetLinks(ANDROID_APP_PACKAGE, [PRINT, print])).toThrow(RangeError);
    }
  });
});
