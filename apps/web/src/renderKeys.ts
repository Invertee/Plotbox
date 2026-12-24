import type { ProjectState } from '@plotter/core';
import { FACE_GENERATOR, GLYPHSCAPE, isColourVariant, linearMosaicAutomaticPassId, linearMosaicOverrides } from '@plotter/algorithms';

/** Include only pen widths and placements that can change the drawn paths. */
export function geometryPenKey(state: ProjectState): string {
  const { algorithmId, passes, pens } = state;
  if (isColourVariant(algorithmId)) {
    const fallback = pens[0]?.widthMm ?? 0.3;
    const overrides = passes.flatMap(pass => {
      if (!pass.id.startsWith('colour-pass-')) return [];
      const width = pens.find(pen => pen.id === pass.penId)?.widthMm ?? fallback;
      return pass.rasterTransform || width !== fallback ? [[pass.id, pass.rasterTransform, width]] : [];
    });
    return JSON.stringify([fallback, overrides]);
  }
  if ((algorithmId.startsWith('isometric.') && state.isometric?.fillMode === 'solid') ||
      [FACE_GENERATOR.id, GLYPHSCAPE.id, 'raster.colour-separation', 'raster.continuous-scribble', 'raster.paint-scribble', 'raster.straight-lines'].includes(algorithmId)) {
    return JSON.stringify(passes.map(pass => [pass.id, pens.find(pen => pen.id === pass.penId)?.widthMm ?? 0.3]));
  }
  if (algorithmId === 'raster.ink-trace' || algorithmId === 'raster.tonal-area-fill' || (algorithmId === 'raster.stipple' && state.algorithmSettings.distribution !== 'scatter')) {
    return JSON.stringify(pens.find(pen => pen.id === passes[0]?.penId)?.widthMm ?? 0.3);
  }
  return '';
}

/** Stable across pass/pen renaming, feed, Z, paint-well and other machine edits. */
export function previewStyleKey(state: ProjectState): string {
  return JSON.stringify(state.passes.map(pass => {
    const pen = state.pens.find(item => item.id === pass.penId);
    return [pass.id, pass.enabled, pen?.color, pen?.widthMm];
  }));
}

/** Section pen assignments do not change sampled points or tile boundaries. */
export function mosaicGeometryKey(state: ProjectState): string {
  if (state.algorithmId !== 'raster.linear-blocks' || !['mosaic', 'shapes'].includes(String(state.algorithmSettings.sectionAxis))) return '';
  const { mosaicPenMode, mosaicPenSeed, mosaicOverrides, ...layout } = state.algorithmSettings;
  const overrides = Object.entries(linearMosaicOverrides(state.algorithmSettings)).map(([id, override]) => {
    const { passId, ...shape } = override;
    return [id, Object.fromEntries(Object.entries(shape).sort(([a], [b]) => a.localeCompare(b)))] as const;
  }).filter(([, shape]) => Object.keys(shape).length).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([state.mapTitle, state.sourceImage, state.canvas.widthMm, state.canvas.heightMm, state.canvas.marginMm, state.preprocess, state.rasterPlacement, layout, overrides]);
}

export function reassignMosaicPasses(state: ProjectState): ProjectState['geometry'] {
  const passes = state.passes.filter(pass => !pass.id.startsWith('scribble-colour-pass-'));
  const ids = passes.map(pass => pass.id);
  const automatic = passes.filter(pass => pass.enabled).map(pass => pass.id);
  const overrides = linearMosaicOverrides(state.algorithmSettings);
  const assignments = new Map<number, string>();
  for (const tile of state.geometry.linearMosaic!.tiles) {
    const requested = overrides[tile.id]?.passId;
    assignments.set(tile.id, typeof requested === 'string' && ids.includes(requested) ? requested : linearMosaicAutomaticPassId(state.algorithmSettings, tile.id, ids, automatic));
  }
  return {
    ...state.geometry,
    generatedAt: new Date().toISOString(),
    linearMosaic: { ...state.geometry.linearMosaic!, settingsKey: JSON.stringify(state.algorithmSettings) },
    paths: state.geometry.paths.map(path => {
      const match = /^mosaic-(\d+)$/.exec(path.channel ?? '');
      const passId = match ? assignments.get(Number(match[1])) : undefined;
      return passId && passId !== path.passId ? { ...path, passId } : path;
    }),
  };
}
