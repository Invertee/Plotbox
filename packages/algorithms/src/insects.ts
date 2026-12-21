import type { CanvasSettings, PlotGeometry, ProjectState } from '@plotter/core';
import type { AlgorithmDefinition } from './index';
import { ARCHETYPES, generate } from './vendor/insectdraw.js';

const defaultName = 'Helio somnensis';
const names: Record<string, string> = { stick: 'Stick insect', shieldbug: 'Shield bug' };

export const INSECT: AlgorithmDefinition = {
  id: 'generative.insectdraw', name: 'Insectdraw', group: 'generative', worker: true,
  controls: [
    { key: 'specimen', type: 'textarea', rows: 1, maxLength: 64, label: 'Specimen name (seed)', default: defaultName },
    { key: 'body', type: 'select', label: 'Body plan', default: 'auto', options: [
      { value: 'auto', label: 'From specimen name' },
      ...Object.keys(ARCHETYPES).map(value => ({ value, label: names[value] ?? value[0]!.toUpperCase() + value.slice(1) })),
    ] },
    { key: 'weirdness', type: 'range', min: 0, max: 1, step: 0.05, label: 'Weirdness', default: 0.15 },
    { key: 'spacing', type: 'range', min: 0.25, max: 3, step: 0.05, unit: ' mm', label: 'Hatch spacing', default: 0.55 },
    { key: 'label', type: 'boolean', label: 'Plot specimen name', default: true },
    { key: 'monochrome', type: 'boolean', label: 'Use first pen only', default: false },
  ],
};

export function generateInsect(canvas: CanvasSettings, settings: ProjectState['algorithmSettings'], passIds: string[]): PlotGeometry {
  const { widthMm, heightMm, marginMm } = canvas;
  const label = settings.label !== false;
  const width = widthMm - 2 * marginMm;
  const height = heightMm - 2 * marginMm;
  if (width < 1 || height < (label ? 15 : 1)) throw new Error('Increase the drawable area or turn off the specimen name.');
  const body = String(settings.body);
  const { strokes } = generate({
    seed: String(settings.specimen ?? '').trim() || defaultName,
    arch: Object.hasOwn(ARCHETYPES, body) ? body : undefined,
    weird: Number(settings.weirdness ?? 0.15),
    spacing: Math.max(0.25, Number(settings.spacing ?? 0.55)),
    pens: Math.max(1, Math.min(3, Number(settings.colourCount ?? 3), passIds.length - 1)),
    // Insectdraw's portrait flag suppresses auto-rotation, even on landscape paper.
    dimensions: [widthMm, heightMm], orient: 'portrait', margin: marginMm, label, sort: false,
  });
  // Detail added on the second drawing pass can extend beyond the measured silhouette.
  let scale = 1;
  for (const stroke of strokes) for (const [x, y] of stroke.pts) {
    scale = Math.min(scale, width / Math.abs(2 * x - widthMm), height / Math.abs(2 * y - heightMm));
  }
  const primary = passIds[0] ?? 'pass-1';
  return {
    generator: INSECT.id, generatedAt: new Date().toISOString(),
    paths: strokes.map(({ pen, pts }, index) => ({
      id: `insect-${index}`, layerId: 'layer-1', preserveGaps: true,
      passId: settings.monochrome ? primary : passIds[pen] ?? primary,
      points: pts.map(([x, y]) => ({
        x: widthMm / 2 + (x - widthMm / 2) * scale,
        y: heightMm / 2 + (y - heightMm / 2) * scale,
      })),
    })),
  };
}
