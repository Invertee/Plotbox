import { describe, expect, it } from 'vitest';
import { algorithmDefaults, tonalStipple } from '@plotter/algorithms';
import { createDefaultState } from '@plotter/core';
import { geometryPenKey } from '../apps/web/src/renderKeys';

const options = {
  bounds: { minX: 10, minY: 10, maxX: 110, maxY: 80 },
  placement: { x: 10, y: 10, width: 100, height: 70 },
  width: 200,
  height: 140,
  nib: 0.3,
  passId: 'black',
  threshold: 128,
  settings: algorithmDefaults('raster.stipple'),
};
function raster(pixel: (x: number, y: number) => number) {
  return Float32Array.from({ length: options.width * options.height }, (_, i) =>
    pixel(i % options.width, Math.floor(i / options.width))
  );
}

describe('Tonal stippling', () => {
  it('varies both the number and diameter of dots with the local tone', () => {
    const luminance = raster((x) => [255, 210, 128, 60, 0][Math.floor(x / 40)]!);
    const paths = tonalStipple({ ...options, luminance });
    const groups = Array.from({ length: 5 }, (_, i) =>
      paths.filter((path) => Math.abs(path.points[0]!.x - (20 + i * 20)) < 9)
    );
    expect(groups[0]).toHaveLength(0);
    const diameter = (i: number) => {
      const xs = groups[i]![0]!.points.map((p) => p.x);
      return Math.max(...xs) - Math.min(...xs) + options.nib;
    };
    for (let i = 2; i < 5; i++) {
      expect(groups[i]!.length).toBeGreaterThan(groups[i - 1]!.length);
      expect(diameter(i)).toBeGreaterThan(diameter(i - 1));
    }
    expect(diameter(4)).toBeCloseTo(0.8, 1);
    expect(paths.every((p) => p.preserveGaps && p.passId === 'black' && p.points.length >= 2)).toBe(true);
  });

  it('keeps the full page represented at the dot limit and respects both clipping edges and nib width', () => {
    const opts = {
      ...options,
      settings: { dotLimit: 1000 },
      luminance: raster(() => 0),
      placement: { x: -5, y: 24, width: 92, height: 100 },
    };
    const paths = tonalStipple(opts);
    expect(paths.length).toBe(1000);
    expect(paths.at(-1)!.points[0]!.y).toBeGreaterThan(78);
    expect(paths.every((p) => p.points.every((q) => q.x >= 10.15 && q.x <= 86.85 && q.y >= 24.15 && q.y <= 79.85))).toBe(
      true
    );
    expect(tonalStipple(opts).slice(0, 10)).toEqual(paths.slice(0, 10));
    expect(tonalStipple({ ...opts, settings: { ...opts.settings, seed: 20 } })[0]).not.toEqual(paths[0]);
    expect(tonalStipple({ ...opts, placement: { ...opts.placement, x: 110 } })).toEqual([]);
  });

  it('lifts uneven paper but keeps fine dark strokes across shadows and highlights', () => {
    const luminance = raster((x, y) => (x === 80 || x === 140 ? 20 : 220 - y * 0.65));
    const paths = tonalStipple({ ...options, settings: { liftPaper: true }, luminance });
    expect(paths.length).toBeGreaterThan(100);
    expect(paths.length).toBeLessThan(tonalStipple({ ...options, luminance }).length / 5);
    for (const x of [50, 80]) {
      const dots = paths.filter((p) => Math.abs(p.points[0]!.x - x) < 1);
      expect(dots.some((p) => p.points[0]!.y < 15)).toBe(true);
      expect(dots.some((p) => p.points[0]!.y > 75)).toBe(true);
    }
  });

  it('recomputes pen-aware geometry on width changes and keeps classic scatter available', () => {
    const state = createDefaultState('raster', {
      preset: 'A4',
      orientation: 'portrait',
      widthMm: 210,
      heightMm: 297,
      marginMm: 10,
    });
    state.algorithmId = 'raster.stipple';
    state.algorithmSettings = options.settings;
    expect(state.algorithmSettings.distribution).toBe('tonal');
    const key = geometryPenKey(state);
    state.pens[0]!.widthMm = 0.55;
    expect(geometryPenKey(state)).not.toBe(key);
    state.algorithmSettings = { distribution: 'scatter' };
    expect(geometryPenKey(state)).toBe('');
  });
});
