import { Module } from '@nestjs/common';
import { ActionTokensPruneJob } from './action-tokens-prune.job';
import { AuditPruneJob } from './audit-prune.job';
import { DevicesPruneJob } from './devices-prune.job';
import { EmailDeliveriesPruneJob } from './email-deliveries-prune.job';
import { SessionsPruneJob } from './sessions-prune.job';
import { AccountRecoveriesAdvanceJob } from './account-recoveries-advance.job';
import { NotificationsPruneJob } from './notifications-prune.job';
import { OwnerPiiRedactJob } from './owner-pii-redact.job';

/** identity's scheduled jobs — the list health is judged against (conventions §7.3). */
export const SCHEDULED_JOBS = [
  'notifications-prune',
  'owner-pii-redact',
  'account-recoveries-advance',
  'action-tokens-prune',
  'audit-prune',
  'devices-prune',
  'email-deliveries-prune',
  'sessions-prune',
  'outbox-prune',
] as const;

/** The job classes; nest-common's `JobsModule` schedules and runs them. */
@Module({
  providers: [
    NotificationsPruneJob,
    OwnerPiiRedactJob,
    AccountRecoveriesAdvanceJob,
    ActionTokensPruneJob,
    AuditPruneJob,
    DevicesPruneJob,
    EmailDeliveriesPruneJob,
    SessionsPruneJob,
  ],
  exports: [
    NotificationsPruneJob,
    OwnerPiiRedactJob,
    AccountRecoveriesAdvanceJob,
    ActionTokensPruneJob,
    AuditPruneJob,
    DevicesPruneJob,
    EmailDeliveriesPruneJob,
    SessionsPruneJob,
  ],
})
export class ScheduledModule {}
