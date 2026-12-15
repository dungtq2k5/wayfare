import { describe, expect, it } from 'vitest';
import { isDay, parseDay } from './day';

describe('a calendar day used by the forms', () => {
  it.each(['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00'])(
    'keeps %s out of date formatting',
    (value) => {
      expect(isDay(value)).toBe(false);
      expect(parseDay(value)).toBeNull();
    },
  );

  it('normalizes a valid leap day before checking the ISO value', () => {
    expect(isDay('29/02/2024')).toBe(false);
    expect(parseDay('29/02/2024')).toBe('2024-02-29');
    expect(isDay('2024-02-29')).toBe(true);
    expect(parseDay('29/02/2026')).toBeNull();
    expect(parseDay('1 Jan 10000')).toBeNull();
  });
});

describe('parseDay', () => {
  it.each([
    ['30 Oct 2026', '2026-10-30'],
    ['30 October 2026', '2026-10-30'],
    ['30 thg 10, 2026', '2026-10-30'],
    ['30/10/2026', '2026-10-30'],
    ['3.1.2027', '2027-01-03'],
    ['2026-10-30', '2026-10-30'],
  ])('%s → %s', (text, day) => {
    expect(parseDay(text)).toBe(day);
  });

  it.each(['', '31 Feb 2026', '10/30/2026', 'tomorrow', '30 Oct'])('refuses %j', (text) => {
    expect(parseDay(text)).toBeNull();
  });
});
