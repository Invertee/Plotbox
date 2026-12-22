import { describe, expect, it } from 'vitest';
import { DEFAULT_HAND_DRAWN, createDefaultState, type CanvasSettings, type PlotGeometry } from '@plotter/core';
import { handDrawnGeometry } from '@plotter/geometry';
import { generateGCode } from '@plotter/gcode';

const canvas: CanvasSettings = { preset: 'custom', orientation: 'portrait', widthMm: 100, heightMm: 100, marginMm: 5 };
const state = createDefaultState('generative', canvas);
const pass = state.passes[0]!;
const pen = state.pens.find(p => p.id === pass.penId)!;
const path = { id: 'line', layerId: 'art', passId: pass.id, points: [{ x: 10, y: 20 }, { x: 90, y: 20 }] };
const source = { paths: [path], generatedAt: '', generator: 'test' };
const style = { ...DEFAULT_HAND_DRAWN, enabled: true };
const vary = (settings = style, geometry: PlotGeometry = source) => handDrawnGeometry(geometry, canvas, settings, new Set([pass.id]));

describe('Hand-drawn strokes', () => {
  it('leaves original data intact and repeats each seed', () => {
    expect(vary(DEFAULT_HAND_DRAWN)).toBe(source);
    expect(vary({ ...style, bowMm: 0, driftMm: 0 })).toBe(source);
    expect(vary()).toEqual(vary());
    expect(vary({ ...style, seed: 2 })).not.toEqual(vary());
    expect(path.points).toEqual([{ x: 10, y: 20 }, { x: 90, y: 20 }]);
  });

  it.each(['bowMm', 'driftMm', 'tremorMm'])('can apply %s alone while pinning endpoints', key => {
    const points = vary({ ...style, bowMm: 0, driftMm: 0, [key]: 0.1 }).paths[0]!.points;
    expect(points[0]).toEqual(path.points[0]);
    expect(points.at(-1)).toEqual(path.points[1]);
    expect(points.some(p => p.y !== 20)).toBe(true);
    expect(points.every(p => Math.abs(p.y - 20) <= 0.10001)).toBe(true);
  });

  it('bows subdivided edges, including the closing edge, and protects corners and margins', () => {
    const corners = [{ x: 5, y: 5 }, { x: 95, y: 5 }, { x: 95, y: 95 }, { x: 5, y: 95 }];
    const square = { ...path, closed: true, points: corners };
    const other = { ...path, passId: 'paint' };
    const result = vary({ ...style, tremorMm: 0.2 }, { ...source, paths: [square, other] });
    expect(result.paths[1]).toBe(other);
    const outline = result.paths[0]!;
    expect(outline.closed).toBe(true);
    expect(outline.points).toEqual(expect.arrayContaining(corners));
    expect(outline.points.at(-1)!.y).toBeLessThan(95);
    expect(outline.points.every(({ x, y }) => x >= 5 && y >= 5 && x <= 95 && y <= 95)).toBe(true);
    const dense = { ...path, points: Array.from({ length: 81 }, (_, i) => ({ x: 10 + i, y: 20 })) };
    expect(vary({ ...style, driftMm: 0 }, { ...source, paths: [dense] }).paths[0]!.points[40]!.y).not.toBe(20);
  });

  it('lightens only during drawing and restores calibrated Z on closure', () => {
    const geometry = { ...source, paths: [{ ...path, closed: true }] };
    const output = (liftMm: number) => generateGCode('test', geometry, [pass], [{ ...pen, zDown: -1, zUp: 0 }], {
      ...state.gcode, handDrawn: { ...style, liftMm },
    }, canvas, true)[0]!.content;
    expect(output(0)).not.toMatch(/^G1 X.* Z/m);
    const z = Array.from(output(0.2).matchAll(/^G1 X.* Z(-?[\d.]+)/gm), m => Number(m[1]));
    expect(z.some(value => value > -1)).toBe(true);
    expect(z.every(value => value >= -1 && value <= -0.8)).toBe(true);
    expect(z.at(-1)).toBe(-1);
    expect(output(0.2).match(/^G0 .*$/gm)).toEqual(output(0).match(/^G0 .*$/gm));
  });
});
