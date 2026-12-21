import type { PlotGeometry, PlotPath, Point } from '@plotter/core';
import type { Bounds } from '@plotter/geometry';
import type { AlgorithmDefinition } from './index';
import { generateLinearMosaic } from './linearMosaic';

type Settings = Record<string, number | string | boolean>;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const setting = (settings: Settings, key: string, fallback: number, min: number, max: number) => {
  const value = Number(settings[key] ?? fallback);
  return clamp(Number.isFinite(value) ? value : fallback, min, max);
};

export const LINEAR_BLOCKS: AlgorithmDefinition = {
  id: 'raster.linear-blocks', name: 'Linear blocks', group: 'raster', worker: true, controls: [
    { key: 'sectionCount', label: 'Sections', type: 'range', min: 1, max: 12, step: 1, default: 3 },
    { key: 'sectionAxis', label: 'Section layout', type: 'select', options: [{ value: 'vertical', label: 'Columns — lines across image' }, { value: 'horizontal', label: 'Rows — lines down image' }, { value: 'mosaic', label: 'Mosaic — irregular tiles' }, { value: 'shapes', label: 'Shapes — circles, triangles, hexagons or squares' }], default: 'vertical' },
    { key: 'angleMode', label: 'Section angles', type: 'select', options: [{ value: 'alternating', label: 'Alternating' }, { value: 'same', label: 'Same angle' }, { value: 'random', label: 'Randomised' }, { value: 'custom', label: 'Individual angles' }], default: 'alternating' },
    { key: 'angle', label: 'Base angle', type: 'range', min: -75, max: 75, step: 1, unit: '°', default: -18 },
    { key: 'angleVariation', label: 'Random angle variation', type: 'range', min: 0, max: 75, step: 1, unit: '°', default: 25, visibleWhen: { key: 'angleMode', value: 'random' } },
    { key: 'seed', label: 'Angle seed', type: 'number', min: 1, max: 999999, step: 1, default: 482923, visibleWhen: { key: 'angleMode', value: 'random' } },
    // The section editor exposes these as individual position and angle fields.
    { key: 'breakpoints', label: 'Breakpoints', type: 'textarea', default: '' },
    { key: 'sectionAngles', label: 'Individual angles', type: 'textarea', default: '' },
    { key: 'mosaicCount', label: 'Mosaic tiles', type: 'number', min: 2, max: 100, step: 1, default: 24 },
    { key: 'mosaicSeed', label: 'Tile layout seed', type: 'number', min: 1, max: 999999, step: 1, default: 82311 },
    { key: 'mosaicIrregularity', label: 'Tile irregularity', type: 'range', min: 0, max: 1, step: 0.05, default: 0.85 },
    { key: 'mosaicGap', label: 'Gap between tiles', type: 'range', min: 0, max: 5, step: 0.1, unit: 'mm', default: 0.4 },
    { key: 'mosaicAngleSpread', label: 'Tile angle spread', type: 'range', min: 0, max: 180, step: 1, unit: '°', default: 180 },
    { key: 'mosaicVariation', label: 'Tile setting variation', type: 'range', min: 0, max: 1, step: 0.05, default: 0.2 },
    { key: 'mosaicMixStyles', label: 'Mix blocks and waves', type: 'boolean', default: false },
    { key: 'mosaicOverrides', label: 'Individual tile settings', type: 'textarea', default: '{}' },
    { key: 'mosaicPenMode', label: 'Section pen assignment', type: 'select', options: [{ value: 'default', label: 'Default pass' }, { value: 'alternating', label: 'Alternating passes' }, { value: 'random', label: 'Randomised passes' }], default: 'default' },
    { key: 'mosaicPenSeed', label: 'Pen pattern seed', type: 'number', min: 1, max: 999999, step: 1, default: 579331 },
    { key: 'sectionShape', label: 'Section shape', type: 'select', options: [{ value: 'circle', label: 'Circles' }, { value: 'triangle', label: 'Triangles' }, { value: 'hexagon', label: 'Hexagons' }, { value: 'square', label: 'Squares' }], default: 'circle' },
    { key: 'shapePacking', label: 'Shape arrangement', type: 'select', options: [{ value: 'aligned', label: 'Aligned columns' }, { value: 'staggered', label: 'Staggered — close packed' }], default: 'staggered' },
    { key: 'shapeSize', label: 'Shape size', type: 'range', min: 5, max: 100, step: 1, unit: 'mm', default: 30 },
    { key: 'shapeGap', label: 'Gap between shapes', type: 'range', min: 0, max: 5, step: 0.1, unit: 'mm', default: 0.6 },
    { key: 'style', label: 'Tone style', type: 'select', options: [{ value: 'blocks', label: 'Blocks' }, { value: 'waves', label: 'Waves' }], default: 'blocks' },
    { key: 'lineSpacing', label: 'Line spacing', type: 'range', min: 0.5, max: 8, step: 0.05, unit: 'mm', default: 1.5 },
    { key: 'frequency', label: 'Frequency (cycles / 10 mm)', type: 'range', min: 1, max: 60, step: 1, default: 18 },
    { key: 'blockWidth', label: 'Line block width', type: 'range', min: 0, max: 7, step: 0.05, unit: 'mm', default: 1.1 },
    { key: 'minimumGap', label: 'Minimum line gap', type: 'range', min: 0, max: 3, step: 0.05, unit: 'mm', default: 0.25 },
    { key: 'sampleStep', label: 'Curve resolution', type: 'range', min: 0.1, max: 1, step: 0.05, unit: 'mm', default: 0.25, visibleWhen: { key: 'style', value: 'waves' } },
    { key: 'smoothing', label: 'Tone smoothing', type: 'range', min: 0, max: 5, step: 0.1, unit: 'mm', default: 0.4 },
    { key: 'shadowThreshold', label: 'Shadow threshold', type: 'range', min: 0, max: 220, step: 1, default: 35 },
    { key: 'highlightThreshold', label: 'Highlight threshold', type: 'range', min: 35, max: 255, step: 1, default: 225 },
    { key: 'tonePower', label: 'Tone response', type: 'range', min: 0.3, max: 3, step: 0.05, default: 0.85 },
    { key: 'skipWhiteAreas', label: 'Skip white / blank areas', type: 'boolean', default: false },
  ],
};

/** Normalised positions and reproducible angles shared by the editor and worker. */
export function linearBlockSections(settings: Settings): { breaks: number[]; angles: number[] } {
  const count = Math.round(setting(settings, 'sectionCount', 3, 1, 12));
  const parse = (key: string) => String(settings[key] ?? '').split(',').map(value => value.trim() ? Number(value) : NaN);
  const storedBreaks = parse('breakpoints');
  const breaks = [0];
  for (let index = 1; index < count; index++) {
    const stored = storedBreaks[index - 1];
    const value = stored !== undefined && Number.isFinite(stored) ? stored : index * 100 / count;
    breaks.push(clamp(value, breaks[index - 1]! + 0.5, 100 - (count - index) * 0.5));
  }
  breaks.push(100);
  const base = setting(settings, 'angle', -18, -75, 75);
  const variation = setting(settings, 'angleVariation', 25, 0, 75);
  const custom = parse('sectionAngles');
  let seed = setting(settings, 'seed', 482923, 1, 999999) >>> 0;
  const angles = Array.from({ length: count }, (_, index) => {
    seed += 0x6d2b79f5;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const random = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    const alternating = index % 2 ? -base : base;
    if (settings.angleMode === 'same') return base;
    if (settings.angleMode === 'random') return clamp(alternating + (random * 2 - 1) * variation, -75, 75);
    if (settings.angleMode === 'custom' && Number.isFinite(custom[index])) return clamp(custom[index]!, -75, 75);
    return alternating;
  });
  return { breaks, angles };
}

function clipSegment(a: Point, b: Point, bounds: Bounds): [Point, Point] | undefined {
  let from = 0;
  let to = 1;
  for (const [origin, delta, min, max] of [
    [a.x, b.x - a.x, bounds.minX, bounds.maxX],
    [a.y, b.y - a.y, bounds.minY, bounds.maxY],
  ] as const) {
    if (Math.abs(delta) < 1e-10) { if (origin < min || origin > max) return; }
    else {
      from = Math.max(from, Math.min((min - origin) / delta, (max - origin) / delta));
      to = Math.min(to, Math.max((min - origin) / delta, (max - origin) / delta));
      if (from > to) return;
    }
  }
  const at = (t: number): Point => ({ x: clamp(a.x + (b.x - a.x) * t, bounds.minX, bounds.maxX), y: clamp(a.y + (b.y - a.y) * t, bounds.minY, bounds.maxY) });
  return [at(from), at(to)];
}

/** A family of folded baselines, modulated by image tone. Every fold is sampled
 * exactly and excursions taper there, so neighbouring sections share endpoints.
 * True segment clipping lifts across the sheet edge rather than tracing it. */
export function generateLinearBlocks(
  bounds: Bounds, settings: Settings, sample: (x: number, y: number) => number,
  passIds: string | string[] = 'pass-1', onProgress?: (value: number) => void,
  automaticPassIds?: string[],
): PlotGeometry {
  if (settings.sectionAxis === 'mosaic' || settings.sectionAxis === 'shapes') return generateLinearMosaic(bounds, settings, sample, passIds, onProgress, automaticPassIds);
  const passId = typeof passIds === 'string' ? passIds : passIds[0] ?? 'pass-1';
  const paths: PlotPath[] = [];
  const result: PlotGeometry = { generator: LINEAR_BLOCKS.id, generatedAt: new Date().toISOString(), paths };
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  if (![bounds.minX, bounds.minY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return result;
  const horizontal = settings.sectionAxis === 'horizontal';
  const length = horizontal ? height : width;
  const breadth = horizontal ? width : height;
  const { breaks, angles } = linearBlockSections(settings);
  const spacing = setting(settings, 'lineSpacing', 1.5, 0.5, 8);
  const gap = setting(settings, 'minimumGap', 0.25, 0, 3);
  const cosines = angles.map(angle => Math.cos(angle * Math.PI / 180));
  const maxWidth = Math.min(setting(settings, 'blockWidth', 1.1, 0, 7), Math.max(0, spacing * Math.min(...cosines) - gap));
  const halfWidth = maxWidth / 2;
  const frequency = setting(settings, 'frequency', 18, 1, 60);
  const waves = settings.style === 'waves';
  const step = waves ? Math.min(setting(settings, 'sampleStep', 0.25, 0.1, 1), 10 / frequency / 12) : 10 / frequency / 2;
  const shadow = setting(settings, 'shadowThreshold', 35, 0, 254);
  const highlight = Math.max(shadow + 1, setting(settings, 'highlightThreshold', 225, 1, 255));
  const power = setting(settings, 'tonePower', 0.85, 0.05, 3);
  const smoothing = setting(settings, 'smoothing', 0.4, 0, 5);
  const skipWhite = Boolean(settings.skipWhiteAreas ?? false);
  const stations: { u: number; v: number; distance: number; normal: Point; taper: number }[] = [];
  let v = 0;
  let travelled = 0;
  const offsets = [0];
  for (let section = 0; section < angles.length; section++) {
    const start = breaks[section]! / 100 * length;
    const end = breaks[section + 1]! / 100 * length;
    const radians = angles[section]! * Math.PI / 180;
    const cosine = cosines[section]!;
    const sine = Math.sin(radians);
    const distance = (end - start) / cosine;
    const count = Math.ceil(distance / step);
    if (stations.length + count > 500_000) throw new Error('Linear blocks is too dense. Lower Frequency or increase Curve resolution.');
    for (let index = section ? 1 : 0; index <= count; index++) {
      const along = distance * index / count;
      stations.push({
        u: start + (end - start) * index / count, v: v + along * sine,
        distance: travelled + along, normal: { x: -sine, y: cosine },
        taper: clamp(Math.min(along, distance - along) / Math.max(0.001, halfWidth), 0, 1),
      });
    }
    v += distance * sine;
    offsets.push(v);
    travelled += distance;
  }
  // Centre the fold profile, then extend rows far enough to cover every edge.
  const minOffset = Math.min(...offsets);
  const maxOffset = Math.max(...offsets);
  const centre = (minOffset + maxOffset) / 2;
  const firstRow = Math.ceil((-maxOffset + centre - halfWidth) / spacing);
  const lastRow = Math.floor((breadth - minOffset + centre + halfWidth) / spacing);
  const budget = 3_000_000;
  if ((lastRow - firstRow + 1) * stations.length * (waves ? 1 : 3) > budget) {
    throw new Error('Linear blocks is too dense for this sheet. Increase Line spacing or lower Frequency.');
  }
  const pointAt = (u: number, across: number): Point => horizontal
    ? { x: bounds.minX + across, y: bounds.minY + u }
    : { x: bounds.minX + u, y: bounds.minY + across };
  const inside = (point: Point) => point.x >= bounds.minX && point.x <= bounds.maxX && point.y >= bounds.minY && point.y <= bounds.maxY;
  for (let row = firstRow; row <= lastRow; row++) {
    const base = row * spacing - centre;
    const raw = new Float32Array(stations.length);
    for (let index = 0; index < stations.length; index++) {
      const station = stations[index]!;
      const point = pointAt(station.u, base + station.v);
      const luminance = inside(point) ? sample(point.x, point.y) : 255;
      raw[index] = Math.pow(clamp((highlight - luminance) / (highlight - shadow), 0, 1), power);
    }
    // Physical-distance smoothing also works across unequal section lengths.
    const prefix = new Float64Array(raw.length + 1);
    for (let index = 0; index < raw.length; index++) prefix[index + 1] = prefix[index]! + raw[index]!;
    let lo = 0;
    let hi = 0;
    let previous: Point | undefined;
    let points: Point[] = [];
    let segment = 0;
    const flush = () => {
      if (points.length > 1) paths.push({ id: `linear-blocks-${row}-${segment++}`, points, passId, layerId: 'layer-1', channel: 'primary', preserveGaps: true });
      points = [];
    };
    const append = (point: Point) => {
      if (previous) {
        const clipped = clipSegment(previous, point, bounds);
        if (clipped && Math.hypot(clipped[1].x - clipped[0].x, clipped[1].y - clipped[0].y) > 1e-9) {
          const last = points.at(-1);
          if (last && Math.hypot(last.x - clipped[0].x, last.y - clipped[0].y) > 1e-7) flush();
          if (!points.length) points.push(clipped[0]);
          points.push(clipped[1]);
        } else if (!inside(point)) flush();
      }
      previous = point;
    };
    for (let index = 0; index < stations.length; index++) {
      const station = stations[index]!;
      while (lo < index && stations[lo]!.distance < station.distance - smoothing) lo++;
      while (hi < stations.length && stations[hi]!.distance <= station.distance + smoothing) hi++;
      const tone = smoothing > 0 ? (prefix[hi]! - prefix[lo]!) / Math.max(1, hi - lo) : raw[index]!;
      if (skipWhite && tone <= 0.002) { flush(); previous = undefined; continue; }
      const excursion = halfWidth * tone * station.taper * (waves ? Math.sin(station.distance * frequency / 10 * Math.PI * 2) : (index % 2 ? -1 : 1));
      const baseline = pointAt(station.u, base + station.v);
      const modulated = pointAt(station.u + station.normal.x * excursion, base + station.v + station.normal.y * excursion);
      if (waves) append(modulated);
      else {
        append(baseline);
        if (Math.abs(excursion) > 1e-9) { append(modulated); append(baseline); }
      }
    }
    flush();
    onProgress?.((row - firstRow + 1) / (lastRow - firstRow + 1));
  }
  return result;
}
