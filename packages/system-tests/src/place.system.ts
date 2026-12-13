// catalog and narration together: staff create a Place, narration (fake providers) writes its
// localizations and audio, the admin socket hears the job finish through Redis, the gate opens, and
// a tourist's device finds the Place nearby, by its printed code, in a sync, and through its QR.
import { inject, describe, expect, it } from 'vitest';
import { newDevice, superAdmin } from './support/actors';
import { RUN, SYSTEM } from './support/env';
import { Frames } from './support/socket';
import { waitFor } from './support/wait';
import { SYSTEM_AREA } from './global-setup';

interface JobFrame {
  targetId: string;
  status: string;
}

describe('a Place, from staff to tourist', () => {
  it('is narrated, activated and found by a device', async () => {
    const areaId = inject('areaId');
    const admin = await superAdmin();
    // Open first: the job starts within milliseconds of the create.
    const frames = await Frames.open(admin, 'the admin socket');
    try {
      const { lat, lng } = SYSTEM_AREA.center;
      const created = await admin.data<{
        place: { id: string; publicCode: string; status: string; areaId: string };
      }>('staff create a Place', 'POST', '/admin/places', {
        status: 201,
        body: {
          nameVi: `Điểm kiểm thử ${RUN}`,
          descriptionVi: 'Một điểm của bộ kiểm thử hệ thống, xóa khi kiểm thử kết thúc.',
          categoryCode: 'LANDMARK',
          location: { lat, lng },
          triggerRadiusM: 40,
          narrationPriority: 70,
          photos: [],
          openingHours: [],
          requestActivation: true,
        },
      });
      const place = created.place;
      expect(place).toMatchObject({ status: 'PROCESSING', areaId });

      try {
        await frames.next<JobFrame>(
          'narration:job:status',
          (frame) => frame.targetId === place.id && frame.status === 'COMPLETED',
          'narration’s job COMPLETED frame on the admin socket',
          45_000,
        );
        await waitFor('the Place ACTIVE once its English text and audio exist', async () => {
          const read = await admin.data<{ status: string }>(
            'read the Place',
            'GET',
            `/admin/places/${place.id}`,
          );
          return read.status === 'ACTIVE' ? read : undefined;
        });

        const device = await newDevice('tourist');
        const near = await device.data<{ id: string }[]>(
          'tourist: places nearby',
          'GET',
          `/places/nearby?lat=${lat}&lng=${lng}&radiusM=500&limit=50&lang=en`,
        );
        expect(near.map((p) => p.id)).toContain(place.id);

        const byCode = await device.data<{ id: string }>(
          'tourist: the printed code',
          'GET',
          `/places/by-code/${place.publicCode}?lang=en`,
        );
        expect(byCode.id).toBe(place.id);

        // Sync hides the newest few seconds of changes (SYNC_SAFETY_LAG_MS).
        const synced = await waitFor(
          'the Place in a sync of its area, with English audio',
          async () => {
            const page = await device.data<{
              places: { id: string; localization: { audio: unknown } }[];
            }>('tourist: sync the area', 'GET', `/sync/places?areaId=${areaId}&lang=en`);
            return page.places.find((p) => p.id === place.id && p.localization.audio !== null);
          },
          { deadlineMs: 20_000, everyMs: 1_000 },
        );
        expect(synced.id).toBe(place.id);

        const camera = await fetch(`${SYSTEM.gateway}/q/${place.publicCode}`, {
          redirect: 'manual',
        });
        expect(camera.status).toBe(302);
        expect(camera.headers.get('location')).toMatch(new RegExp(`/p/${place.publicCode}(\\?|$)`));
      } finally {
        await admin.call('clean up the Place', 'DELETE', `/admin/places/${place.id}`, {
          status: 204,
        });
      }
    } finally {
      frames.close();
    }
  });
});
