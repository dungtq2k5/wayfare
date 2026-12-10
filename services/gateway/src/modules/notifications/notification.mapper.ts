import { zNotificationItem } from '@wayfare/contracts';
import type { NotificationItem } from '@wayfare/contracts';
import type { identityGrpc } from '@wayfare/contracts/grpc';
import { fromOptionalProtoTimestamp, fromProtoTimestamp } from '@wayfare/nest-common';

/**
 * A feed row as the apps read it, or `null` for one this build cannot show: an unknown type, or
 * data that is not a JSON object. Identity leaves those out too.
 */
export function toNotificationItem(item: identityGrpc.NotificationItem): NotificationItem | null {
  let data: unknown;
  try {
    data = JSON.parse(item.dataJson);
  } catch {
    return null;
  }
  const parsed = zNotificationItem.safeParse({
    id: item.id,
    type: item.type,
    data,
    readAt: fromOptionalProtoTimestamp(item.readAt, 'readAt')?.toISOString() ?? null,
    createdAt: fromProtoTimestamp(item.createdAt, 'createdAt').toISOString(),
  });
  return parsed.success ? parsed.data : null;
}
