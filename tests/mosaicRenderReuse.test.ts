import { describe, expect, it } from 'vitest';
import { createDefaultState, type ProjectState } from '@plotter/core';
import { algorithmDefaults, generateLinearBlocks } from '@plotter/algorithms';
import { mosaicGeometryKey, reassignMosaicPasses } from '../apps/web/src/renderKeys';

const bounds = { minX: 0, minY: 0, maxX: 30, maxY: 30 };
const sample = (x: number, y: number) => x * 3 + y * 2;
function generate(state: ProjectState) {
  return generateLinearBlocks(bounds, state.algorithmSettings, sample, state.passes.map(pass => pass.id), undefined, state.passes.filter(pass => pass.enabled).map(pass => pass.id));
}
function initial(axis: string) {
  const state = createDefaultState('raster', { preset: 'custom', orientation: 'portrait', widthMm: 30, heightMm: 30, marginMm: 0 });
  state.algorithmId = 'raster.linear-blocks';
  state.algorithmSettings = { ...algorithmDefaults(state.algorithmId), sectionAxis: axis, tileCount: 6, shapeSize: 15, sectionShape: 'square', mosaicOverrides: '{}' };
  state.sourceImage = 'image-a';
  state.pens.push({ ...state.pens[0]!, id: 'pen-b', color: '#336699' });
  state.passes.push({ id: 'pass-b', penId: 'pen-b', name: 'Blue', enabled: true });
  state.geometry = generate(state);
  return state;
}

describe('mosaic pen reassignment without resampling', () => {
  it.each(['mosaic', 'shapes'])('matches a full %s render and keeps the existing point arrays', axis => {
    const state = initial(axis);
    const next = { ...state, algorithmSettings: { ...state.algorithmSettings, mosaicPenMode: 'random', mosaicPenSeed: 2341, mosaicOverrides: JSON.stringify({ 0: { passId: 'pass-b' } }) } };
    expect(mosaicGeometryKey(next)).toBe(mosaicGeometryKey(state));
    const reused = reassignMosaicPasses(next);
    const fresh = generate(next);
    expect(reused.paths).toEqual(fresh.paths);
    expect(reused.paths.length).toBeGreaterThan(0);
    reused.paths.forEach((path, index) => expect(path.points).toBe(state.geometry.paths[index]!.points));
    expect(reused.linearMosaic!.tiles).toBe(state.geometry.linearMosaic!.tiles);
    expect(reused.linearMosaic!.settingsKey).toBe(JSON.stringify(next.algorithmSettings));
  });

  it('matches regeneration after disabling, deleting, adding and reordering passes', () => {
    const state = initial('shapes');
    state.algorithmSettings = { ...state.algorithmSettings, mosaicPenMode: 'alternating', mosaicOverrides: JSON.stringify({ 0: { passId: 'pass-b' }, 1: { passId: 'deleted' } }) };
    for (const passes of [
      state.passes.map(pass => ({ ...pass, enabled: false })),
      state.passes.filter(pass => pass.id !== 'pass-b'),
      [...state.passes].reverse(),
      [...state.passes, { id: 'pass-c', penId: 'pen-b', name: 'Third', enabled: true }],
    ]) {
      const next = { ...state, passes };
      expect(mosaicGeometryKey(next)).toBe(mosaicGeometryKey(state));
      expect(reassignMosaicPasses(next).paths).toEqual(generate(next).paths);
    }
  });

  it('requires regeneration for image, placement, tone, paper and section geometry changes', () => {
    const state = initial('mosaic');
    const key = mosaicGeometryKey(state);
    for (const next of [
      { ...state, sourceImage: 'image-b' },
      { ...state, preprocess: { ...state.preprocess, brightness: 10 } },
      { ...state, rasterPlacement: { ...state.rasterPlacement, offsetXmm: 2 } },
      { ...state, canvas: { ...state.canvas, widthMm: 40 } },
      { ...state, algorithmSettings: { ...state.algorithmSettings, frequency: 8 } },
      { ...state, algorithmSettings: { ...state.algorithmSettings, mosaicOverrides: JSON.stringify({ 0: { angle: 25 } }) } },
    ]) expect(mosaicGeometryKey(next)).not.toBe(key);
    expect(mosaicGeometryKey({ ...state, algorithmId: 'raster.spiroglyph' })).toBe('');
  });
});
