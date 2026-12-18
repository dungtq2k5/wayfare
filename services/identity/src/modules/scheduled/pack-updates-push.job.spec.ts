import { describe, expect, it } from 'vitest';
import { changed } from './pack-updates-push.job';

describe('changed', () => {
  const stand = { mapPackVersion: 3, contentVersion: 100n };

  it('is false for the same pack and content', () => {
    expect(changed(stand, { ...stand })).toBe(false);
  });

  it('is true for a new pack, a first pack, a withdrawn pack, or newer content', () => {
    expect(changed(stand, { ...stand, mapPackVersion: 4 })).toBe(true);
    expect(changed({ ...stand, mapPackVersion: null }, stand)).toBe(true);
    expect(changed(stand, { ...stand, mapPackVersion: null })).toBe(true);
    expect(changed(stand, { ...stand, contentVersion: 101n })).toBe(true);
  });
});
