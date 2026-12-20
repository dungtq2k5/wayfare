import { describe, expect, it } from 'vitest';
import { CARD_DIRECTION, cardRows } from './card-rows';

describe('the walk card’s rows (round 27’s §14)', () => {
  it('reads the main row first, and draws it last: Stop stays at the bottom', () => {
    expect(cardRows(true)).toEqual(['main', 'notes']);
    expect(CARD_DIRECTION).toBe('column-reverse');
  });

  it('is the main row alone when there is nothing to say', () => {
    expect(cardRows(false)).toEqual(['main']);
  });
});
