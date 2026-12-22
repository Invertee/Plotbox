import type { CanvasSettings, HandDrawnSettings, PlotGeometry, PlotPath, Point } from '@plotter/core';
import { BORDER_LAYER_ID } from './borders';

export function strokeSeed(path: PlotPath, seed: number): number {
  let hash = seed | 0;
  for (let i = 0; i < path.id.length; i++) hash = Math.imul(hash ^ path.id.charCodeAt(i), 16777619);
  return hash;
}

function sample(seed: number, index: number) {
  let x = Math.imul(seed ^ index, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) | 0) / 2147483648;
}

// Smooth value noise indexed by physical distance, independent of vertex density.
export function strokeNoise(seed: number, position: number) {
  const i = Math.floor(position);
  const t = position - i;
  const a = sample(seed, i);
  return a + (sample(seed, i + 1) - a) * t * t * (3 - 2 * t);
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const bounded = (value: number, max: number) => Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : 0;

function varyPath(path: PlotPath, canvas: CanvasSettings, settings: HandDrawnSettings): PlotPath {
  const source = path.points;
  if (source.length < 2 || source.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) return path;
  const vertices = source.filter((p, i) => !i || distance(source[i - 1]!, p) > 1e-6);
  if (vertices.length < 2) return path;
  if (path.closed && distance(vertices[0]!, vertices.at(-1)!) > 1e-6) vertices.push(vertices[0]!);
  const scale = Math.max(3, bounded(settings.scaleMm, 60));
  const fineScale = Math.max(1, scale / 6);
  const bow = bounded(settings.bowMm, 1);
  const drift = bounded(settings.driftMm, 1);
  const tremor = bounded(settings.tremorMm, 0.3);
  const seed = strokeSeed(path, settings.seed);
  const points = [vertices[0]!];
  const { widthMm, heightMm, marginMm } = canvas;
  const constrain = (v: number, delta: number, size: number) =>
    v < marginMm || v > size - marginMm ? v : Math.max(marginMm, Math.min(size - marginMm, v + delta));

  // Pin sharp corners and open endpoints. Treat a tessellated straight line as one stroke.
  let start = 0;
  let length = 0;
  let offset = 0;
  for (let end = 1; end < vertices.length; end++) {
    const a = vertices[end - 1]!, b = vertices[end]!, c = vertices[end + 1];
    const edge = distance(a, b);
    length += edge;
    if (c && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) > 0.85 * edge * distance(b, c)) continue;

    const straight = distance(vertices[start]!, b) >= length * 0.998;
    const bend = straight ? bow * sample(seed ^ 0x5317, Math.round(offset * 100)) : 0;
    const spacing = tremor ? fineScale / 3 : drift ? scale / 4 : 4;
    let travelled = 0;
    for (let i = start + 1; i <= end; i++) {
      const p = vertices[i - 1]!, q = vertices[i]!;
      const len = distance(p, q);
      const steps = bend || drift || tremor ? Math.min(4096, Math.ceil(len / Math.min(spacing, Math.max(0.5, length / 6)))) : 1;
      for (let j = 1; j <= steps; j++) {
        if (j === steps && i === end) { points.push(q); continue; }
        const t = j / steps;
        const d = travelled + len * t;
        const u = d / length;
        const fade = Math.min(1, d / 2, (length - d) / 2);
        const shift = bend * 4 * u * (1 - u) * Math.min(1, length / 12)
          + fade * (drift * strokeNoise(seed, (offset + d) / scale)
          + tremor * strokeNoise(seed ^ 0x1279, (offset + d) / fineScale));
        const x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t;
        points.push({
          x: constrain(x, -(q.y - p.y) / len * shift, widthMm),
          y: constrain(y, (q.x - p.x) / len * shift, heightMm),
        });
      }
      travelled += len;
    }
    offset += length;
    start = end;
    length = 0;
  }
  if (path.closed) points.pop();
  return { ...path, points };
}

export function handDrawnGeometry(geometry: PlotGeometry, canvas: CanvasSettings, settings: HandDrawnSettings | undefined, penPasses: Set<string>): PlotGeometry {
  if (!settings?.enabled || !(settings.bowMm || settings.driftMm || settings.tremorMm)) return geometry;
  return { ...geometry, paths: geometry.paths.map(path =>
    penPasses.has(path.passId) && path.layerId !== BORDER_LAYER_ID && path.layerId !== 'map-title' && !path.layerId.startsWith('annotation:')
      ? varyPath(path, canvas, settings) : path) };
}
