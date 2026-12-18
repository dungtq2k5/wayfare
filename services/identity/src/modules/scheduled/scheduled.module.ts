import { Module } from '@nestjs/common';
import { ActionTokensPruneJob } from './action-tokens-prune.job';
import { AuditPruneJob } from './audit-prune.job';
import { DevicesPruneJob } from './devices-prune.job';
import { EmailDeliveriesPruneJob } from './email-deliveries-prune.job';
import { SessionsPruneJob } from './sessions-prune.job';
import { AccountRecoveriesAdvanceJob } from './account-recoveries-advance.job';
import { NotificationsPruneJob } from './notifications-prune.job';
import { OwnerPiiRedactJob } from './owner-pii-redact.job';
import { PackUpdatesPushJob } from './pack-updates-push.job';
import { CatalogPortModule } from '../catalog-port/catalog-port.module';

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
  'pack-updates-push',
] as const;

/** The job classes; nest-common's `JobsModule` schedules and runs them. */
@Module({
  imports: [CatalogPortModule],
  providers: [
    NotificationsPruneJob,
    OwnerPiiRedactJob,
    AccountRecoveriesAdvanceJob,
    ActionTokensPruneJob,
    AuditPruneJob,
    DevicesPruneJob,
    EmailDeliveriesPruneJob,
    SessionsPruneJob,
    PackUpdatesPushJob,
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
    PackUpdatesPushJob,
  ],
})
export class ScheduledModule {}
