import type { CanvasSettings, PlotGeometry, PlotPath, Point } from '@plotter/core';
import { drawableBounds } from '@plotter/geometry';
import type { AlgorithmDefinition } from './index';
import { tileRandom } from './tileRandom';

type Settings = Record<string, number | string | boolean>;

export const WOVEN_TRUCHET: AlgorithmDefinition = {
  id: 'generative.truchet-v2',
  name: 'Truchet tiles v2',
  group: 'generative',
  worker: true,
  controls: [
    { key: 'seed', label: 'Seed', type: 'number', min: 1, max: 999999, step: 1, default: 33881 },
    { key: 'tileSize', label: 'Tile size', type: 'range', min: 6, max: 70, step: 1, unit: 'mm', default: 20 },
    { key: 'bandWidth', label: 'Band width', type: 'range', min: 15, max: 96, step: 1, unit: '%', default: 88 },
    { key: 'lineCount', label: 'Lines per band', type: 'range', min: 2, max: 24, step: 1, default: 12 },
    { key: 'gap', label: 'Crossing clearance', type: 'range', min: 0, max: 3, step: 0.05, unit: 'mm', default: 0.65 },
    { key: 'loopEdges', label: 'Loop back at edges', type: 'boolean', default: false },
    {
      key: 'weave',
      label: 'Over and under',
      type: 'select',
      options: [
        { value: 'random', label: 'Shuffled crossings' },
        { value: 'alternate', label: 'Alternating' },
        { value: 'top', label: 'Top curves over' },
        { value: 'none', label: 'Transparent overlaps' },
      ],
      default: 'random',
    },
    { key: 'variation', label: 'Orientation variation', type: 'range', min: 0, max: 1, step: 0.05, default: 1 },
    {
      key: 'density',
      label: 'Tile density',
      type: 'range',
      min: 0.1,
      max: 1,
      step: 0.05,
      default: 1,
      visibleWhen: { key: 'loopEdges', value: false },
    },
    {
      key: 'colourMode',
      label: 'Colour arrangement',
      type: 'select',
      options: [
        { value: 'single', label: 'Single colour' },
        { value: 'ribbons', label: 'Continuous ribbons' },
        { value: 'lines', label: 'Parallel lines' },
        { value: 'depth', label: 'Over and under' },
        { value: 'tiles', label: 'Alternate tiles' },
      ],
      default: 'single',
    },
    {
      key: 'mirror',
      label: 'Mirror symmetry',
      type: 'select',
      options: [
        { value: 'none', label: 'None' },
        { value: 'horizontal', label: 'Left ↔ right' },
        { value: 'vertical', label: 'Top ↔ bottom' },
        { value: 'both', label: 'Four-way' },
      ],
      default: 'none',
    },
  ],
};

interface Bend {
  x: number;
  y: number;
  quarter: number;
  top: boolean;
  tile: number;
  parent: number;
  cap?: boolean;
}

// Paths that meet on a tile edge share a tangent. Join only those endpoints,
// never the cut ends on either side of a crossing.
function stitch(sections: PlotPath[]): PlotPath[] {
  const endpoints = new Map<string, number[]>();
  const key = (p: Point, pass: string) => pass + ':' + p.x.toFixed(6) + ':' + p.y.toFixed(6);
  const end = (i: number) => {
    const s = sections[i >> 1]!;
    return key(i % 2 ? s.points.at(-1)! : s.points[0]!, s.passId);
  };
  for (let i = 0; i < sections.length * 2; i++) {
    const k = end(i);
    const list = endpoints.get(k);
    if (list) list.push(i);
    else endpoints.set(k, [i]);
  }
  const used = new Uint8Array(sections.length);
  const result: PlotPath[] = [];
  // Start with open ends so a ribbon is drawn in a single trip. Then close loops.
  for (const open of [true, false])
    for (let start = 0; start < 2 * sections.length; start++) {
      if (used[start >> 1] || (open && endpoints.get(end(start))!.length !== 1)) continue;
      const points: Point[] = [];
      let edge: number | undefined = start;
      while (edge !== undefined && !used[edge >> 1]) {
        const piece = sections[edge >> 1]!;
        used[edge >> 1] = 1;
        const forward = !(edge % 2);
        for (let j = points.length ? 1 : 0; j < piece.points.length; j++)
          points.push(piece.points[forward ? j : piece.points.length - 1 - j]!);
        const neighbours: number[] = endpoints.get(end(edge ^ 1))!;
        edge = neighbours.find((i) => !used[i >> 1]);
      }
      const first = points[0]!,
        last = points.at(-1)!;
      const closed = Math.hypot(first.x - last.x, first.y - last.y) < 1e-6;
      if (closed) points.pop();
      result.push({ ...sections[start >> 1]!, id: 'weave-' + result.length, points, closed });
    }
  return result;
}

export function wovenTruchet(
  canvas: CanvasSettings,
  settings: Settings,
  passIds: string[],
  progress?: (v: number, s: string) => void
): PlotGeometry {
  const get = (key: string) => {
    const control = WOVEN_TRUCHET.controls.find((control) => control.key === key)!;
    const v = Number(settings[key]);
    return Number.isFinite(v) ? Math.max(control.min!, Math.min(control.max!, v)) : Number(control.default);
  };
  const size = get('tileSize'),
    seed = get('seed'),
    lines = Math.round(get('lineCount'));
  const bounds = drawableBounds(canvas.widthMm, canvas.heightMm, canvas.marginMm);
  const mx = settings.mirror === 'horizontal' || settings.mirror === 'both';
  const my = settings.mirror === 'vertical' || settings.mirror === 'both';
  const loops = !!settings.loopEdges;
  const count = (span: number, mirror: boolean) => {
    const step = mirror || loops ? 2 : 1;
    const available = span / size - (loops ? 1 + get('bandWidth') / 100 : 0);
    return Math.max(0, Math.floor(available / step) * step);
  };
  const cols = count(bounds.maxX - bounds.minX, mx),
    rows = count(bounds.maxY - bounds.minY, my);
  if (!cols || !rows)
    throw new Error('No tiles fit inside the margins. Reduce the tile size or turn off edge loops and symmetry.');
  const left = (canvas.widthMm - cols * size) / 2,
    top = (canvas.heightMm - rows * size) / 2;
  const density = get('density'),
    variation = get('variation');
  const width = (size * get('bandWidth')) / 100;
  const spacing = width / (lines - 1);
  const outer = (size + width) / 2;
  // Never let the knockout reach the seam of an adjacent tile.
  const clear = Math.min(outer + get('gap'), size * 0.999);
  const centres = Math.SQRT2 * size;
  const mode = settings.colourMode ?? 'single';
  const bends: Bend[] = [];
  const edges = new Map<number, number>();
  const root = (i: number) => {
    while (bends[i]!.parent !== i) {
      bends[i]!.parent = bends[bends[i]!.parent]!.parent;
      i = bends[i]!.parent;
    }
    return i;
  };
  if (cols * rows * lines > 120000) throw new Error('Choose larger tiles or fewer lines for this paper size.');
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const x = mx ? Math.min(col, cols - 1 - col) : col,
        y = my ? Math.min(row, rows - 1 - row) : row;
      const random = (salt: number) => tileRandom(seed, x, y, salt);
      if (!loops && random(0) > density) continue;
      const orientation = random(2) < variation ? random(1) > 0.5 : (x + y) % 2 === 0;
      const flip = (col !== x) !== (row !== y);
      const over = settings.weave === 'alternate' ? (x + y) % 2 === 0 : settings.weave === 'top' || random(3) > 0.5;
      for (let i = 0; i < 2; i++) {
        const quarter = (orientation !== flip ? 0 : 1) + i * 2;
        const u = col + Number(quarter === 1 || quarter === 2),
          v = row + i;
        const index = bends.length;
        bends.push({ x: u, y: v, quarter, top: (over !== (row !== y)) === (i === 0), tile: y * cols + x, parent: index });
        // Identify each ribbon by its two shared tile edges, including hidden spans.
        for (const slot of [2 * (v * (cols + 1) + col), 2 * (row * (cols + 1) + u) + 1]) {
          const other = edges.get(slot);
          if (other !== undefined) bends[root(index)]!.parent = root(other);
          else edges.set(slot, index);
        }
      }
    }
  if (loops && rows && cols) {
    const turn = (x: number, y: number, quarter: number, a: number, b: number) => {
      const first = edges.get(a)!,
        second = edges.get(b)!;
      bends[root(first)]!.parent = root(second);
      bends.push({ x, y, quarter, top: true, tile: bends[first]!.tile, parent: first, cap: true });
    };
    for (let x = 1; x < cols; x += 2) {
      const end = 2 * (rows * (cols + 1) + x);
      turn(x, 0, 2, 2 * x - 2, 2 * x);
      turn(x, rows, 0, end - 2, end);
    }
    for (let y = 1; y < rows; y += 2) {
      const a = 2 * (y * (cols + 1)) + 1,
        b = a + 2 * cols;
      turn(0, y, 1, a - 2 * (cols + 1), a);
      turn(cols, y, -1, b - 2 * (cols + 1), b);
    }
  }
  const sections: PlotPath[] = [];
  const inks = passIds.length ? passIds : ['pass-1'];
  const ribbons = new Map<number, number>();
  bends.forEach((bend, index) => {
    if (index % 64 === 0) progress?.((0.85 * index) / bends.length, 'Weaving curved bands');
    const ribbon = root(index);
    if (!ribbons.has(ribbon)) ribbons.set(ribbon, ribbons.size);
    const cx = left + bend.x * size,
      cy = top + bend.y * size;
    const start = (bend.quarter * Math.PI) / 2,
      mid = start + Math.PI / 4;
    for (let line = 0; line < lines; line++) {
      const r = outer - width + line * spacing;
      const lane = (bend.x + bend.y) % 2 ? line : lines - 1 - line;
      const ink =
        mode === 'lines'
          ? lane
          : mode === 'ribbons'
            ? ribbons.get(ribbon)!
            : mode === 'tiles'
              ? bend.tile
              : mode === 'depth'
                ? Number(!bend.top)
                : 0;
      const draw = (from: number, to: number) => {
        const steps = Math.max(2, Math.ceil((to - from) * Math.sqrt(r / 0.12)));
        const points = Array.from({ length: steps + 1 }, (_, i) => {
          const a = from + ((to - from) * i) / steps;
          return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
        });
        sections.push({ id: '', passId: inks[ink % inks.length]!, layerId: 'layer-1', preserveGaps: true, points });
      };
      // Intersect this lane with the outer rim of the foreground bend.
      // Analytical limits avoid tiny stray segments or white overpainting.
      if (!bend.top && settings.weave !== 'none' && r + clear > centres) {
        const half = Math.acos(Math.min(1, (centres * centres + r * r - clear * clear) / (2 * centres * r)));
        draw(start, mid - half);
        draw(mid + half, start + Math.PI / 2);
      } else draw(start, start + (bend.cap ? Math.PI : Math.PI / 2));
    }
  });
  progress?.(0.93, 'Joining continuous lines');
  return { generator: WOVEN_TRUCHET.id, generatedAt: new Date().toISOString(), paths: stitch(sections) };
}
