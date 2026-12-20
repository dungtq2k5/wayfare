// pnpm --filter @wayfare/identity push:test --device <id> --kind pack-update|account-security
// [--area <id>] [--area-code <code>] [--area-name <name>] — sends one real push to one device through
// FCM (ADR 0068), for the manual check on an emulator or a phone. No `--` before the flags: pnpm
// would pass it on, and parseArgs refuses it. Refused in production and without FCM configured.
// Runs from the build output, so the package script builds first.
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { newId } from '@wayfare/contracts';
import { PrismaClient } from '../../generated/prisma/client';
import { buildPushMessage } from '../modules/push/domain/push-message';
import { FcmPushSender } from '../providers/push/fcm.push-sender';
import { PUSH_KINDS } from '../providers/push/push-sender';
import type { PushKind } from '../providers/push/push-sender';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('push:test is refused in production');
  const { FCM_PROJECT_ID: projectId, FCM_SERVICE_ACCOUNT_JSON: keyFile } = process.env;
  if (!projectId || !keyFile) throw new Error('Set FCM_PROJECT_ID and FCM_SERVICE_ACCOUNT_JSON');
  const { values } = parseArgs({
    options: {
      device: { type: 'string' },
      kind: { type: 'string' },
      area: { type: 'string' },
      'area-code': { type: 'string', default: 'hcmc-d1-core' },
      'area-name': { type: 'string', default: 'Quận 1' },
    },
  });
  const kind = values.kind as PushKind;
  if (values.device === undefined || !PUSH_KINDS.includes(kind)) {
    throw new Error(
      `Usage: --device <id> --kind ${PUSH_KINDS.join('|')} [--area <id>] [--area-code <code>] [--area-name <name>]`,
    );
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const device = await prisma.device.findUnique({
      where: { id: values.device },
      select: { pushToken: true, uiLocale: true },
    });
    if (device?.pushToken == null) throw new Error('That device has no push token');
    const message = buildPushMessage(
      kind,
      { token: device.pushToken, uiLocale: device.uiLocale },
      kind === 'pack-update'
        ? {
            id: values.area ?? newId(),
            code: values['area-code'],
            nameVi: values['area-name'],
          }
        : null,
    );
    const outcome = await new FcmPushSender(projectId, keyFile).send(message);
    console.log(`${kind} (${device.uiLocale ?? 'en'}):`, outcome);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
