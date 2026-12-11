import { compareStrings, UiBundleNamespace } from '@wayfare/contracts';
import { describe, expect, it } from 'vitest';
import { UI_NAMESPACES } from './locales';

describe('UI_NAMESPACES', () => {
  it('is every namespace contracts says a UI bundle serves', () => {
    expect([...UI_NAMESPACES].sort(compareStrings)).toEqual(
      Object.values(UiBundleNamespace).sort(compareStrings),
    );
  });
});
