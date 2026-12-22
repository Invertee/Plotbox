import { describe, expect, it } from 'vitest';
import { DEFAULT_BORDER, type CanvasSettings, type PlotGeometry } from '@plotter/core';
import { applyPlotBorder } from '@plotter/geometry';

const canvas: CanvasSettings = { preset: 'custom', orientation: 'landscape', widthMm: 100, heightMm: 80, marginMm: 5 };
const geometry: PlotGeometry = {
  generator: 'test',
  generatedAt: new Date(0).toISOString(),
  paths: [{ id: 'crossing', layerId: 'layer-1', passId: 'pass-1', points: [{ x: 0, y: 40 }, { x: 100, y: 40 }] }],
};

describe('plot borders', () => {
  it('leaves geometry unchanged when both border options are off', () => {
    expect(applyPlotBorder(geometry, canvas, DEFAULT_BORDER)).toBe(geometry);
  });

  it('cuts artwork out of the whitespace band', () => {
    const result = applyPlotBorder(geometry, canvas, { ...DEFAULT_BORDER, whitespace: true, insetMm: 10, whitespaceWidthMm: 8 });
    expect(result.paths).toHaveLength(3);
    expect(result.paths.map(path => path.points.map(point => point.x))).toEqual([[0, 10], [18, 82], [90, 100]]);
    expect(result.paths.every(path => path.preserveGaps)).toBe(true);
  });

  it('draws repeatable, in-bounds decorative borders with distinct strokes', () => {
    const patterns = ['double', 'scale', 'sketch', 'loops', 'signature', 'braid', 'text'] as const;
    for (const pattern of patterns) {
      const settings = { ...DEFAULT_BORDER, enabled: true, pattern, passId: 'p', insetMm: 0 };
      const { paths } = applyPlotBorder({ ...geometry, paths: [] }, canvas, settings);
      expect(paths.length).toBeGreaterThan(1);
      expect(paths.every(path => path.passId === 'p' && path.preserveGaps)).toBe(true);
      expect(paths.every(path => path.points.every(p => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 80))).toBe(true);
      expect(paths).toEqual(applyPlotBorder({ ...geometry, paths: [] }, canvas, settings).paths);
      if (pattern === 'double') expect(paths).toHaveLength(2);
      if (pattern === 'text') expect(paths).not.toEqual(applyPlotBorder({ ...geometry, paths: [] }, canvas, { ...settings, text: 'HELLO' }).paths);
    }
  });

  it('fits inward stamp perforations on all four sides in one closed stroke', () => {
    const settings = { ...DEFAULT_BORDER, enabled: true, pattern: 'stamp' as const, insetMm: 0, passId: 'stamp-pen' };
    const stamp = applyPlotBorder({ ...geometry, paths: [] }, canvas, settings).paths;
    expect(stamp).toHaveLength(1);
    expect(stamp[0]).toMatchObject({ closed: true, preserveGaps: true, passId: 'stamp-pen' });
    const points = stamp[0]!.points;
    expect(points).toEqual(expect.arrayContaining([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }]));
    expect(points.filter(p => p.y === 2)).toHaveLength(12);
    expect(points.filter(p => p.y === 78)).toHaveLength(12);
    expect(points.filter(p => p.x === 2)).toHaveLength(9);
    expect(points.filter(p => p.x === 98)).toHaveLength(9);
    const narrow = applyPlotBorder(geometry, canvas, { ...settings, whitespace: true, whitespaceWidthMm: 2, amplitudeMm: 10 });
    expect(narrow.paths.at(-1)!.points.every(({ x, y }) => {
      const edge = Math.min(x, y, 100 - x, 80 - y);
      return edge >= 1 && edge <= 2;
    })).toBe(true);
  });

  it('creates selectable plotted patterns on the requested pass', () => {
    const waves = applyPlotBorder({ ...geometry, paths: [] }, canvas, { ...DEFAULT_BORDER, enabled: true, pattern: 'waves', passId: 'pass-2' });
    expect(waves.paths).toHaveLength(1);
    expect(waves.paths[0]?.layerId).toBe('plot-border');
    expect(waves.paths[0]?.passId).toBe('pass-2');
    expect(waves.paths[0]?.points.length).toBeGreaterThan(20);

    const dots = applyPlotBorder({ ...geometry, paths: [] }, canvas, { ...DEFAULT_BORDER, enabled: true, pattern: 'dotted' });
    expect(dots.paths.length).toBeGreaterThan(10);
    expect(dots.paths.every(path => path.closed)).toBe(true);
  });
});
