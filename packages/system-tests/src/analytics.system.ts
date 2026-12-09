// analytics through the gateway: the consent-free runtime lane counts a device in its area this
// hour, read straight from analytics' counters; a consented event is accepted for the rollups.
import { LEGAL_DOCUMENT_VERSIONS, newId } from '@wayfare/contracts';
import { describe, expect, inject, it } from 'vitest';
import { newDevice, superAdmin } from './support/actors';
import { waitFor } from './support/wait';

describe('analytics', () => {
  it('counts a device in its area this hour', async () => {
    const areaId = inject('areaId');
    const device = await newDevice('telemetry');
    await device.call('device: report activity', 'POST', '/telemetry/activity', {
      status: 204,
      body: { areaId },
    });
    const admin = await superAdmin();
    const area = await waitFor('the area in this hour’s runtime activity', async () => {
      const read = await admin.data<{ current: { areas: { areaId: string; estimate: number }[] } }>(
        'staff read runtime activity',
        'GET',
        '/admin/analytics/runtime-activity?current=true',
      );
      return read.current.areas.find((a) => a.areaId === areaId && a.estimate >= 1);
    });
    expect(area.estimate).toBeGreaterThanOrEqual(1);
  });

  it('accepts a consented event', async () => {
    const device = await newDevice('events');
    const analyticsDeviceId = newId();
    await device.call('device: grant consent', 'POST', '/analytics/consent', {
      status: 204,
      body: {
        analyticsDeviceId,
        state: 'GRANTED',
        policyVersion: LEGAL_DOCUMENT_VERSIONS.PRIVACY_POLICY,
      },
    });
    const stored = await device.data<{ stored: number }>(
      'device: send an event',
      'POST',
      '/analytics/events',
      {
        status: 202,
        body: {
          analyticsDeviceId,
          events: [
            {
              id: newId(),
              sessionId: newId(),
              type: 'APP_OPENED',
              occurredAt: new Date().toISOString(),
              props: {},
            },
          ],
        },
      },
    );
    expect(stored.stored).toBe(1);
  });
});
