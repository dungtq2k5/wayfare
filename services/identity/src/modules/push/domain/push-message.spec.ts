import { describe, expect, it } from 'vitest';
import { buildPushMessage } from './push-message';

const area = {
  id: '01940000-0000-7000-8000-000000000001',
  code: 'hcmc-d1-core',
  nameVi: 'Quận 1',
};

describe('buildPushMessage', () => {
  it('names the area in a pack-update, on its channel, tagged by area, at normal priority', () => {
    const message = buildPushMessage('pack-update', { token: 't', uiLocale: 'en' }, area);
    expect(message).toMatchObject({
      token: 't',
      kind: 'pack-update',
      channelId: 'pack-updates',
      tag: `pack-update:${area.id}`,
      priority: 'NORMAL',
      data: { kind: 'pack-update', areaId: area.id },
    });
    expect(message.body).toContain('District 1 centre');
    expect(message.body).not.toContain('{area}');
  });

  it('writes in the device’s UI language, and in English when it has none or an unknown one', () => {
    const vi = buildPushMessage('account-security', { token: 't', uiLocale: 'vi' });
    const en = buildPushMessage('account-security', { token: 't', uiLocale: null });
    const unknown = buildPushMessage('account-security', { token: 't', uiLocale: 'xx' });
    expect(vi.title).not.toBe(en.title);
    expect(unknown.title).toBe(en.title);
    expect(buildPushMessage('account-security', { token: 't', uiLocale: 'vi-VN' }).title).toBe(
      vi.title,
    );
  });

  it('falls back to English per key for a launch language with no push strings yet', () => {
    const en = buildPushMessage('pack-update', { token: 't', uiLocale: 'en' }, area);
    const ja = buildPushMessage('pack-update', { token: 't', uiLocale: 'ja' }, area);
    expect(ja.title).toBe(en.title);
  });

  it('sends account-security at high priority with no area', () => {
    expect(buildPushMessage('account-security', { token: 't', uiLocale: 'en' })).toMatchObject({
      channelId: 'account-security',
      tag: 'account-security',
      priority: 'HIGH',
      data: { kind: 'account-security' },
    });
  });

  it('refuses a pack-update with no area', () => {
    expect(() => buildPushMessage('pack-update', { token: 't', uiLocale: 'en' })).toThrow(
      'names its area',
    );
  });

  it('names the area in the device’s language, then English, then Vietnamese', () => {
    const name = (uiLocale: string, code = area.code) =>
      buildPushMessage('pack-update', { token: 't', uiLocale }, { ...area, code }).body;
    expect(name('ja')).toContain('1区中心部');
    expect(name('vi')).toContain('Trung tâm Quận 1');
    expect(name('xx')).toContain('District 1 centre'); // not a launch language: English
    expect(name('ja', 'admin-made-area')).toContain('Quận 1'); // no string anywhere: name_vi
  });
});
