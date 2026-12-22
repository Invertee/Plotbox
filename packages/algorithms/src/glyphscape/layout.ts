import { city, industry } from './city';
import { nature, beach } from './outdoors';
import { people, circus, abstract } from './characters';
import { clamp, stream, type Glyph, type Random, type XY } from './drawing';

export const themes = { city, beach, nature, people, circus, industry, abstract };
export const themeNames = Object.keys(themes) as (keyof typeof themes)[];
export type Settings = Record<string, number | boolean | string>;
export type Pin = { name: string; x: number; y: number; scale: number };
export const catalogue = new Map(
  Object.values(themes)
    .flat()
    .map((glyph) => [glyph.name, glyph])
);

export function readPins(settings: Settings): Pin[] {
  try {
    const items: unknown = JSON.parse(String(settings.pins ?? '[]'));
    if (!Array.isArray(items)) return [];
    return items.filter((p) => p && catalogue.has(p.name) && [p.x, p.y, p.scale].every(Number.isFinite)).slice(0, 64);
  } catch {
    return [];
  }
}

type Placement = { x: number; y: number; w: number; h: number; glyph: Glyph; key: number };
type Cluster = { x: number; y: number; theme: Glyph[]; neighbours: Placement[] };

export class Grid {
  // Unoccupied cells, illustrated footprints and routed paths use separate values.
  private cells: Uint8Array;
  filled = 0;
  placements: Placement[] = [];

  constructor(
    readonly cols: number,
    readonly rows: number
  ) {
    this.cells = new Uint8Array(cols * rows);
  }

  cell(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return -1;
    return this.cells[y * this.cols + x]!;
  }

  claim(x: number, y: number, kind: 1 | 2) {
    this.cells[y * this.cols + x] = kind;
    this.filled++;
  }

  private fits(x: number, y: number, w: number, h: number) {
    if (x < 0 || y < 0 || x + w > this.cols || y + h > this.rows) return false;
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) if (this.cell(i, j)) return false;
    }
    return true;
  }

  place(glyph: Glyph, cx: number, cy: number, scale: number, key: number, pinned = false) {
    const w = Math.max(2, Math.round(glyph.w * scale));
    const h = Math.max(2, Math.round(glyph.h * scale));
    const left = clamp(Math.round(cx - w / 2), 0, this.cols - w);
    const top = clamp(Math.round(cy - h / 2), 0, this.rows - h);
    // Resolve pin collisions by searching successive rings around the requested position.
    for (let radius = 0; radius <= (pinned ? Math.max(this.cols, this.rows) : 0); radius++) {
      for (let j = -radius; j <= radius; j++) {
        for (let i = -radius; i <= radius; i += Math.abs(j) === radius ? 1 : 2 * radius) {
          const x = left + i,
            y = top + j;
          if (!this.fits(x, y, w, h)) continue;
          for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) this.claim(u, v, 1);
          this.placements.push({ x, y, w, h, glyph, key });
          return true;
        }
      }
    }
    return false;
  }
}

export function populate(grid: Grid, settings: Settings, seed: number, coverage: number, spread: number, variation: number) {
  const random = stream(seed, 2);
  const { cols, rows } = grid;
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;
  for (const [index, pin] of readPins(settings).entries()) {
    const glyph = catalogue.get(pin.name)!;
    if (!grid.place(glyph, pin.x * cols, pin.y * rows, clamp(pin.scale, 1, 3), -index - 1, true)) {
      throw new Error(`No room for ${glyph.name}. Reduce the pinned size or grid spacing.`);
    }
  }
  const enabled = themeNames.filter((key) => settings[key] === true).map((key) => themes[key]);
  if (!enabled.length) return;
  const target = cols * rows * coverage;
  const clusters: Cluster[] = [];
  const count = Math.max(enabled.length, Math.ceil(target / 130));
  const bands = settings.layout === 'river';
  const phase = random() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const y = (i + random()) / count;
    const x = bands ? 0.5 + 0.3 * Math.sin(y * 8 + phase) : 0.06 + random() * 0.88;
    clusters.push({ x: x * cols, y: y * rows, theme: enabled[i % enabled.length]!, neighbours: [] });
  }
  const scatter = settings.layout === 'scatter';
  const radius = Math.sqrt(target / count) * 0.48 + 2;
  for (let i = 0; grid.filled < target && i < Math.max(80, target * 2); i++) {
    const cluster = clusters[i % count]!;
    const glyph = pick(cluster.theme);
    const wide = scatter || i > target;
    const offset = () => (random() + random() - 1) * radius * (1 + spread * 1.5);
    const scale = 1 + (random() ** 3 * 1.4 - 0.21) * variation;
    let cx = wide ? random() * cols : cluster.x + offset();
    let cy = wide ? random() * rows : cluster.y + offset();
    if (!wide && cluster.neighbours.length && random() > spread) {
      // Grow a street from the side of an existing facade. Stagger the rooflines.
      const near = pick(cluster.neighbours);
      const w = Math.max(2, Math.round(glyph.w * scale)),
        h = Math.max(2, Math.round(glyph.h * scale));
      const positive = random() > 0.5;
      const gap = random() < 0.22 ? 1 : 0;
      if (random() < 0.68) {
        cx = near.x + (positive ? near.w + w / 2 + gap : -w / 2 - gap);
        cy = near.y + near.h - h / 2 + Math.round(random() * 4 - 2);
      } else {
        cy = near.y + (positive ? near.h + h / 2 + gap : -h / 2 - gap);
        cx = near.x + near.w / 2 + Math.round(random() * 4 - 2);
      }
    }
    if (grid.place(glyph, cx, cy, scale, i)) cluster.neighbours.push(grid.placements.at(-1)!);
  }
}

const directions: XY[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
export type Route = { cells: XY[]; fromGlyph: boolean; toGlyph: boolean };

// Grow in both directions. Long runs claim the clear corridors first. Later walks
// follow the vacant channels between earlier strokes without crossing them.
export function routes(grid: Grid, random: Random, length: number, turns: number): Route[] {
  const { cols, rows } = grid;
  const starts = Array.from({ length: cols * rows }, (_, i) => i);
  for (let i = starts.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [starts[i], starts[j]] = [starts[j]!, starts[i]!];
  }
  function grow(x: number, y: number, heading: number, budget: number) {
    const points: XY[] = [];
    for (let i = 0; i < budget; i++) {
      const [dx, dy] = directions[heading]!;
      if (grid.cell(x + dx, y + dy) === 1 && (i > 0 || grid.cell(x - dx, y - dy) === 0)) {
        break;
      }
      const side = random() < 0.5 ? 1 : 3;
      const options = random() < turns ? [side, 0, 4 - side] : [0, side, 4 - side];
      let moved = false;
      for (const turn of options) {
        const next = (heading + turn) % 4;
        const [sx, sy] = directions[next]!;
        if (grid.cell(x + sx, y + sy) !== 0) continue;
        heading = next;
        x += sx;
        y += sy;
        grid.claim(x, y, 2);
        points.push([x, y]);
        moved = true;
        break;
      }
      if (!moved) break;
    }
    return points;
  }

  const result: Route[] = [];
  for (const index of starts) {
    const x = index % cols,
      y = Math.floor(index / cols);
    if (grid.cell(x, y)) continue;
    grid.claim(x, y, 2);
    const heading = Math.floor(random() * 4);
    const budget = Math.ceil(length * (0.3 + random() * 1.4));
    const front = grow(x, y, heading, Math.ceil(budget * 0.6));
    const back = grow(x, y, (heading + 2) % 4, budget - front.length);
    const cells: XY[] = [...back.reverse(), [x, y], ...front];
    const facesGlyph = (end: XY, other?: XY) => !!other && grid.cell(2 * end[0] - other[0], 2 * end[1] - other[1]) === 1;
    result.push({ cells, fromGlyph: facesGlyph(cells[0]!, cells[1]), toGlyph: facesGlyph(cells.at(-1)!, cells.at(-2)) });
  }
  return result;
}
