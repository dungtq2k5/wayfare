import { describe, expect, it } from 'vitest';
import { signInHref } from './next';

describe('next (K3)', () => {
  it('builds the sign-in link back to a same-site path', () => {
    expect(signInHref('/account', true)).toBe('/sign-in?next=%2Faccount&signedOut=1');
    expect(signInHref('https://evil.example')).toBe('/sign-in');
    expect(signInHref('/')).toBe('/sign-in');
  });
});
