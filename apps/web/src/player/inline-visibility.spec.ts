// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { renderHook } from '@wayfare/ui/testing';
import { setInlineVisible, useInlineVisible } from './inline-visibility';

describe('the inline player on screen (WQ2)', () => {
  it('tells the mini player which Place’s inline player shows, and when it scrolls away', async () => {
    const rendered = await renderHook(() => useInlineVisible());
    expect(rendered.current()).toBeNull();
    act(() => setInlineVisible('a', 'p1'));
    expect(rendered.current()).toBe('p1');
    act(() => setInlineVisible('b', 'p1'));
    act(() => setInlineVisible('a', null));
    expect(rendered.current()).toBe('p1');
    act(() => setInlineVisible('b', null));
    expect(rendered.current()).toBeNull();
    rendered.unmount();
  });

  it('answers null on the server, where no inline player is on screen', () => {
    act(() => setInlineVisible('a', 'p1'));
    function Probe() {
      return createElement('span', null, useInlineVisible() ?? 'none');
    }
    expect(renderToString(createElement(Probe))).toBe('<span>none</span>');
    act(() => setInlineVisible('a', null));
  });
});
