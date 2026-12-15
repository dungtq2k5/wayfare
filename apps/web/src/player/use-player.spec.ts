// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@wayfare/ui/testing';

vi.mock('@wayfare/api-client', () => ({}));
vi.mock('../analytics/analytics', () => ({ narrationTracker: {} }));
vi.mock('../tours/progress', () => ({}));

const { usePlayer } = await import('./use-player');
const { player } = await import('./player');

describe('the player’s state, for a component', () => {
  it('re-renders on every change', async () => {
    const rendered = await renderHook(() => usePlayer());
    expect(rendered.current().nowPlayingOpen).toBe(false);
    act(() => player.setNowPlaying(true));
    expect(rendered.current().nowPlayingOpen).toBe(true);
    act(() => player.setNowPlaying(false));
  });

  it('answers the state from module load on the server, not later changes', () => {
    player.setNowPlaying(true);
    function Probe() {
      const state = usePlayer();
      return createElement('span', null, `${state.phase}:${state.nowPlayingOpen}`);
    }
    expect(renderToString(createElement(Probe))).toBe('<span>idle:false</span>');
    player.setNowPlaying(false);
  });
});
