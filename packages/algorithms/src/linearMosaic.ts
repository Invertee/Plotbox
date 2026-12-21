import type { PlotGeometry, PlotPath, Point } from '@plotter/core';
import type { Bounds } from '@plotter/geometry';

type Settings = Record<string, number | string | boolean>;
export type LinearMosaicStyle = { angle: number; style: 'blocks' | 'waves'; lineSpacing: number; frequency: number; blockWidth: number };
export type LinearMosaicOverride = Partial<LinearMosaicStyle> & { passId?: string };
export type LinearMosaicTile = LinearMosaicStyle & { id: number; site: Point; polygon: Point[] };
const hasArea = (polygon: Point[]) => polygon.length >= 3 && Math.abs(polygon.reduce((sum, point, index) => {
  const next = polygon[(index + 1) % polygon.length]!;
  return sum + point.x * next.y - point.y * next.x;
}, 0)) > 1e-8;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const value = (settings: Settings, key: string, fallback: number, min: number, max: number) => {
  const number = Number(settings[key] ?? fallback);
  return clamp(Number.isFinite(number) ? number : fallback, min, max);
};
const random = (seed: number, index: number, salt: number) => {
  let number = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) | 0;
  number = Math.imul(number ^ (number >>> 16), 0x7feb352d);
  number = Math.imul(number ^ (number >>> 15), 0x846ca68b);
  return ((number ^ (number >>> 16)) >>> 0) / 4294967296;
};

export function linearMosaicOverrides(settings: Settings): Record<string, LinearMosaicOverride> {
  try {
    const parsed: unknown = JSON.parse(String(settings.mosaicOverrides ?? '{}'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, item]) => item && typeof item === 'object' && !Array.isArray(item)));
  } catch { return {}; }
}

/** Resolve the shared assignment independently of geometry and local overrides.
 * The optional pool contains enabled passes; explicit overrides may still use
 * a disabled pass to hide an individual section. */
export function linearMosaicAutomaticPassId(
  settings: Settings, index: number, passIds: string[], automaticPassIds: string[] = passIds,
): string {
  const primary = passIds[0] ?? 'pass-1';
  const pool = [...new Set(automaticPassIds.filter(id => passIds.includes(id)))];
  if (!pool.length) return primary;
  if (settings.mosaicPenMode === 'alternating') return pool[index % pool.length]!;
  if (settings.mosaicPenMode === 'random') {
    const seed = value(settings, 'mosaicPenSeed', 579331, 1, 999999);
    return pool[Math.floor(random(seed, index, 9) * pool.length)]!;
  }
  return primary;
}

function insetPolygon(polygon: Point[], inset: number): Point[] {
  const boundary = polygon;
  for (let index = 0; index < boundary.length && polygon.length && inset > 0; index++) {
    const a = boundary[index]!;
    const b = boundary[(index + 1) % boundary.length]!;
    const nx = b.y - a.y;
    const ny = a.x - b.x;
    const length = Math.hypot(nx, ny);
    if (length > 1e-9) polygon = clipHalfPlane(polygon, nx, ny, nx * a.x + ny * a.y - inset * length);
  }
  return polygon;
}

/** Repeated shapes clipped at the placed image edge. Staggered layouts use
 * circle packing, interlocking triangles, honeycomb hexagons or brick squares.
 * Insetting reserves a true gap between sections. */
export function buildLinearShapes(bounds: Bounds, settings: Settings): LinearMosaicTile[] {
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  if (![bounds.minX, bounds.minY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return [];
  const size = value(settings, 'shapeSize', 30, 5, 100);
  const staggered = settings.shapePacking === 'staggered';
  const triangle = settings.sectionShape === 'triangle';
  const hexagon = settings.sectionShape === 'hexagon';
  const square = settings.sectionShape === 'square';
  const gap = value(settings, 'shapeGap', 0.6, 0, 5);
  const triangleHeight = size * Math.sqrt(3) / 2;
  // Hexagon size is its width across flats; its points face up and down.
  const shapeHeight = triangle ? triangleHeight : hexagon ? size * 2 / Math.sqrt(3) : size;
  const pitchX = triangle && staggered ? size / 2 : size;
  const pitchY = hexagon ? shapeHeight * (staggered ? 0.75 : 1) : square ? size : triangle || staggered ? triangleHeight : size;
  const rows = Math.ceil(height / pitchY);
  const columns = Math.ceil(width / pitchX);
  const edgeRows = hexagon && staggered;
  if ((rows + (edgeRows ? 2 : 0)) * (columns + 3) > 1200) throw new Error('There are too many shape sections for this sheet. Increase Shape size.');
  const tiles: LinearMosaicTile[] = [];
  const clipToImage = (polygon: Point[]) => {
    polygon = clipHalfPlane(polygon, -1, 0, -bounds.minX);
    polygon = clipHalfPlane(polygon, 1, 0, bounds.maxX);
    polygon = clipHalfPlane(polygon, 0, -1, -bounds.minY);
    return clipHalfPlane(polygon, 0, 1, bounds.maxY);
  };
  // Extra honeycomb rows supply partial cells along both horizontal edges.
  for (let row = edgeRows ? -1 : 0; row < rows + (edgeRows ? 1 : 0); row++) {
    const offset = staggered && row % 2 ? size / 2 : 0;
    // Include partial shapes at both sides of staggered rows.
    for (let column = staggered ? -2 : 0; column <= columns; column++) {
      const left = column * pitchX + offset;
      const top = row * pitchY;
      const site = { x: bounds.minX + left + size / 2, y: bounds.minY + top + shapeHeight / 2 };
      let polygon: Point[];
      if (triangle) {
        const down = staggered && Math.abs(column % 2) === 1;
        polygon = down
          ? [{ x: site.x - size / 2, y: bounds.minY + top }, { x: site.x + size / 2, y: bounds.minY + top }, { x: site.x, y: bounds.minY + top + triangleHeight }]
          : [{ x: site.x, y: bounds.minY + top }, { x: site.x + size / 2, y: bounds.minY + top + triangleHeight }, { x: site.x - size / 2, y: bounds.minY + top + triangleHeight }];
      } else if (square) {
        polygon = [{ x: site.x - size / 2, y: site.y - size / 2 }, { x: site.x + size / 2, y: site.y - size / 2 }, { x: site.x + size / 2, y: site.y + size / 2 }, { x: site.x - size / 2, y: site.y + size / 2 }];
      } else if (hexagon) {
        const radius = size / Math.sqrt(3);
        polygon = Array.from({ length: 6 }, (_, index) => {
          const angle = -Math.PI / 2 + index * Math.PI / 3;
          return { x: site.x + radius * Math.cos(angle), y: site.y + radius * Math.sin(angle) };
        });
      } else {
        const radius = size / 2;
        // Chord error stays below 0.02 mm at all supported sizes.
        const segments = Math.max(48, Math.ceil(Math.PI / Math.acos(1 - 0.02 / radius)));
        polygon = Array.from({ length: segments }, (_, index) => {
          const angle = index / segments * Math.PI * 2;
          return { x: site.x + radius * Math.cos(angle), y: site.y + radius * Math.sin(angle) };
        });
      }
      // Number the unshrunk visible cells, so changing the gap cannot move a
      // pen assignment to another section when a small edge piece disappears.
      const visible = clipToImage(polygon);
      if (!hasArea(visible)) continue;
      // Inset before image clipping, so partial edge sections keep their shape.
      polygon = clipToImage(insetPolygon(polygon, gap / 2));
      const id = tiles.length;
      tiles.push({ id, site, polygon, ...linearMosaicTileStyle(settings, id) });
    }
  }
  return tiles;
}

/** Convex section hit testing is shared by the preview and its pen menu. */
export function hitLinearMosaicTile(tiles: { id: number; polygon: Point[] }[], point: Point): number | undefined {
  if (![point.x, point.y].every(Number.isFinite)) return;
  return tiles.find(tile => hasArea(tile.polygon) && tile.polygon.every((a, index) => {
    const b = tile.polygon[(index + 1) % tile.polygon.length]!;
    return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) >= -1e-8;
  }))?.id;
}

/** Separate random streams keep tile positions fixed while editing their look. */
export function linearMosaicTileStyle(settings: Settings, index: number): LinearMosaicStyle {
  const seed = value(settings, 'seed', 482923, 1, 999999);
  const variation = value(settings, 'mosaicVariation', 0.2, 0, 1);
  const multiplier = (salt: number) => 2 ** ((random(seed, index, salt) * 2 - 1) * variation);
  const baseSpacing = value(settings, 'lineSpacing', 1.5, 0.5, 8);
  const spacing = clamp(baseSpacing * multiplier(1), 0.5, 8);
  const override = linearMosaicOverrides(settings)[String(index)] ?? {};
  const overridden = (key: keyof LinearMosaicStyle, fallback: number, min: number, max: number) => {
    const number = override[key];
    return typeof number === 'number' && Number.isFinite(number) ? clamp(number, min, max) : fallback;
  };
  const angle = value(settings, 'angle', -18, -180, 180) + (random(seed, index, 0) - 0.5) * value(settings, 'mosaicAngleSpread', 180, 0, 180);
  const style = settings.mosaicMixStyles === true ? (random(seed, index, 4) < 0.5 ? 'blocks' : 'waves') : (settings.style === 'waves' ? 'waves' : 'blocks');
  return {
    angle: ((overridden('angle', angle, -180, 180) % 180) + 180) % 180,
    style: override.style === 'blocks' || override.style === 'waves' ? override.style : style,
    lineSpacing: overridden('lineSpacing', spacing, 0.5, 8),
    frequency: overridden('frequency', clamp(value(settings, 'frequency', 18, 1, 60) * multiplier(2), 1, 60), 1, 60),
    // Vary width with spacing to keep global tone reasonably consistent.
    blockWidth: overridden('blockWidth', clamp(value(settings, 'blockWidth', 1.1, 0, 7) * spacing / baseSpacing * multiplier(3) ** 0.3, 0, 7), 0, 7),
  };
}

/** Clip a convex polygon to n·p <= limit. */
function clipHalfPlane(polygon: Point[], nx: number, ny: number, limit: number): Point[] {
  const output: Point[] = [];
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    const da = a.x * nx + a.y * ny - limit;
    const db = b.x * nx + b.y * ny - limit;
    if (da <= 1e-9) output.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      output.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return output;
}

/** Stratified seeds avoid clusters of tiny tiles. Half-plane intersections form
 * a complete Voronoi partition; insets reserve half the gap on either side. */
export function buildLinearMosaic(bounds: Bounds, settings: Settings): LinearMosaicTile[] {
  if (settings.sectionAxis === 'shapes') return buildLinearShapes(bounds, settings);
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  if (![bounds.minX, bounds.minY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return [];
  const count = Math.round(value(settings, 'mosaicCount', 24, 2, 100));
  const rows = clamp(Math.round(Math.sqrt(count * height / width)), 1, count);
  const seed = value(settings, 'mosaicSeed', 82311, 1, 999999);
  const irregularity = value(settings, 'mosaicIrregularity', 0.85, 0, 1);
  const gap = value(settings, 'mosaicGap', 0.4, 0, 5);
  const sites: Point[] = [];
  for (let row = 0; row < rows; row++) {
    const columns = Math.floor(count / rows) + (row < count % rows ? 1 : 0);
    for (let column = 0; column < columns; column++) {
      const index = sites.length;
      sites.push({
        x: bounds.minX + (column + 0.5 + (random(seed, index, 0) - 0.5) * irregularity * 0.9) * width / columns,
        y: bounds.minY + (row + 0.5 + (random(seed, index, 1) - 0.5) * irregularity * 0.9) * height / rows,
      });
    }
  }
  return sites.map((site, id) => {
    let polygon: Point[] = [{ x: bounds.minX, y: bounds.minY }, { x: bounds.maxX, y: bounds.minY }, { x: bounds.maxX, y: bounds.maxY }, { x: bounds.minX, y: bounds.maxY }];
    for (const other of sites) {
      if (other === site) continue;
      const nx = other.x - site.x;
      const ny = other.y - site.y;
      polygon = clipHalfPlane(polygon, nx, ny, nx * (site.x + other.x) / 2 + ny * (site.y + other.y) / 2);
    }
    polygon = insetPolygon(polygon, gap / 2);
    return { id, site, polygon, ...linearMosaicTileStyle(settings, id) };
  });
}

type Plane = { nx: number; ny: number; limit: number };
function lineRange(planes: Plane[], origin: Point, direction: Point, from = -Infinity, to = Infinity): [number, number] | undefined {
  for (const { nx, ny, limit } of planes) {
    const delta = nx * direction.x + ny * direction.y;
    const remaining = limit - nx * origin.x - ny * origin.y;
    if (Math.abs(delta) < 1e-10) { if (remaining < -1e-8) return; }
    else if (delta > 0) to = Math.min(to, remaining / delta);
    else from = Math.max(from, remaining / delta);
    if (from > to) return;
  }
  return [from, to];
}

export function generateLinearMosaic(
  bounds: Bounds, settings: Settings, sample: (x: number, y: number) => number,
  passIds: string | string[] = 'pass-1', onProgress?: (value: number) => void,
  automaticPassIds?: string[],
): PlotGeometry {
  const paths: PlotPath[] = [];
  const result: PlotGeometry = { generator: 'raster.linear-blocks', generatedAt: new Date().toISOString(), paths };
  const tiles = buildLinearMosaic(bounds, settings);
  const availablePasses = typeof passIds === 'string' ? [passIds] : passIds;
  const overrides = linearMosaicOverrides(settings);
  result.linearMosaic = { settingsKey: JSON.stringify(settings), tiles: tiles.map(({ id, polygon }) => ({ id, polygon })) };
  const shadow = value(settings, 'shadowThreshold', 35, 0, 254);
  const highlight = Math.max(shadow + 1, value(settings, 'highlightThreshold', 225, 1, 255));
  const power = value(settings, 'tonePower', 0.85, 0.05, 3);
  const smoothing = value(settings, 'smoothing', 0.4, 0, 5);
  const gap = value(settings, 'minimumGap', 0.25, 0, 3);
  const budget = 3_000_000;
  let pointCount = 0;
  const checkBudget = (extra: number) => {
    if (pointCount + extra > budget) throw new Error('Linear mosaic is too dense for this sheet. Increase Line spacing or lower Frequency.');
  };
  for (const tile of tiles) {
    if (!hasArea(tile.polygon)) continue;
    const requestedPass = overrides[tile.id]?.passId;
    const passId = typeof requestedPass === 'string' && availablePasses.includes(requestedPass)
      ? requestedPass : linearMosaicAutomaticPassId(settings, tile.id, availablePasses, automaticPassIds);
    const planes = tile.polygon.flatMap((a, index) => {
      const b = tile.polygon[(index + 1) % tile.polygon.length]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 1e-8) return [];
      const nx = (b.y - a.y) / length;
      const ny = (a.x - b.x) / length;
      return [{ nx, ny, limit: nx * a.x + ny * a.y }];
    });
    const radians = tile.angle * Math.PI / 180;
    const direction = { x: Math.cos(radians), y: Math.sin(radians) };
    const normal = { x: -direction.y, y: direction.x };
    const projections = tile.polygon.map(p => (p.x - tile.site.x) * normal.x + (p.y - tile.site.y) * normal.y);
    const halfWidth = Math.min(tile.blockWidth, Math.max(0, tile.lineSpacing - gap)) / 2;
    const waves = tile.style === 'waves';
    const step = waves ? Math.min(value(settings, 'sampleStep', 0.25, 0.1, 1), 10 / tile.frequency / 12) : 10 / tile.frequency / 2;
    const first = Math.ceil(Math.min(...projections) / tile.lineSpacing);
    const last = Math.floor(Math.max(...projections) / tile.lineSpacing);
    for (let row = first; row <= last; row++) {
      const origin = { x: tile.site.x + normal.x * row * tile.lineSpacing, y: tile.site.y + normal.y * row * tile.lineSpacing };
      const range = lineRange(planes, origin, direction);
      if (!range || range[1] - range[0] < 1e-6) continue;
      const count = Math.ceil((range[1] - range[0]) / step);
      checkBudget((count + 1) * (waves ? 1 : 3));
      const distanceStep = (range[1] - range[0]) / count;
      const raw = new Float32Array(count + 1);
      const prefix = new Float64Array(count + 2);
      for (let index = 0; index <= count; index++) {
        const distance = range[0] + index * distanceStep;
        const luminance = sample(origin.x + direction.x * distance, origin.y + direction.y * distance);
        raw[index] = Math.pow(clamp((highlight - luminance) / (highlight - shadow), 0, 1), power);
        prefix[index + 1] = prefix[index]! + raw[index]!;
      }
      const radius = Math.round(smoothing / distanceStep);
      let points: Point[] = [];
      let previous: Point | undefined;
      const flush = () => {
        if (points.length > 1) paths.push({ id: `linear-mosaic-${tile.id}-${paths.length}`, points, passId, layerId: 'layer-1', channel: `mosaic-${tile.id}`, preserveGaps: true });
        points = [];
      };
      const append = (point: Point) => {
        if (previous) {
          const delta = { x: point.x - previous.x, y: point.y - previous.y };
          const clipped = lineRange(planes, previous, delta, 0, 1);
          if (clipped && (clipped[1] - clipped[0]) * Math.hypot(delta.x, delta.y) > 1e-9) {
            const a = { x: previous.x + delta.x * clipped[0], y: previous.y + delta.y * clipped[0] };
            const b = { x: previous.x + delta.x * clipped[1], y: previous.y + delta.y * clipped[1] };
            const end = points.at(-1);
            if (end && Math.hypot(end.x - a.x, end.y - a.y) > 1e-7) flush();
            checkBudget(2);
            if (!points.length) { points.push(a); pointCount++; }
            points.push(b); pointCount++;
          } else if (planes.some(plane => plane.nx * point.x + plane.ny * point.y > plane.limit + 1e-8)) flush();
        }
        previous = point;
      };
      for (let index = 0; index <= count; index++) {
        const lo = Math.max(0, index - radius);
        const hi = Math.min(count, index + radius);
        const tone = (prefix[hi + 1]! - prefix[lo]!) / (hi - lo + 1);
        if (settings.skipWhiteAreas && tone <= 0.002) { flush(); previous = undefined; continue; }
        const distance = range[0] + index * distanceStep;
        const baseline = { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance };
        const excursion = halfWidth * tone * (waves ? Math.sin(distance * tile.frequency / 10 * Math.PI * 2) : (index % 2 ? -1 : 1));
        const modulated = { x: baseline.x + normal.x * excursion, y: baseline.y + normal.y * excursion };
        if (waves) append(modulated);
        else { append(baseline); if (Math.abs(excursion) > 1e-9) { append(modulated); append(baseline); } }
      }
      flush();
    }
    onProgress?.((tile.id + 1) / tiles.length);
  }
  onProgress?.(1);
  return result;
}
