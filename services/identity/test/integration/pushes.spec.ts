// The two pushes (ADR 0068) against the test database and the fake sender: the packs a device
// holds, the daily pack-update job, and the account-security notice.
import { compareStrings, newId } from '@wayfare/contracts';
import { buildAccountContext } from '@wayfare/nest-common/testing';
import type { catalogGrpc } from '@wayfare/contracts/grpc';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogServiceGrpcClient } from '../../src/modules/catalog-port/catalog-service-grpc.client';
import { PackUpdatesPushJob } from '../../src/modules/scheduled/pack-updates-push.job';
import { UNREGISTERED_TOKEN_PREFIX } from '../../src/providers/push/fake.push-sender';
import { testPrisma, truncateAll } from '../setup/database';
import { CLIENT, errorCodeOf, PASSWORD, registerAccount, registerDevice } from '../setup/fixtures';
import { identityServices } from '../setup/services';

const prisma = testPrisma();
const services = identityServices(prisma);
const { devices, auth, sender, push } = services;

beforeEach(async () => {
  await truncateAll(prisma);
  sender.reset();
});
afterAll(() => prisma.$disconnect());

/** A device with a token (and a UI language), as the app leaves it once notifications are allowed. */
async function withToken(token: string, uiLocale = 'en') {
  const device = await registerDevice(services);
  await devices.updateDevice({ pushToken: token, uiLocale, clearPushToken: false }, device.context);
  return device;
}

describe('the device’s push fields and packs', () => {
  it('sets the UI language and the token, and pushToken: null clears the token', async () => {
    const device = await withToken('tok-1', 'vi');
    expect(await prisma.device.findUniqueOrThrow({ where: { id: device.deviceId } })).toMatchObject(
      { uiLocale: 'vi', pushToken: 'tok-1' },
    );
    await devices.updateDevice({ clearPushToken: true }, device.context);
    expect(
      (await prisma.device.findUniqueOrThrow({ where: { id: device.deviceId } })).pushToken,
    ).toBeNull();
    expect(
      await errorCodeOf(
        devices.updateDevice({ pushToken: 'x', clearPushToken: true }, device.context),
      ),
    ).toBe('VALIDATION_FAILED');
  });

  it('replaces the whole set, refuses more than 50 or a repeat, and forgetting deletes it', async () => {
    const device = await registerDevice(services);
    const [a, b, c] = [newId(), newId(), newId()];
    await devices.setDevicePacks({ areaIds: [a, b] }, device.context);
    await devices.setDevicePacks({ areaIds: [b, c] }, device.context);
    const held = await prisma.devicePack.findMany({ where: { deviceId: device.deviceId } });
    expect(held.map((row) => row.areaId).toSorted(compareStrings)).toEqual(
      [b, c].toSorted(compareStrings),
    );
    const tooMany = Array.from({ length: 51 }, () => newId());
    expect(await errorCodeOf(devices.setDevicePacks({ areaIds: tooMany }, device.context))).toBe(
      'VALIDATION_FAILED',
    );
    expect(await errorCodeOf(devices.setDevicePacks({ areaIds: [a, a] }, device.context))).toBe(
      'VALIDATION_FAILED',
    );
    await devices.forgetDevice(device.context);
    expect(await prisma.devicePack.count({ where: { deviceId: device.deviceId } })).toBe(0);
  });
});

describe('pack-updates-push', () => {
  let areas: catalogGrpc.AreaVersion[] = [];
  const catalog = {
    offline: { call: () => Promise.resolve({ areas }) },
  } as unknown as CatalogServiceGrpcClient;
  const job = new PackUpdatesPushJob(prisma, catalog, push);
  const area = (contentVersion: string, mapPackVersion?: number): catalogGrpc.AreaVersion => ({
    areaId: AREA,
    code: 'hcmc-d1-core',
    nameVi: 'Quận 1',
    contentVersion,
    ...(mapPackVersion === undefined ? {} : { mapPackVersion }),
  });
  const AREA = newId();

  it('records an area’s first sight and pushes nothing', async () => {
    const holder = await withToken('tok-holder');
    await devices.setDevicePacks({ areaIds: [AREA] }, holder.context);
    areas = [area('10', 1)];
    await job.run();
    expect(sender.sent).toEqual([]);
    expect(await prisma.areaPackPush.findUniqueOrThrow({ where: { areaId: AREA } })).toMatchObject({
      mapPackVersion: 1,
      contentVersion: 10n,
    });
  });

  it('pushes a changed area to its unrevoked holders with a token, and no one else', async () => {
    const holder = await withToken('tok-holder', 'vi');
    const forgotten = await withToken('tok-forgotten');
    const tokenless = await registerDevice(services);
    const elsewhere = await withToken('tok-elsewhere');
    for (const device of [holder, forgotten, tokenless]) {
      await devices.setDevicePacks({ areaIds: [AREA] }, device.context);
    }
    await devices.setDevicePacks({ areaIds: [newId()] }, elsewhere.context);
    await prisma.device.update({
      where: { id: forgotten.deviceId },
      data: { revokedAt: new Date() },
    });
    areas = [area('10', 1)];
    await job.run();
    expect(sender.sent).toEqual([]);

    areas = [area('11', 1)];
    expect(await job.run()).toMatchObject({ areas: 1, pushed: 1, sent: 1 });
    expect(sender.sent.map((message) => message.token)).toEqual(['tok-holder']);
    expect(sender.sent[0]).toMatchObject({
      kind: 'pack-update',
      tag: `pack-update:${AREA}`,
      data: { kind: 'pack-update', areaId: AREA },
    });
    expect(sender.sent[0]!.title).toContain('Trung tâm Quận 1'); // vi's area.hcmc-d1-core

    sender.reset();
    await job.run(); // nothing moved since
    expect(sender.sent).toEqual([]);
    areas = [area('11', 2)]; // a new map pack alone
    await job.run();
    expect(sender.sent).toHaveLength(1);
  });

  it('clears a token FCM no longer knows', async () => {
    const gone = await withToken(`${UNREGISTERED_TOKEN_PREFIX}1`);
    await devices.setDevicePacks({ areaIds: [AREA] }, gone.context);
    areas = [area('1')];
    await job.run();
    areas = [area('2')];
    expect(await job.run()).toMatchObject({ sent: 0 });
    expect(
      (await prisma.device.findUniqueOrThrow({ where: { id: gone.deviceId } })).pushToken,
    ).toBeNull();
  });
});

describe('account-security', () => {
  async function signInOn(email: string, device: { context: Parameters<typeof auth.login>[1] }) {
    await auth.login({ email, password: PASSWORD, client: CLIENT.mobile }, device.context);
    await push.idle();
  }

  it('tells the account’s other devices of a sign-in, never the one it happened on or another account’s', async () => {
    const { email } = await registerAccount(services);
    const other = await registerAccount(services);
    const first = await withToken('tok-first');
    const second = await withToken('tok-second');
    const strangers = await withToken('tok-stranger');
    await signInOn(email, first);
    await signInOn(other.email, strangers);
    sender.reset();

    await signInOn(email, second);
    expect(sender.sent.map((message) => message.token)).toEqual(['tok-first']);
    expect(sender.sent[0]).toMatchObject({ kind: 'account-security', priority: 'HIGH' });
  });

  it('starts a notice only after the sign-in has answered', async () => {
    const { email } = await registerAccount(services);
    const phone = await withToken('tok-phone');
    await signInOn(email, phone);
    const tablet = await withToken('tok-tablet');
    // Nothing of the notice may run inside the call: under load its first send's work would hold
    // the answer past the gateway's deadline (ADR 0068).
    const queried = vi.spyOn(prisma.device, 'findMany');
    await auth.login({ email, password: PASSWORD, client: CLIENT.mobile }, tablet.context);
    expect(queried).not.toHaveBeenCalled();
    await push.idle();
    expect(queried).toHaveBeenCalledTimes(1);
    queried.mockRestore();
  });

  it('tells every other device of a password change, after it committed', async () => {
    const { email, session } = await registerAccount(services);
    const phone = await withToken('tok-phone');
    await signInOn(email, phone);
    sender.reset();
    await services.passwords.changePassword(
      { currentPassword: PASSWORD, newPassword: 'another horse battery' },
      buildAccountContext({ userId: session.user!.id }),
    );
    await push.idle();
    expect(sender.sent.map((message) => message.token)).toEqual(['tok-phone']);
  });
});
