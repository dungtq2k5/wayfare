// @vitest-environment happy-dom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { JobHealthBadge } from './content';
import type { JobHealthTone } from './content';

const draw = (health: JobHealthTone) => {
  const box = document.createElement('div');
  box.innerHTML = renderToStaticMarkup(
    createElement(JobHealthBadge, { health, children: `label-${health}` }),
  );
  return box.firstElementChild!;
};

describe('the job health badge (round 41)', () => {
  it.each<[JobHealthTone, string]>([
    ['healthy', 'lucide-circle-check'],
    ['stale', 'lucide-clock'],
    ['failing', 'lucide-circle-x'],
    ['never-ran', 'lucide-circle-dashed'],
  ])('%s says its label in words, its icon hidden from readers', (health, icon) => {
    const badge = draw(health);
    expect(badge.textContent).toBe(`label-${health}`);
    const svg = badge.querySelector('svg')!;
    expect(svg.getAttribute('class')).toContain(icon);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('gives each health its own look, never colour alone', () => {
    const looks = (['healthy', 'stale', 'failing', 'never-ran'] as const).map(
      (health) =>
        `${draw(health).className}|${draw(health).querySelector('svg')!.getAttribute('class')}`,
    );
    expect(new Set(looks).size).toBe(4);
  });
});
