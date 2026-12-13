import { describe, expect, it } from 'vitest';
import { oneOf } from './one-of';

describe('oneOf', () => {
  it('keeps a value the list holds and drops anything else', () => {
    const values = ['ACTIVE', 'DRAFT'] as const;
    expect(oneOf(values, 'DRAFT')).toBe('DRAFT');
    expect(oneOf(values, 'draft')).toBeNull();
    expect(oneOf(values, '')).toBeNull();
    expect(oneOf(values, null)).toBeNull();
    expect(oneOf(values, undefined)).toBeNull();
  });
});
