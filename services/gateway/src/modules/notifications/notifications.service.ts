import { Injectable } from '@nestjs/common';
import { zNotificationItem } from '@wayfare/contracts';
import type { identityGrpc } from '@wayfare/contracts/grpc';
import { fromOptionalProtoTimestamp, fromProtoTimestamp } from '@wayfare/nest-common';
import type { NotificationItem } from '@wayfare/contracts';
import { Paged } from '@wayfare/nest-common';
import type { AccountContext } from '@wayfare/nest-common';
import { IdentityServiceGrpcClient } from '../identity/identity-service-grpc.client';
import type { NotificationFeedQueryDto } from './dto/notification.dto';

/**
 * A feed row as the apps read it, or `null` for one this build cannot show: an unknown type, or
 * data that is not a JSON object. Identity leaves those out too.
 */
function knownNotificationItem(item: identityGrpc.NotificationItem): NotificationItem | null {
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

/** `/notifications`, backed by `identity.NotificationService`. */
@Injectable()
export class NotificationsService {
  constructor(private readonly identity: IdentityServiceGrpcClient) {}

  async list(
    context: AccountContext,
    query: NotificationFeedQueryDto,
  ): Promise<Paged<NotificationItem>> {
    const response = await this.identity.notifications.call(
      'listNotifications',
      {
        page: {
          limit: query.limit,
          ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
        },
        unreadOnly: query.unreadOnly ?? false,
      },
      context,
    );
    return Paged.cursor(
      response.notifications.flatMap((item) => knownNotificationItem(item) ?? []),
      response.page?.nextCursor ?? null,
    );
  }

  async unreadCount(context: AccountContext): Promise<{ count: number }> {
    return this.identity.notifications.call('getUnreadCount', {}, context);
  }

  async markRead(context: AccountContext, notificationId: string): Promise<void> {
    await this.identity.notifications.call('markRead', { notificationId }, context);
  }

  async markAllRead(context: AccountContext): Promise<void> {
    await this.identity.notifications.call('markAllRead', {}, context);
  }
}
