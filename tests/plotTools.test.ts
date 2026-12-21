import { describe, expect, it } from 'vitest';
import { algorithmDefaults, generateAlgorithm, INSECT } from '@plotter/algorithms';
import { createDefaultState, type CanvasSettings } from '@plotter/core';
import { generateGCode } from '@plotter/gcode';
import { removeOverlaps, validMap } from '../apps/server/src/plotTools';

const canvas: CanvasSettings = { preset: 'A5', widthMm: 210, heightMm: 148, orientation: 'landscape', marginMm: 12 };

describe('Insectdraw', () => {
  it('reproduces specimens, fits custom margins and exports the available pen passes', () => {
    const state = createDefaultState('generative', canvas);
    const ids = state.passes.map(pass => pass.id);
    const settings = { ...algorithmDefaults(INSECT.id), body: 'butterfly', specimen: 'Iris alba' };
    const first = generateAlgorithm(INSECT.id, canvas, settings, ids);
    const second = generateAlgorithm(INSECT.id, canvas, settings, ids);
    expect(first.paths.length).toBeGreaterThan(100);
    expect(first.paths).toEqual(second.paths);
    expect(first.paths.every(path => path.preserveGaps && path.points.every(point =>
      point.x >= 11.999 && point.x <= 198.001 && point.y >= 11.999 && point.y <= 136.001))).toBe(true);
    expect(generateGCode('Iris', first, state.passes, state.pens, state.gcode, canvas, true)).toHaveLength(2);
    const mono = generateAlgorithm(INSECT.id, canvas, { ...settings, monochrome: true, specimen: 'Apis bella' }, ids);
    expect(mono.paths.every(path => path.passId === ids[0])).toBe(true);
    expect(mono.paths[0]?.points).not.toEqual(first.paths[0]?.points);
  });
});

describe('Drawland', () => {
  it('starts with editable vector layers and accepts only local presets and bounded inputs', () => {
    expect(createDefaultState('drawland', canvas).algorithmId).toBe('vector.layers');
    const frame = { style: 'pen-atlas', latitude: 54.6, longitude: -5.9, scale: 5000, widthMm: 186, heightMm: 124, bearing: 30 } as const;
    expect(validMap(frame)).toBe(true);
    expect(validMap({ ...frame, style: '../profile.js' as typeof frame.style })).toBe(false);
    expect(validMap({ ...frame, bearing: Infinity })).toBe(false);
    expect(validMap({ ...frame, spacingMm: 0 })).toBe(false);
    expect(validMap({ ...frame, scale: 1e6 })).toBe(false);
  });
});

describe('deoverlap', () => {
  it('drops reversed duplicates and keeps perpendicular crossings', async () => {
    const kept = await removeOverlaps([[0, 0, 8, 0], [8, 0, 0, 0], [4, -2, 4, 2]], 0.1);
    expect(kept).toHaveLength(2);
    expect(kept).toContainEqual({ index: 2, coords: [4, -2, 4, 2] });
  });

  it('keeps separate fragments either side of a parallel overlap', async () => {
    const kept = await removeOverlaps([[2, -10, 2, 0, 8, 0, 8, -10], [0, 0, 10, 0]], 0.1);
    const pieces = kept.filter(item => item.index === 1);
    expect(pieces).toHaveLength(2);
    expect(pieces[0]!.coords[2]).toBeLessThan(2);
    expect(pieces[1]!.coords[0]).toBeGreaterThan(8);
  });
});
