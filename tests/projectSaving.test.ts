import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultState } from '@plotter/core';

let database: typeof import('../apps/server/src/database');
beforeAll(async () => {
  vi.stubEnv('PLOTTER_DATABASE', ':memory:');
  database = await import('../apps/server/src/database');
});
afterAll(() => { database?.db.close(); vi.unstubAllEnvs(); });

describe('project persistence', () => {
  it('persists the new drawing and returns the same state without reading it back', () => {
    const state = createDefaultState('raster', { preset: 'A4', orientation: 'portrait', widthMm: 210, heightMm: 297, marginMm: 10 });
    const original = database.createProject({ id: 'save-test', name: 'Original', mode: 'raster', state });
    const next = { ...state, canvas: { ...state.canvas, widthMm: 300 }, geometry: { ...state.geometry, paths: [{ id: 'line', layerId: 'layer-1', passId: state.passes[0]!.id, points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }] } };
    const saved = database.updateProject(original.id, { name: 'Updated', state: next })!;
    expect(saved.state).toBe(next);
    expect(saved.name).toBe('Updated');
    expect(saved.widthMm).toBe(300);
    expect(database.getProject(original.id)).toEqual(saved);
    expect(database.updateProject(original.id, { state: next })!.name).toBe('Updated');
  });

  it('lists summaries without returning drawings', () => {
    const summaries = database.listProjects();
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({ id: 'save-test', name: 'Updated', widthMm: 300 });
    expect(summaries[0]).not.toHaveProperty('state');
  });

  it('preserves the missing-project result', () => {
    expect(database.updateProject('missing', { state: database.getProject('save-test')!.state })).toBeUndefined();
  });
});
