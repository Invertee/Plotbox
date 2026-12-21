import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultState, type Project } from '@plotter/core';
import { useEditorStore } from '../apps/web/src/store';
import { geometryPenKey, previewStyleKey } from '../apps/web/src/renderKeys';
import { api } from '../apps/web/src/api';

function project(): Project {
  const state = createDefaultState('raster', { preset: 'A4', orientation: 'portrait', widthMm: 210, heightMm: 297, marginMm: 10 });
  state.geometry.paths = [{ id: 'dense', layerId: 'layer-1', passId: state.passes[0]!.id, points: [{ x: 10, y: 10 }, { x: 20, y: 20 }] }];
  return { id: 'test', name: 'Plot', mode: 'raster', widthMm: 210, heightMm: 297, createdAt: 'before', updatedAt: 'before', state };
}

afterEach(() => { useEditorStore.getState().setProject(undefined); vi.unstubAllGlobals(); });

describe('editor autosave', () => {
  it('retains geometry and settings references on acknowledgement', () => {
    const snapshot = project();
    useEditorStore.getState().setProject(snapshot);
    useEditorStore.getState().updateName('Renamed');
    const saving = useEditorStore.getState().project!;
    useEditorStore.getState().markSaved({ ...snapshot, updatedAt: 'after' }, saving);
    const saved = useEditorStore.getState();
    expect(saved.dirty).toBe(false);
    expect(saved.project!.updatedAt).toBe('after');
    expect(saved.project!.name).toBe('Renamed');
    expect(saved.project!.state).toBe(snapshot.state);
    expect(saved.project!.state.geometry.paths).toBe(snapshot.state.geometry.paths);
    expect(saved.project!.state.pens).toBe(snapshot.state.pens);
  });

  it('does not acknowledge an older snapshot or another project', () => {
    const snapshot = project();
    useEditorStore.getState().setProject(snapshot);
    useEditorStore.getState().updateName('New edit');
    useEditorStore.getState().markSaved(snapshot, snapshot);
    expect(useEditorStore.getState().dirty).toBe(true);
    expect(useEditorStore.getState().project!.name).toBe('New edit');
    useEditorStore.getState().markSaved({ ...snapshot, id: 'different' });
    expect(useEditorStore.getState().dirty).toBe(true);
  });

  it('requests a small save acknowledgement while still saving full geometry', async () => {
    const snapshot = project();
    const { state, ...summary } = snapshot;
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => summary });
    vi.stubGlobal('fetch', fetch);
    expect(await api.saveProject(snapshot.id, snapshot.name, state)).toEqual(summary);
    const [url, options] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/projects/test?summary=true');
    expect(JSON.parse(options.body).state.geometry).toEqual(state.geometry);
  });
});

describe('render invalidation', () => {
  it.each(['raster.colour-separation', 'raster.continuous-scribble', 'raster.paint-scribble', 'raster.straight-lines', 'raster.tonal-area-fill', 'raster.linear-blocks'])('ignores calibration and names for %s', algorithmId => {
    const state = project().state;
    state.algorithmId = algorithmId;
    const geometry = geometryPenKey(state); const preview = previewStyleKey(state);
    const calibrated = { ...state, passes: state.passes.map(pass => ({ ...pass, name: 'Renamed' })), pens: state.pens.map(pen => ({ ...pen, name: 'Brush', zUp: 20, zDown: -4, xyFeed: 900, zUpFeed: 200, paintWellX: 10, mediaType: 'paint' as const })) };
    expect(geometryPenKey(calibrated)).toBe(geometry);
    expect(previewStyleKey(calibrated)).toBe(preview);
    const recoloured = { ...calibrated, pens: calibrated.pens.map(pen => ({ ...pen, color: '#cc6633' })) };
    expect(geometryPenKey(recoloured)).toBe(geometry);
    expect(previewStyleKey(recoloured)).not.toBe(preview);
  });

  it.each(['raster.colour-separation', 'raster.continuous-scribble', 'raster.paint-scribble', 'raster.straight-lines', 'raster.tonal-area-fill'])('invalidates width-dependent geometry for %s', algorithmId => {
    const state = project().state;
    state.algorithmId = algorithmId;
    const wider = { ...state, pens: state.pens.map(pen => ({ ...pen, widthMm: pen.widthMm + 0.5 })) };
    expect(geometryPenKey(wider)).not.toBe(geometryPenKey(state));
    expect(previewStyleKey(wider)).not.toBe(previewStyleKey(state));
  });

  it('resolves a reassigned tool by width and treats visibility as preview only', () => {
    const state = project().state;
    state.algorithmId = 'raster.colour-separation';
    state.pens.push({ ...state.pens[0]!, id: 'wide', widthMm: 2 });
    const reassigned = { ...state, passes: state.passes.map(pass => ({ ...pass, penId: 'wide' })) };
    expect(geometryPenKey(reassigned)).not.toBe(geometryPenKey(state));
    const hidden = { ...state, passes: state.passes.map(pass => ({ ...pass, enabled: false })) };
    expect(geometryPenKey(hidden)).toBe(geometryPenKey(state));
    expect(previewStyleKey(hidden)).not.toBe(previewStyleKey(state));
  });
});
