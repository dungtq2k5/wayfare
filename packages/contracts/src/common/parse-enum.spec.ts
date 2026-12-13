import { describe, expect, it } from 'vitest';
import { fromWire, parseEnum } from './parse-enum';

enum Scope {
  BASIC = 'BASIC',
  LAUNCH = 'LAUNCH',
}

describe('parseEnum', () => {
  it('maps a known value to its member, and throws on any other', () => {
    expect(parseEnum(Scope, 'LAUNCH')).toBe(Scope.LAUNCH);
    expect(() => parseEnum(Scope, 'EXTRA')).toThrow('Unknown enum value "EXTRA"');
  });
});

describe('fromWire', () => {
  it('passes a value of a union inside the enum through as its member', () => {
    const wire: 'BASIC' | 'LAUNCH' = 'LAUNCH';
    const scope: Scope = fromWire(Scope, wire);
    expect(scope).toBe(Scope.LAUNCH);
    const back: 'BASIC' | 'LAUNCH' = Scope.BASIC;
    expect(back).toBe('BASIC');
  });

  it('refuses at compile time a union wider than the enum (checked by typecheck)', () => {
    const wider = 'EXTRA' as 'BASIC' | 'LAUNCH' | 'EXTRA';
    // @ts-expect-error 'EXTRA' is not one of Scope's values: the server added a value the enum lacks.
    expect(fromWire(Scope, wider)).toBe('EXTRA');
  });
});
