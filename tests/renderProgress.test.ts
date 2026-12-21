import { expect, it, vi } from 'vitest';
import { createDefaultState } from '@plotter/core';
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
  } finally { vi.unstubAllGlobals(); }
});
