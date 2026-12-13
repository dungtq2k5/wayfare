import type { TestProject } from 'vitest/node';
import { superAdmin } from './support/actors';

/** The suite's one Area: active Areas may not overlap, so every run reuses it (far from the pilot). */
export const SYSTEM_AREA = {
  code: 'system-tests',
  nameVi: 'Khu kiểm thử hệ thống',
  isActive: true,
  sortOrder: 990,
  defaultZoom: 16,
  center: { lat: 11.94, lng: 108.44 },
  boundary: {
    type: 'Polygon',
    coordinates: [
      [
        [108.435, 11.935],
        [108.445, 11.935],
        [108.445, 11.945],
        [108.435, 11.945],
        [108.435, 11.935],
      ],
    ],
  },
} as const;

declare module 'vitest' {
  export interface ProvidedContext {
    areaId: string;
  }
}

/** Once per run: the Area every path works in, made on a fresh stack and reused after. */
export default async function setup(project: TestProject): Promise<void> {
  const admin = await superAdmin();

  const areas = await admin.data<{ id: string; code: string; isActive: boolean }[]>(
    'setup: list the areas',
    'GET',
    '/admin/areas',
  );
  let area = areas.find((a) => a.code === SYSTEM_AREA.code);
  if (area === undefined) {
    area = (
      await admin.data<{ area: { id: string; code: string; isActive: boolean } }>(
        'setup: create the system tests’ area',
        'POST',
        '/admin/areas',
        { status: 201, body: SYSTEM_AREA },
      )
    ).area;
  } else if (!area.isActive) {
    await admin.call('setup: reactivate the area', 'PATCH', `/admin/areas/${area.id}`, {
      body: { isActive: true },
    });
  }
  project.provide('areaId', area.id);
}
