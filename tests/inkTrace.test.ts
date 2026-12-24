import { describe, it, expect } from 'vitest';
import { generateInkTrace, INK_TRACE, algorithmDefaults } from '@plotter/algorithms';
import { createDefaultState, type PlotPath } from '@plotter/core';
import { generateGCode } from '@plotter/gcode';
import { inkSvg } from '../apps/web/src/inkSvg';
import { geometryPenKey } from '../apps/web/src/renderKeys';

const width = 140,
  height = 100;
const canvas = { preset: 'custom', widthMm: 34, heightMm: 26, marginMm: 3, orientation: 'landscape' } as const;
const bounds = { minX: 3, maxX: 31, minY: 3, maxY: 23 };
const placement = { x: 3, y: 3, width: 28, height: 20 };
const defaults = algorithmDefaults(INK_TRACE.id);
const state = { ...createDefaultState('raster', canvas), algorithmId: INK_TRACE.id };
const frame = (x: number, y: number) =>
  x >= 12 && x < 128 && y >= 12 && y < 88 && !(x >= 38 && x < 102 && y >= 35 && y < 65);
function render(black: (x: number, y: number) => boolean, settings = {}, extra = {}) {
  const luminance = Float32Array.from({ length: width * height }, (_, i) =>
    black(i % width, Math.floor(i / width)) ? 0 : 255
  );
  return generateInkTrace({
    width,
    height,
    luminance,
    bounds,
    placement,
    threshold: 128,
    passId: 'pass-1',
    penWidth: 0.4,
    settings: { ...defaults, ...settings },
    ...extra,
  });
}
const fill = (paths: PlotPath[]) => paths.filter((p) => p.channel === 'ink-fill');
describe('Linocut ink trace', () => {
  it('follows a one-pixel line once, without doubled outlines, specks or hatch marks', () => {
    const result = render((x, y) => (y === 50 && x > 5 && x < 135) || (x === 1 && y === 1));
    expect(result.paths).toHaveLength(1);
    const p = result.paths[0]!;
    expect(p).toMatchObject({ channel: 'ink-line', closed: false, preserveGaps: true, passId: 'pass-1' });
    expect(p.points.every((q) => Math.abs(q.y - 13.1) < 0.12)).toBe(true);
    expect(Math.abs(p.points.at(-1)!.x - p.points[0]!.x)).toBeGreaterThan(25);
  });
  it('uses nested pen-width offsets, keeping the window inside a black frame clear', () => {
    const solid = render(frame);
    const lines = render(frame, { traceStyle: 'lines' });
    const fills = fill(solid.paths);
    expect(fills.length).toBeGreaterThan(5);
    expect(fills.every((p) => p.closed && p.preserveGaps)).toBe(true);
    expect(solid.paths.filter((p) => p.channel === 'ink-line')).toEqual(lines.paths);
    expect(solid.paths.every((p) => p.points.every((q) => q.x < 10.6 || q.x > 23.4 || q.y < 10 || q.y > 16))).toBe(true);
    expect(fill(render(frame, {}, { penWidth: 0.65 }).paths).length).toBeLessThan(fills.length);
    expect(fill(render(frame, { fillPitch: 55 }).paths).length).toBeGreaterThan(fills.length);
    expect(geometryPenKey(state)).not.toBe(
      geometryPenKey({ ...state, pens: state.pens.map((p) => ({ ...p, widthMm: 0.65 })) })
    );
    const [file] = generateGCode('Ink', solid, state.passes, state.pens, state.gcode, canvas, true);
    expect(file!.content).toContain('G1 X');
    expect(file!.content).not.toMatch(/NaN|Infinity/);
  });
  it('keeps nested holes and islands as independent closed boundaries even at the page edges', () => {
    const rings = render((x, y) => !frame(x, y), { traceStyle: 'edges' }).paths;
    expect(rings).toHaveLength(3);
    expect(rings.every((p) => p.closed && p.channel === 'ink-edge')).toBe(true);
    const svg = inkSvg(rings, canvas, state.pens[0]!, true);
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg.match(/M[0-9]/g)).toHaveLength(3);
    expect(svg.match(/Z/g)).toHaveLength(3);
    const pen = inkSvg(rings, canvas, state.pens[0]!, false);
    expect(pen.match(/<polygon /g)).toHaveLength(3);
    expect(pen).toContain('width="34mm" height="26mm"');
  });
  it('clips without joining cut ends, and rejects open boundaries for filled SVGs', () => {
    const paths = render(frame, { traceStyle: 'edges' }, { placement: { ...placement, x: -5 } }).paths;
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((p) => p.points.every((q) => q.x >= 2.9999 && q.x <= 31.0001 && q.y >= 3 && q.y <= 23))).toBe(true);
    expect(paths.some((p) => !p.closed)).toBe(true);
    expect(() => inkSvg(paths, canvas, state.pens[0]!, true)).toThrow(/margins/);
  });
  it('treats transparent pixels and blank paper as unplotted', () => {
    expect(render(() => true, {}, { rgba: new Uint8ClampedArray(width * height * 4) }).paths).toEqual([]);
    expect(render(() => false).paths).toEqual([]);
  });
  it('retains a round pupil that thins to a single centre point', () => {
    const paths = render((x, y) => (x - 50) ** 2 + (y - 30) ** 2 <= 4, { traceStyle: 'lines' }).paths;
    expect(paths).toHaveLength(1);
    expect(paths[0]!.points.every((q) => Math.abs(q.x - 13.1) < 0.2 && Math.abs(q.y - 9.1) < 0.2)).toBe(true);
  });
  it('is deterministic and handles diagonal and saddle crossings without non-finite points', () => {
    const checker = (x: number, y: number) => (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0;
    const paths = render(checker, { traceStyle: 'edges' }).paths;
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((p) => p.closed && p.points.every((q) => Number.isFinite(q.x + q.y)))).toBe(true);
    expect(paths).toEqual(render(checker, { traceStyle: 'edges' }).paths);
  });
});
