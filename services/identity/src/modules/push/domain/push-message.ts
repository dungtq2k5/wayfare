import { areaName, pushText, resolveLocale } from '@wayfare/i18n';
import type { PushKind, PushMessage } from '../../../providers/push/push-sender';

/** Where a push goes: a device's token, in its UI language. */
export interface PushTarget {
  readonly token: string;
  readonly uiLocale: string | null;
}

/** The area a `pack-update` names: by its code in the app's strings, else its Vietnamese name. */
export interface PushArea {
  readonly id: string;
  readonly code: string;
  readonly nameVi: string;
}

/**
 * The notification for one device (ADR 0068): in its UI language (English when unset or not a
 * launch language), on the kind's channel, tagged so a newer notice replaces the older one.
 */
export function buildPushMessage(
  kind: PushKind,
  target: PushTarget,
  area: PushArea | null = null,
): PushMessage {
  const locale = resolveLocale(target.uiLocale);
  if (kind === 'pack-update') {
    if (area === null) throw new Error('A pack-update names its area');
    const name = areaName(area.code, locale) ?? area.nameVi;
    return {
      token: target.token,
      kind,
      title: pushText('pack-update.title', locale, { area: name }),
      body: pushText('pack-update.body', locale, { area: name }),
      channelId: 'pack-updates',
      tag: `pack-update:${area.id}`,
      priority: 'NORMAL',
      data: { kind, areaId: area.id },
    };
  }
  return {
    token: target.token,
    kind,
    title: pushText('account-security.title', locale),
    body: pushText('account-security.body', locale),
    channelId: 'account-security',
    tag: 'account-security',
    priority: 'HIGH',
    data: { kind },
  };
}
