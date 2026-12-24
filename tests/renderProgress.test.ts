import { expect, it, vi } from 'vitest';
import { createDefaultState, type PlotPath } from '@plotter/core';
import { algorithmDefaults, generateAlgorithm, generateVectorLayers } from '@plotter/algorithms';

it('reports stages while rendering generative, vector and raster previews in the worker', async () => {
  const state = createDefaultState('generative', { preset: 'A5', widthMm: 210, heightMm: 148, marginMm: 12, orientation: 'landscape' });
  const passIds = state.passes.map(pass => pass.id);
  const scope = { postMessage: vi.fn(), onmessage: async (_event: unknown) => {} };
  vi.stubGlobal('self', scope);
  try {
    await import('../apps/web/src/workers/render.worker');
    async function run(mode: string, algorithmId: string, extra = {}) {
      scope.postMessage.mockClear();
      const settings = algorithmDefaults(algorithmId);
      await scope.onmessage({ data: { ...state, jobId: 1, mode, algorithmId, passIds, settings, ...extra } });
      const messages = scope.postMessage.mock.calls.map(([event]) => event);
      expect(messages.at(-1)).toMatchObject({ type: 'complete', jobId: 1 });
      return { stages: messages.slice(0, -1), paths: messages.at(-1).result.paths };
    }
    const id = 'generative.guilloche';
    const drawing = await run('generative', id);
    expect(drawing.stages.some(event => event.value > 0 && event.value < 1)).toBe(true);
    expect(drawing.paths).toEqual(generateAlgorithm(id, state.canvas, algorithmDefaults(id), passIds).paths);
    const layers = [{ ...state.layers[0]!, name: 'Buildings', algorithmId: 'vector.outline', sourcePaths: [{ id: 'wall', points: [{ x: 10, y: 10 }, { x: 30, y: 40 }], closed: false }] }];
    const vector = await run('svg', 'vector.layers', { layers });
    expect(vector.stages[0].message).toContain('Buildings');
    expect(vector.paths).toEqual(generateVectorLayers(layers).paths);
    const raster = await run('raster', 'raster.linear-blocks', { imageData: { width: 8, height: 8, data: new Uint8ClampedArray(256) } });
    expect(raster.paths.length).toBeGreaterThan(0);
    expect(raster.stages.some(event => event.message.includes('linear'))).toBe(true);

    const turtleSettings = {
      script: 'const turtle = new Turtle(); turtle.penup(); turtle.goto(-10, 0); turtle.pendown(); turtle.goto(0, 0); turtle.goto(100, 0);',
    };
    const turtlePlacement = { ...state.turtlePlacement, fit: 'stretch' };
    const original = await run('generative', 'generative.turtle', { settings: turtleSettings, turtlePlacement });
    const offset = await run('generative', 'generative.turtle', {
      settings: turtleSettings,
      turtlePlacement: { ...turtlePlacement, secondPass: true, secondPassOffsetXmm: 1, secondPassOffsetYmm: -0.5 },
    });
    expect(original.paths).toHaveLength(1);
    expect(offset.paths.filter((path: PlotPath) => path.passId === passIds[0])).toEqual(original.paths);
    const copies = offset.paths.filter((path: PlotPath) => path.passId === passIds[1]);
    expect(copies).toHaveLength(1);
    expect(copies[0].points).toEqual([{ x: 96.7, y: 73.5 }, { x: 106, y: 73.5 }, { x: 198, y: 73.5 }]);

    const layered = await run('generative', 'generative.turtle', {
      passIds: ['main', 'small', 'other'],
      settings: { script: 'turtle.penup(); turtle.goto(-150, 0); turtle.pendown(); turtle.goto(150, 0);' },
      turtlePlacement: { ...turtlePlacement, drawings: {
        small: { source: 'copy', scalePercent: 50, offsetXmm: 2, offsetYmm: -1 },
        other: { source: 'script', script: 'const t = new Turtle(); t.goto(0, 25); t.goto(0, 50);',
          ignoreFirstDraw: true, scalePercent: 200, offsetXmm: -10, offsetYmm: 0 },
      } },
    });
    expect(layered.paths.map((path: PlotPath) => path.passId)).toEqual(['main', 'small', 'other']);
    // The copy brings the original off-page endpoints back into view.
    expect(layered.paths[1].points).toEqual([{ x: 37.25, y: 73 }, { x: 176.75, y: 73 }]);
    expect(layered.paths[2].points).toEqual([{ x: 95, y: 105 }, { x: 95, y: 136 }]);
    const angles = await run('generative', 'generative.turtle', {
      passIds: ['main', 'rotated', 'custom'],
      settings: { script: 'turtle.goto(100, 0);' },
      turtlePlacement: { ...turtlePlacement, mainRotationDegrees: 90, drawings: {
        rotated: { source: 'copy', scalePercent: 50, rotationDegrees: -90, offsetXmm: 2, offsetYmm: 4 },
        custom: { source: 'script', script: 'turtle.goto(0, 50);', rotationDegrees: 90,
          scalePercent: 100, offsetXmm: -10, offsetYmm: 0 },
      } },
    });
    expect(angles.paths[0].points).toEqual([{ x: 105, y: 74 }, { x: 105, y: 136 }]);
    expect(angles.paths[1].points).toEqual([{ x: 107, y: 78 }, { x: 107, y: 31.5 }]);
    expect(angles.paths[2].points).toEqual([{ x: 95, y: 74 }, { x: 64, y: 74 }]);
  } finally { vi.unstubAllGlobals(); }
});
