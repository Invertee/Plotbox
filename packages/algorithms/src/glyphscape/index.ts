import type { CanvasSettings, PlotGeometry, PlotPath } from '@plotter/core';
import type { AlgorithmDefinition } from '../index';
import { clamp, illustration, plotter, stream, type Stroke } from './drawing';
import { catalogue, Grid, populate, routes, themeNames, type Settings } from './layout';
import { drawConnector, scatterMark } from './connectors';

export { themes, themeNames, readPins, type Pin } from './layout';

export function glyphPreview(name: string) {
  const paths: PlotPath[] = [];
  const glyph = catalogue.get(name);
  if (!glyph) return paths;
  glyph.draw(
    illustration(plotter(paths, ['0', '1', '2', '3', '4'], 'preview'), stream(42, 1), 5, glyph.w * 4, glyph.h * 4, 0.5)
  );
  return paths;
}

export const GLYPHSCAPE: AlgorithmDefinition = {
  id: 'generative.glyphscape',
  name: 'Glyphscape',
  group: 'generative',
  worker: true,
  controls: [
    { key: 'seed', label: 'Scene seed', type: 'number', min: 1, max: 999999, default: 49 },
    { key: 'colourCount', label: 'Colours', type: 'range', min: 1, max: 8, default: 5 },
    { key: 'spacing', label: 'Grid spacing', type: 'range', min: 3, max: 10, step: 0.1, unit: ' mm', default: 4 },
    {
      key: 'layout',
      label: 'Placement',
      type: 'select',
      default: 'clusters',
      options: [
        { value: 'clusters', label: 'Neighbourhoods' },
        { value: 'river', label: 'Winding band' },
        { value: 'scatter', label: 'Scatter' },
      ],
    },
    { key: 'coverage', label: 'Glyph coverage', type: 'range', min: 0, max: 75, unit: '%', default: 31 },
    { key: 'spread', label: 'Cluster spread', type: 'range', min: 0, max: 100, unit: '%', default: 10 },
    { key: 'variation', label: 'Size variation', type: 'range', min: 0, max: 100, unit: '%', default: 63 },
    ...themeNames.map((key) => ({
      key,
      label: key[0]!.toUpperCase() + key.slice(1),
      type: 'boolean' as const,
      default: ['city', 'industry', 'abstract'].includes(key),
    })),
    {
      key: 'style',
      label: 'Connector style',
      type: 'select',
      default: 'mixed',
      options: [
        { value: 'mixed', label: 'Mixed' },
        { value: 'ribbon', label: 'Ribbon cables' },
        { value: 'pipes', label: 'Pipes' },
        { value: 'wire', label: 'Fine wires' },
        { value: 'springs', label: 'Coils & waves' },
      ],
    },
    { key: 'fill', label: 'Connector density', type: 'range', min: 0, max: 100, unit: '%', default: 100 },
    { key: 'length', label: 'Run length', type: 'range', min: 3, max: 90, default: 36 },
    { key: 'turns', label: 'Bend frequency', type: 'range', min: 0, max: 100, unit: '%', default: 28 },
    { key: 'tracks', label: 'Ribbon strands', type: 'range', min: 2, max: 5, default: 4 },
    { key: 'decoration', label: 'Details & coils', type: 'range', min: 0, max: 100, unit: '%', default: 78 },
    { key: 'specks', label: 'Gap fillers', type: 'range', min: 0, max: 100, unit: '%', default: 87 },
    { key: 'routeSeed', label: 'Connector seed', type: 'number', min: 0, max: 999999, default: 0 },
    { key: 'roads', label: 'Roads with traffic', type: 'boolean', default: true },
  ],
};

export function generateGlyphscape(
  canvas: CanvasSettings,
  input: Settings,
  passIds: string[],
  progress?: (value: number, stage: string) => void,
  penWidths: number[] = []
): PlotGeometry {
  const paths: PlotPath[] = [];
  const result = { generator: GLYPHSCAPE.id, generatedAt: new Date().toISOString(), paths };
  const settings: Settings = {};
  for (const control of GLYPHSCAPE.controls) {
    const value = input[control.key] ?? control.default;
    settings[control.key] =
      typeof control.default === 'number'
        ? clamp(Number.isFinite(Number(value)) ? Number(value) : control.default, control.min!, control.max!)
        : value;
  }
  settings.pins = input.pins ?? '[]';
  const number = (key: string) => Number(settings[key]);
  const seed = number('seed');
  const passes = passIds.slice(0, Math.round(number('colourCount')));
  if (!passes.length) return result;
  const nib = Math.max(0.4, ...penWidths.slice(0, passes.length).filter(Number.isFinite));
  const margin = Math.max(0, canvas.marginMm) + nib / 2;
  const width = canvas.widthMm - 2 * margin,
    height = canvas.heightMm - 2 * margin;
  // Maintain clear lanes for broad pens and bound work on custom poster sizes.
  const pitch = Math.max(number('spacing'), nib * 7.5, Math.sqrt((width * height) / 26000), width / 320, height / 320);
  const cols = Math.floor(width / pitch),
    rows = Math.floor(height / pitch);
  if (!(cols > 0 && rows > 0)) return result;
  const dx = width / cols,
    dy = height / rows;
  const grid = new Grid(cols, rows);
  progress?.(0.06, 'Placing Glyphscape neighbourhoods');
  populate(grid, settings, seed, number('coverage') / 100, number('spread') / 100, number('variation') / 100);
  for (const { glyph, x, y, w, h, key } of grid.placements) {
    const output = plotter(paths, passes, 'glyph:' + glyph.name);
    const pad = nib * 0.94;
    const gw = w * dx - 2 * pad,
      gh = h * dy - 2 * pad;
    const local: Stroke = (ink, points, closed) =>
      output(
        ink,
        points.map(([u, v]) => [
          margin + x * dx + pad + (clamp(u, 0, 12) * gw) / 12,
          margin + y * dy + pad + (clamp(v, 0, 12) * gh) / 12,
        ]),
        closed
      );
    glyph.draw(illustration(local, stream(seed, 4000 + key), passes.length, gw, gh, nib));
  }
  progress?.(0.42, 'Routing cables around glyphs');
  const routeSeed = seed + number('routeSeed') * 1000003;
  const walks = routes(grid, stream(routeSeed, 7), number('length'), number('turns') / 100);
  const cable = plotter(paths, passes, 'connector');
  const details = plotter(paths, passes, 'filler');
  const routing = {
    style: String(settings.style),
    tracks: Math.min(Math.round(number('tracks')), 1 + Math.floor((0.66 * pitch) / (nib * 1.4))),
    nib: nib / pitch,
    colours: passes.length,
    decoration: number('decoration') / 100,
    roads: Boolean(settings.roads),
  };
  for (const [index, walk] of walks.entries()) {
    if (index % 200 === 0) progress?.(0.5 + (0.48 * index) / walks.length, 'Drawing pipes and coils');
    const random = stream(routeSeed, 10000 + index);
    const single = walk.cells.length === 1;
    if (random() * 100 >= number(single ? 'specks' : 'fill')) continue;
    const [ox, oy] = single ? walk.cells[0]! : [0, 0];
    const local: Stroke = (ink, points, closed) =>
      (single ? details : cable)(
        ink,
        points.map(([u, v]) => [margin + clamp(u + ox + 0.5, 0, cols) * dx, margin + clamp(v + oy + 0.5, 0, rows) * dy]),
        closed
      );
    if (single) scatterMark(local, random, passes.length);
    else drawConnector(local, walk, random, routing);
  }
  // Group pen passes for efficient canvas stroke caching.
  const order = new Map(passes.map((id, index) => [id, index]));
  paths.sort((a, b) => order.get(a.passId)! - order.get(b.passId)!);
  progress?.(1, 'Glyphscape ready');
  return result;
}
