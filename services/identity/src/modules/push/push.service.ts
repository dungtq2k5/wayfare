import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { Platform } from '@wayfare/contracts';
import { PushSender } from '../../providers/push/push-sender';
import type { PushKind } from '../../providers/push/push-sender';
import { PrismaService } from '../prisma/prisma.service';
import { buildPushMessage } from './domain/push-message';
import type { PushArea } from './domain/push-message';

/** At most this many sends in flight (ADR 0068). */
const SEND_CONCURRENCY = 4;

/** How long shutdown waits for notices in flight. */
const DRAIN_TIMEOUT_MS = 15_000;

/** A device a push goes to. */
export interface PushDevice {
  readonly id: string;
  readonly pushToken: string;
  readonly uiLocale: string | null;
}

/** What one fan-out came to, for the caller's log line. */
export interface PushReport {
  readonly sent: number;
  readonly unregistered: number;
  readonly failed: number;
}

/**
 * Sends a push to devices, one request per token, a few at a time. A token FCM no longer knows is
 * cleared; any other failure is logged by kind and skipped. Logs carry counts and kinds, never a
 * token. Never called inside a transaction: a network call there holds its row locks.
 */
@Injectable()
export class PushService implements OnApplicationShutdown {
  private readonly logger = new Logger(PushService.name);
  private readonly inFlight = new Set<Promise<unknown>>();

  constructor(
    private readonly sender: PushSender,
    private readonly prisma: PrismaService,
  ) {}

  async send(
    kind: PushKind,
    devices: readonly PushDevice[],
    area: PushArea | null = null,
  ): Promise<PushReport> {
    const report = { sent: 0, unregistered: 0, failed: 0 };
    const failures = new Map<string, number>();
    const queue = [...devices];
    const worker = async (): Promise<void> => {
      for (let device = queue.shift(); device !== undefined; device = queue.shift()) {
        const outcome = await this.sender.send(
          buildPushMessage(kind, { token: device.pushToken, uiLocale: device.uiLocale }, area),
        );
        if (outcome === 'sent') report.sent += 1;
        else if (outcome === 'unregistered') {
          report.unregistered += 1;
          // Only if the row still holds that token: a newer one may have replaced it meanwhile.
          await this.prisma.device.updateMany({
            where: { id: device.id, pushToken: device.pushToken },
            data: { pushToken: null },
          });
        } else {
          report.failed += 1;
          failures.set(outcome.failed, (failures.get(outcome.failed) ?? 0) + 1);
        }
      }
    };
    await Promise.all(Array.from({ length: SEND_CONCURRENCY }, worker));
    if (devices.length > 0) {
      this.logger.log(
        {
          kind,
          ...report,
          ...(failures.size > 0 ? { failures: Object.fromEntries(failures) } : {}),
        },
        'Pushes sent',
      );
    }
    return report;
  }

  /**
   * `account-security` to the account's unrevoked Android devices with a token, except the one that
   * caused it (ADR 0068). Call it after the transaction committed; it returns at once and never
   * throws. Its work starts on the next turn of the event loop, once the caller has answered: a
   * first send's own work (the sender's first token) must never hold the request.
   */
  securityNotice(userId: string, exceptDeviceId: string | null): void {
    const notice: Promise<unknown> = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() =>
        this.prisma.device.findMany({
          where: {
            userId,
            platform: Platform.ANDROID,
            revokedAt: null,
            pushToken: { not: null },
            ...(exceptDeviceId === null ? {} : { id: { not: exceptDeviceId } }),
          },
          select: { id: true, pushToken: true, uiLocale: true },
        }),
      )
      .then((devices) =>
        this.send(
          'account-security',
          devices.map((device) => ({ ...device, pushToken: device.pushToken! })),
        ),
      )
      .catch((error: unknown) => {
        this.logger.error(
          { kind: error instanceof Error ? error.name : 'unknown' },
          'Security notice failed',
        );
      })
      .finally(() => this.inFlight.delete(notice));
    this.inFlight.add(notice);
  }

  /** Resolves once no notice is in flight. */
  async idle(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
  }

  async onApplicationShutdown(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), DRAIN_TIMEOUT_MS);
    });
    const outcome = await Promise.race([this.idle().then(() => 'idle' as const), timedOut]);
    clearTimeout(timer);
    if (outcome === 'timeout') {
      this.logger.error({ abandoned: this.inFlight.size }, 'Shutdown abandoned security notices');
    }
  }
}
