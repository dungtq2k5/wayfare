import { describe, expect, it } from 'vitest';
import { newNonce, protectiveHeaders } from './csp';

describe('the protective headers', () => {
  it('let only the map’s origin ask for the location, and keep every other sensor off', () => {
    expect(protectiveHeaders({ geolocation: true })['Permissions-Policy']).toBe(
      'geolocation=(self), camera=(), microphone=(), payment=()',
    );
    expect(protectiveHeaders({ geolocation: false })['Permissions-Policy']).toBe(
      'geolocation=(), camera=(), microphone=(), payment=()',
    );
    expect(protectiveHeaders({ geolocation: false })['X-Frame-Options']).toBe('DENY');
  });

  it('gives each page its own nonce', () => {
    expect(newNonce()).not.toBe(newNonce());
  });
});
