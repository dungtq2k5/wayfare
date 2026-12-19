import { Injectable, Logger } from '@nestjs/common';
import { DAY_MS, Platform } from '@wayfare/contracts';
import { SYSTEM_ORIGIN } from '@wayfare/nest-common';
import type { ScheduledJob } from '@wayfare/nest-common';
import { CatalogServiceGrpcClient } from '../catalog-port/catalog-service-grpc.client';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';

/** Where an area stands: its published map pack and its content. */
interface AreaStand {
  readonly mapPackVersion: number | null;
  readonly contentVersion: bigint;
}

/** True when an area moved since its last record. */
export function changed(before: AreaStand, now: AreaStand): boolean {
  return (
    before.mapPackVersion !== now.mapPackVersion || before.contentVersion !== now.contentVersion
  );
}

/**
 * Tells the phones holding an area's pack that it changed (ADR 0068, rdm-spec I-16, I-17): asks
 * catalog where each active area stands, pushes `pack-update` to the unrevoked Android devices with
 * a token that hold a changed area, then records where it stands. An area seen for the first time
 * is only recorded, so deploying the job pushes nothing.
 */
@Injectable()
export class PackUpdatesPushJob implements ScheduledJob {
  readonly name = 'pack-updates-push';
  readonly everyMs = DAY_MS;
  readonly cron = '0 9 * * *';
  private readonly logger = new Logger(PackUpdatesPushJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogServiceGrpcClient,
    private readonly push: PushService,
  ) {}

  async run(now: Date = new Date()): Promise<{ areas: number; pushed: number; sent: number }> {
    const { areas } = await this.catalog.offline.call(
      'areaVersions',
      {},
      { kind: 'anonymous', origin: SYSTEM_ORIGIN },
    );
    const recorded = new Map(
      (await this.prisma.areaPackPush.findMany()).map((row) => [row.areaId, row]),
    );
    let pushed = 0;
    let sent = 0;
    for (const area of areas) {
      const stand: AreaStand = {
        mapPackVersion: area.mapPackVersion ?? null,
        contentVersion: BigInt(area.contentVersion),
      };
      const before = recorded.get(area.areaId);
      if (before !== undefined && !changed(before, stand)) continue;
      if (before !== undefined) {
        const holders = await this.prisma.device.findMany({
          where: {
            platform: Platform.ANDROID,
            revokedAt: null,
            pushToken: { not: null },
            packs: { some: { areaId: area.areaId } },
          },
          select: { id: true, pushToken: true, uiLocale: true },
        });
        const report = await this.push.send(
          'pack-update',
          holders.map((device) => ({ ...device, pushToken: device.pushToken! })),
          { id: area.areaId, code: area.code, nameVi: area.nameVi },
        );
        pushed += 1;
        sent += report.sent;
      }
      await this.prisma.areaPackPush.upsert({
        where: { areaId: area.areaId },
        create: { areaId: area.areaId, ...stand, pushedAt: now },
        update: { ...stand, pushedAt: now },
      });
    }
    this.logger.log({ areas: areas.length, pushed, sent }, 'Pack updates checked');
    return { areas: areas.length, pushed, sent };
  }
}
