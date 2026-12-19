import { describe, expect, it } from 'vitest';
import { pushRoute } from './route';

const USED = ['ready', 'update', 'damaged'];
const packs = [
  { areaId: 'd1', lang: 'en', state: 'ready' },
  { areaId: 'd1', lang: 'vi', state: 'ready' },
  { areaId: 'd4', lang: 'vi', state: 'downloading' },
];

describe('pushRoute (B7)', () => {
  it("opens a pack update's area in the app's language when that pack is held", () => {
    expect(pushRoute({ kind: 'pack-update', areaId: 'd1' }, packs, USED, 'vi', true)).toEqual({
      pathname: '/settings/pack',
      params: { areaId: 'd1', lang: 'vi' },
    });
  });

  it('falls back to another held language of that area', () => {
    expect(pushRoute({ kind: 'pack-update', areaId: 'd1' }, packs, USED, 'ja', true)).toEqual({
      pathname: '/settings/pack',
      params: { areaId: 'd1', lang: 'en' },
    });
  });

  it('opens the downloads list when the area is no longer held', () => {
    expect(pushRoute({ kind: 'pack-update', areaId: 'd4' }, packs, USED, 'vi', true)).toBe(
      '/settings/downloads',
    );
  });

  it('opens the account for a security notice, or its sign-in when signed out', () => {
    expect(pushRoute({ kind: 'account-security' }, packs, USED, 'en', true)).toBe('/account');
    expect(pushRoute({ kind: 'account-security' }, packs, USED, 'en', false)).toBe(
      '/account/sign-in',
    );
  });

  it("ignores what isn't a push of ours", () => {
    expect(pushRoute({ pack: { areaId: 'd1' } } as never, packs, USED, 'en', true)).toBeNull();
    expect(pushRoute({ kind: 'pack-update' }, packs, USED, 'en', true)).toBeNull();
    expect(pushRoute(null, packs, USED, 'en', true)).toBeNull();
  });
});
