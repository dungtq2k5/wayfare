// identity's retention jobs (rdm-spec §7): each deletes what is past its window and nothing inside
// it. Every case puts one row a minute past the cutoff and one a minute short of it.
import {
  ACTION_TOKEN_RETENTION_AFTER_EXPIRY_DAYS,
  AUDIT_RETENTION_DAYS,
  compareStrings,
  DAY_MS,
  DEVICE_RETENTION_DAYS,
  EMAIL_DELIVERY_RETENTION_DAYS,
  newId,
  OUTBOX_RETENTION_DAYS,
  SESSION_RETENTION_AFTER_EXPIRY_DAYS,
} from '@wayfare/contracts';
import { OutboxService, outboxPruneJob } from '@wayfare/nest-common';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ActionTokensPruneJob } from '../../src/modules/scheduled/action-tokens-prune.job';
import { AuditPruneJob } from '../../src/modules/scheduled/audit-prune.job';
import { DevicesPruneJob } from '../../src/modules/scheduled/devices-prune.job';
import { EmailDeliveriesPruneJob } from '../../src/modules/scheduled/email-deliveries-prune.job';
import { SessionsPruneJob } from '../../src/modules/scheduled/sessions-prune.job';
import { testPrisma, truncateAll } from '../setup/database';
import { freshEmail } from '../setup/fixtures';

const prisma = testPrisma();
const now = new Date('2026-12-10T03:00:00Z');
const MINUTE = 60_000;
/** Just past a cutoff `days` back, and just short of it. */
const past = (days: number) => new Date(now.getTime() - days * DAY_MS - MINUTE);
const inside = (days: number) => new Date(now.getTime() - days * DAY_MS + MINUTE);

let userId: string;
beforeEach(async () => {
  await truncateAll(prisma);
  userId = (await prisma.user.create({ data: { email: freshEmail() }, select: { id: true } })).id;
});
afterAll(() => prisma.$disconnect());

const device = (lastSeenAt: Date, over: { userId?: string; revokedAt?: Date } = {}) =>
  prisma.device.create({
    data: {
      secretHash: newId().replaceAll('-', '').padEnd(64, '0'),
      platform: 'ANDROID',
      appVersion: '1.0.0',
      contentLocale: 'en',
      lastSeenAt,
      ...over,
    },
    select: { id: true },
  });

const ids = async (rows: Promise<{ id: string }[]>) =>
  (await rows).map((row) => row.id).sort(compareStrings);

describe('retention jobs', () => {
  it('devices-prune deletes anonymous devices unseen past the window, and says each was forgotten once', async () => {
    const stale = await device(past(DEVICE_RETENTION_DAYS));
    await device(past(DEVICE_RETENTION_DAYS), { revokedAt: now }); // forgotten earlier
    const recent = await device(inside(DEVICE_RETENTION_DAYS));
    const claimed = await device(past(DEVICE_RETENTION_DAYS), { userId });

    expect(await new DevicesPruneJob(prisma, new OutboxService()).run(now)).toEqual({ deleted: 2 });
    expect(await ids(prisma.device.findMany({ select: { id: true } }))).toEqual(
      [recent.id, claimed.id].sort(compareStrings),
    );
    // A device forgotten earlier already said so.
    const events = await prisma.outboxEvent.findMany({
      select: { subject: true, aggregateId: true },
    });
    expect(events).toEqual([{ subject: 'identity.device.forgotten', aggregateId: stale.id }]);
  });

  it('sessions-prune deletes sessions past expiry by the window', async () => {
    const session = (expiresAt: Date) =>
      prisma.session.create({
        data: {
          userId,
          familyId: newId(),
          refreshTokenHash: newId().replaceAll('-', '').padEnd(64, '0'),
          client: 'WEB',
          expiresAt,
        },
        select: { id: true },
      });
    await session(past(SESSION_RETENTION_AFTER_EXPIRY_DAYS));
    const kept = await session(inside(SESSION_RETENTION_AFTER_EXPIRY_DAYS));
    expect(await new SessionsPruneJob(prisma).run(now)).toEqual({ deleted: 1 });
    expect(await ids(prisma.session.findMany({ select: { id: true } }))).toEqual([kept.id]);
  });

  it('action-tokens-prune deletes tokens past expiry by the window', async () => {
    const token = (expiresAt: Date) =>
      prisma.actionToken.create({
        data: {
          userId,
          purpose: 'VERIFY_EMAIL',
          tokenHash: newId().replaceAll('-', '').padEnd(64, '0'),
          targetEmail: freshEmail(),
          expiresAt,
        },
        select: { id: true },
      });
    await token(past(ACTION_TOKEN_RETENTION_AFTER_EXPIRY_DAYS));
    const kept = await token(inside(ACTION_TOKEN_RETENTION_AFTER_EXPIRY_DAYS));
    expect(await new ActionTokensPruneJob(prisma).run(now)).toEqual({ deleted: 1 });
    expect(await ids(prisma.actionToken.findMany({ select: { id: true } }))).toEqual([kept.id]);
  });

  it('audit-prune deletes records that happened before the window', async () => {
    const record = (occurredAt: Date) =>
      prisma.auditLog.create({
        data: {
          eventId: newId(),
          occurredAt,
          service: 'identity',
          actorType: 'SYSTEM',
          action: 'USER_REGISTERED',
          resourceType: 'USER',
        },
        select: { id: true },
      });
    await record(past(AUDIT_RETENTION_DAYS));
    const kept = await record(inside(AUDIT_RETENTION_DAYS));
    expect(await new AuditPruneJob(prisma).run(now)).toEqual({ deleted: 1 });
    expect(await ids(prisma.auditLog.findMany({ select: { id: true } }))).toEqual([kept.id]);
  });

  it('email-deliveries-prune deletes records written before the window', async () => {
    const delivery = (createdAt: Date) =>
      prisma.emailDelivery.create({
        data: {
          template: 'VERIFY_EMAIL',
          eventId: newId(),
          provider: 'SMTP',
          status: 'SENT',
          createdAt,
        },
        select: { id: true },
      });
    await delivery(past(EMAIL_DELIVERY_RETENTION_DAYS));
    const kept = await delivery(inside(EMAIL_DELIVERY_RETENTION_DAYS));
    expect(await new EmailDeliveriesPruneJob(prisma).run(now)).toEqual({ deleted: 1 });
    expect(await ids(prisma.emailDelivery.findMany({ select: { id: true } }))).toEqual([kept.id]);
  });

  it('outbox-prune deletes rows published before the window, never an unpublished one', async () => {
    const row = (publishedAt: Date | null) =>
      prisma.outboxEvent.create({
        data: {
          subject: 'audit.record',
          payload: {},
          aggregateId: newId(),
          createdAt: past(OUTBOX_RETENTION_DAYS * 10),
          publishedAt,
        },
        select: { id: true },
      });
    await row(past(OUTBOX_RETENTION_DAYS));
    const recent = await row(inside(OUTBOX_RETENTION_DAYS));
    const unpublished = await row(null);
    expect(await outboxPruneJob(prisma).run(now)).toEqual({ deleted: 1 });
    expect(await ids(prisma.outboxEvent.findMany({ select: { id: true } }))).toEqual(
      [recent.id, unpublished.id].sort(compareStrings),
    );
  });
});
