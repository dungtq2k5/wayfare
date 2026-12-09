import { MapPin, Soup } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { categoryIcon } from './category-icon';

describe('categoryIcon', () => {
  it("draws a mapped code's icon, and a new code as the pin", () => {
    expect(categoryIcon('STREET_FOOD')).toBe(Soup);
    expect(categoryIcon('NIGHT_MARKET')).toBe(MapPin);
  });
});
