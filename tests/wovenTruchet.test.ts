import { describe, expect, it } from 'vitest';
import { generateAlgorithm, algorithmDefaults, ALGORITHMS } from '@plotter/algorithms';
import { pathLength } from '@plotter/geometry';
import type { CanvasSettings } from '@plotter/core';

const canvas: CanvasSettings = { widthMm: 40, heightMm: 40, marginMm: 10, orientation: 'portrait', preset: 'custom' };
const id = 'generative.truchet-v2';
function draw(options = {}, sheet = canvas) {
  return generateAlgorithm(
    id,
    sheet,
    {
      ...algorithmDefaults(id),
      tileSize: 20,
      variation: 0,
      lineCount: 12,
      bandWidth: 88,
      gap: 0.65,
      weave: 'top',
      colourMode: 'depth',
      ...options,
    },
    ['ink', 'under']
  ).paths;
}

describe('Woven Truchet tiles', () => {
  it('keeps the original and knocks the full width of the upper band out of the lower arcs', () => {
    expect(ALGORITHMS.some((a) => a.id === 'generative.truchet')).toBe(true);
    const woven = draw();
    const transparent = draw({ weave: 'none' });
    expect(transparent).toHaveLength(24);
    expect(woven.filter((p) => p.passId === 'ink')).toHaveLength(12);
    const under = woven.filter((p) => p.passId === 'under');
    expect(under.length).toBeGreaterThan(12);
    expect(under.every((p) => p.preserveGaps && p.points.every((q) => Math.hypot(q.x - 10, q.y - 10) >= 19.45 - 1e-6))).toBe(
      true
    );
    const length = (paths: typeof woven) => paths.reduce((n, p) => n + pathLength(p), 0);
    expect(length(woven)).toBeLessThan(length(transparent));
    expect(length(draw({ gap: 1 }))).toBeLessThan(length(woven));
  });
  it('stitches the edge turns into continuous, closed ribbons within the margins', () => {
    const sheet = { ...canvas, widthMm: 170, heightMm: 220 };
    const options = {
      loopEdges: true,
      variation: 1,
      colourMode: 'ribbons',
      lineCount: 6,
      weave: 'none',
      seed: 230,
      mirror: 'both',
    };
    const paths = draw(options, sheet);
    expect(paths.length).toBeGreaterThan(0);
    expect(
      paths.every(
        (p) => p.closed && pathLength(p) > 0 && p.points.every((q) => q.x >= 10 && q.x <= 160 && q.y >= 10 && q.y <= 210)
      )
    ).toBe(true);
    expect(new Set(paths.map((p) => p.passId)).size).toBe(2);
    expect(draw(options, sheet)).toEqual(paths);
    expect(draw({ ...options, seed: 745 }, sheet)).not.toEqual(paths);
  });
  it('explains how to fit oversized loops on the page', () => {
    expect(() => draw({ loopEdges: true })).toThrow(/Reduce the tile size/);
  });
});
