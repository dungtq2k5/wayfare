import type { PlaceSyncRecordStored } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { byAreaThenName, byDistance } from './place-order';

const place = (id: string, name: string, areaId = 'area-1', lat = 10.77, lng = 106.7) =>
  ({
    id,
    areaId,
    location: { lat, lng },
    localization: { name },
  }) as unknown as PlaceSyncRecordStored;

describe('names, for a reader of Vietnamese', () => {
  it('are ordered by their letters, marks after the bare letter, collator or not', () => {
    const records = ['Chợ', 'Dinh', 'Bưu điện', 'Bảo tàng'].map((name, i) =>
      place(String(i), name),
    );
    const expected = ['Bảo tàng', 'Bưu điện', 'Chợ', 'Dinh'];
    for (const collatorOf of [undefined, () => null])
      expect(
        byAreaThenName(records, null, 'vi', collatorOf).map(
          (item) => item.record.localization.name,
        ),
      ).toEqual(expected);
  });
});

describe('byDistance', () => {
  it('orders nearest first with a distance and a walking time', () => {
    const origin = { lat: 10.77, lng: 106.7 };
    const listed = byDistance(
      [place('far', 'Far', 'a', 10.78, 106.7), place('near', 'Near', 'a', 10.771, 106.7)],
      origin,
    );
    expect(listed.map((item) => item.record.id)).toEqual(['near', 'far']);
    expect(listed[0]).toMatchObject({ distanceM: 111, walkingMinutes: 2 });
  });
});

describe('byAreaThenName', () => {
  it('puts the area in view first, then orders by name, and hides distances', () => {
    const listed = byAreaThenName(
      [
        place('1', 'B', 'area-2'),
        place('2', 'A', 'area-2'),
        place('3', 'Z', 'area-1'),
        place('4', 'C', 'area-1'),
      ],
      'area-2',
      'en',
    );
    expect(listed.map((item) => item.record.id)).toEqual(['2', '1', '4', '3']);
    expect(listed.every((item) => item.distanceM === null)).toBe(true);
  });
});

describe('ties', () => {
  it('break by id between two Places at the same distance', () => {
    const origin = { lat: 10.77, lng: 106.7 };
    for (const order of [
      ['b', 'a'],
      ['a', 'b'],
    ]) {
      const listed = byDistance(
        order.map((id) => place(id, id)),
        origin,
      );
      expect(listed.map((item) => item.record.id)).toEqual(['a', 'b']);
    }
  });

  it('order the other areas by their ids, after the one in view, and with no area in view', () => {
    const records = [
      place('1', 'A', 'area-3'),
      place('2', 'A', 'area-2'),
      place('3', 'A', 'area-1'),
    ];
    expect(byAreaThenName(records, 'area-3', 'en').map((item) => item.record.id)).toEqual([
      '1',
      '3',
      '2',
    ]);
    expect(byAreaThenName(records, null, 'en').map((item) => item.record.id)).toEqual([
      '3',
      '2',
      '1',
    ]);
  });
});
