import { describe, expect, it } from 'vitest';
import { createDefaultState, type PlotGeometry } from '@plotter/core';
import { generateGCode, mergedPenPaths } from '@plotter/gcode';
import { facePens } from '../apps/web/src/components/facePens';
import { applyFeeds, cloneTool, mergePens, restoreMissingPens, separatePen } from '../apps/web/src/penManagement';

const canvas = { preset: 'A4', orientation: 'landscape', widthMm: 297, heightMm: 210, marginMm: 10 } as const;
const state = createDefaultState('raster', canvas);
const ids = new Set(state.pens.map((p) => p.id));
const geometry: PlotGeometry = {
  generator: 'test',
  generatedAt: '',
  paths: state.passes.map((pass, i) => ({
    passId: pass.id,
    layerId: 'layer-1',
    id: 'line-' + i,
    points: [
      { x: 21 + 50 * i, y: 24 },
      { x: 35 + 50 * i, y: 27 },
    ],
  })),
};

describe('project pens and passes', () => {
  it('clones a calibrated tool into an independent pass without linking the original artwork', () => {
    const brush = { ...state.pens[0]!, mediaType: 'paint' as const, paintWellX: 2, paintWellY: 9, paintUsePressure: true };
    const copy = cloneTool(brush, state.passes[0]!);
    expect(copy.pen).toEqual({ ...brush, id: copy.pass.penId, name: brush.name + ' copy' });
    expect(ids.has(copy.pen.id)).toBe(false);
    expect(copy.pass.enabled).toBe(true);
    expect(geometry.paths.some((p) => p.passId === copy.pass.id)).toBe(false);
  });

  it('updates only chosen speeds on selected pens, including independent Z speeds', () => {
    const pens = applyFeeds(state.pens, new Set(['pen-blue']), { xyFeed: 1200, zUpFeed: 230 });
    expect(pens[0]).toBe(state.pens[0]);
    expect(pens[1]).toEqual({ ...state.pens[1], xyFeed: 1200, zUpFeed: 230 });
    expect(applyFeeds(pens, ids, { zDownFeed: 190 }).every((p) => p.zDownFeed === 190)).toBe(true);
    for (const zDownFeed of [NaN, Infinity, -30, 0]) expect(applyFeeds(pens, ids, { xyFeed: 1, zDownFeed })).toBe(pens);
  });

  it('exports one file with both drawings and the retained feed, preserving placement and undo across save', () => {
    const rasterTransform = { scalePercent: 85, rotationDegrees: 20, offsetXmm: 5, offsetYmm: 0 };
    const original = state.passes.map((p) => ({ ...p, rasterTransform }));
    const passes = mergePens({ ...state, passes: original }, ids, 'pen-blue');
    const pens = applyFeeds(state.pens, new Set(['pen-blue']), { xyFeed: 1730 });
    expect(passes.map((p) => p.penId)).toEqual(['pen-blue', 'pen-blue']);
    const split = generateGCode('Test', geometry, passes, pens, state.gcode, canvas, true);
    expect(split).toHaveLength(1);
    expect(split[0]!.content).toMatch(/X(21|35) /);
    expect(split[0]!.content).toMatch(/X(71|85) /);
    expect(split[0]!.content.match(/F1730/g)).toHaveLength(2);
    expect(geometry.paths[0]!.passId).toBe('pass-1');
    expect(JSON.parse(JSON.stringify(passes)).map(separatePen)).toEqual(original);
    expect(generateGCode('Test', geometry, passes.map(separatePen), pens, state.gcode, canvas, true)).toHaveLength(2);
  });

  it('honours pass visibility even if the retained pen’s own pass is off', () => {
    const merged = mergePens(state, ids, 'pen-black');
    for (const disabled of [0, 1]) {
      const passes = merged.map((p, i) => ({ ...p, enabled: i !== disabled }));
      const split = generateGCode('Test', geometry, passes, state.pens, state.gcode, canvas, true);
      expect(split).toHaveLength(1);
      expect(/X(21|35) /.test(split[0]!.content)).toBe(disabled !== 0);
      expect(/X(71|85) /.test(split[0]!.content)).toBe(disabled !== 1);
    }
    const legacy = state.passes.map((p) => ({ ...p, penId: 'pen-blue' }));
    expect(mergedPenPaths(geometry.paths, legacy)).toBe(geometry.paths);
    expect(generateGCode('Test', geometry, legacy, state.pens, state.gcode, canvas, true)).toHaveLength(2);
  });

  it('flattens consecutive merges and restores original pens if a generated palette disappears', () => {
    const tool = cloneTool(state.pens[0]!, state.passes[0]!);
    const pens = [...state.pens, tool.pen];
    const first = [...mergePens(state, ids, 'pen-black'), tool.pass];
    const passes = mergePens({ passes: first, pens }, new Set(['pen-black', tool.pen.id]), tool.pen.id);
    expect(new Set(passes.map((p) => p.penId))).toEqual(new Set([tool.pen.id]));
    expect(restoreMissingPens({ ...state, passes: passes.slice(0, 2) }).passes).toEqual(state.passes);
    expect(passes.map(separatePen)).toEqual([...state.passes, tool.pass]);
  });

  it('retains merged face palettes on redraw and detaches removed inks', () => {
    const tools = facePens(state, { colourHats: true });
    const passes = mergePens(tools, new Set(['pen-black', 'face-red']), 'face-red');
    const redraw = facePens({ ...tools, passes }, { colourEyes: true });
    expect(redraw.passes).toEqual(passes);
    const reset = restoreMissingPens({ ...state, ...facePens(redraw, {}) });
    expect(reset.passes).toEqual(state.passes);
    expect(reset.pens).toEqual(state.pens);
  });

  it('refuses to combine incompatible tool types or missing profiles', () => {
    const pens = [state.pens[0]!, { ...state.pens[1]!, mediaType: 'blade' as const }];
    expect(mergePens({ ...state, pens }, ids, 'pen-black')).toBe(state.passes);
    expect(mergePens(state, ids, 'missing')).toBe(state.passes);
  });
});
