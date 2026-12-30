import type { PlotPath, Point, ProjectState } from '@plotter/core';
import { applyPlotBorder, BORDER_LAYER_ID } from './borders';
import { handDrawnGeometry } from './handDrawn';

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mix = (a: Point, b: Point, t: number) => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });

// Work inside pairs of neighbouring scanlines. Never connect across a missing
// row or to a distant endpoint on the other side of a cutout.
function loopFills(paths: PlotPath[], width: number, budget: { remaining: number; limited: boolean }) {
  if (!(width > 0) || !Number.isFinite(width)) return paths;
  const groups = new Map<string, PlotPath[]>();
  for (const p of paths) {
    if (p.closed || p.points.length !== 2 || p.fillGroup === null) continue;
    const group = p.fillGroup ?? p.channel ?? 'legacy';
    if (distance(p.points[0]!, p.points[1]!) < 4 * width) continue;
    const [a, b] = p.points as [Point, Point];
    // Legacy generators sometimes reverse every other stroke.
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const direction = [Math.round(Math.cos(2 * angle) * 1e5), Math.round(Math.sin(2 * angle) * 1e5)];
    const key = JSON.stringify([p.layerId, group, direction]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(p);
  }
  const replacements = new Map<PlotPath, PlotPath | null>();
  for (const group of groups.values()) {
    if (group.length < 3) continue;
    const [a, b] = group[0]!.points as [Point, Point];
    const length = distance(a, b), c = (b.x - a.x) / length, s = (b.y - a.y) / length;
    const rows = group.map(path => {
      let [left, right] = path.points as [Point, Point];
      if ((right.x - left.x) * c + (right.y - left.y) * s < 0) [left, right] = [right, left];
      return { path, left, right, y: c * left.y - s * left.x, x: c * left.x + s * left.y };
    }).sort((u, v) => u.y - v.y || u.x - v.x);
    const firstAt = (y: number) => {
      let low = 0, high = rows.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (rows[mid]!.y < y) low = mid + 1;
        else high = mid;
      }
      return low;
    };
    let previous: PlotPath | undefined;
    let reverse = false;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      if (replacements.has(row.path)) continue;
      let j = firstAt(row.y + width * 0.5);
      for (; j < rows.length; j++) {
        const next = rows[j]!, gap = next.y - row.y;
        if (gap > width * 1.01) break;
        if (gap < width * 0.5 || replacements.has(next.path) ||
            distance(row.left, next.left) > width * 1.6 || distance(row.right, next.right) > width * 1.6) continue;
        // Older projects have no fill tags. Require a third dense row
        // before treating parallel artwork as a solid fill.
        if (row.path.fillGroup === undefined && ![row.y - gap, next.y + gap].some(y => {
          for (let k = firstAt(y - gap * 0.05); k < rows.length && rows[k]!.y <= y + gap * 0.05; k++) {
            const other = rows[k]!;
            if (distance(row.left, other.left) < width * 4 && distance(row.right, other.right) < width * 4) return true;
          }
          return false;
        })) continue;
        const len = Math.max(distance(row.left, row.right), distance(next.left, next.right));
        const turns = Math.ceil((len - width) / (width * 0.95));
        if (turns * 10 + 3 > budget.remaining) {
          budget.limited = true;
          break;
        }
        budget.remaining -= turns * 10 + 3;
        const start = reverse ? row.right : row.left;
        const end = reverse ? next.left : next.right;
        if (!previous || distance(previous.points.at(-1)!, start) > width * 1.05) {
          previous = { ...row.path, preserveGaps: true, points: [] };
          replacements.set(row.path, previous);
        } else replacements.set(row.path, null);
        replacements.set(next.path, null);
        previous.points.push(start);
        for (let k = 0; k <= turns * 10; k++) {
          const angle = k * Math.PI / 5;
          const across = (1 - Math.cos(angle)) / 2;
          const along = (width * 0.5 + (len - width) * k / (turns * 10) + width * 0.5 * Math.sin(angle)) / len;
          previous.points.push(mix(mix(row.left, next.left, across), mix(row.right, next.right, across), reverse ? 1 - along : along));
        }
        previous.points.push(end);
        reverse = !reverse;
        break;
      }
    }
  }
  return paths.flatMap(p => replacements.has(p) ? replacements.get(p) ?? [] : p);
}

type Stroke = { a: Point; b: Point; radius: number; colour: string };
type Interval = [number, number];

// Intersect a lower centreline with the round-ended footprint of an upper
// segment expanded by the lower nib radius. Coordinates are in mm along AB.
function covered(a: Point, c: number, s: number, length: number, stroke: Stroke, radius: number, cuts: Interval[]) {
  const r = radius + stroke.radius;
  const x = (stroke.a.x - a.x) * c + (stroke.a.y - a.y) * s;
  const y = (stroke.a.y - a.y) * c - (stroke.a.x - a.x) * s;
  const u = (stroke.b.x - a.x) * c + (stroke.b.y - a.y) * s;
  const v = (stroke.b.y - a.y) * c - (stroke.b.x - a.x) * s;
  if (Math.min(y, v) >= r || Math.max(y, v) <= -r || Math.min(x, u) >= length + r || Math.max(x, u) <= -r) return;
  let lo = Infinity, hi = -Infinity;
  function cap(px: number, py: number) {
    if (Math.abs(py) > r) return;
    const d = Math.sqrt(r * r - py * py);
    lo = Math.min(lo, px - d);
    hi = Math.max(hi, px + d);
  }
  cap(x, y);
  cap(u, v);
  const dx = u - x, dy = v - y;
  if (dy) {
    const scale = r / Math.hypot(dx, dy);
    for (const side of [-scale, scale]) {
      const t = -(y + side * dx) / dy;
      if (t < 0 || t > 1) continue;
      const hit = x - side * dy + t * dx;
      lo = Math.min(lo, hit);
      hi = Math.max(hi, hit);
    }
  }
  if (Math.min(length, hi) > Math.max(0, lo)) cuts.push([Math.max(0, lo), Math.min(length, hi)]);
}

function segments(path: PlotPath, visit: (a: Point, b: Point) => void) {
  const p = path.points;
  for (let i = 1; i < p.length + Number(!!path.closed); i++) visit(p[i - 1]!, p[i % p.length]!);
}

class InkMask {
  private grid = new Map<string, Stroke[]>();
  constructor(private size: number) {}

  private cells(a: Point, b: Point, padding: number, visit: (key: string) => void) {
    const len = distance(a, b);
    if (!Number.isFinite(len)) return;
    // Bounding boxes of cell-sized pieces cover even brief diagonal crossings.
    const count = Math.max(1, Math.ceil(len / this.size));
    let start = a;
    for (let i = 1; i <= count; i++) {
      const end = i === count ? b : mix(a, b, i / count);
      const lastX = Math.floor((Math.max(start.x, end.x) + padding) / this.size);
      const lastY = Math.floor((Math.max(start.y, end.y) + padding) / this.size);
      for (let x = Math.floor((Math.min(start.x, end.x) - padding) / this.size); x <= lastX; x++)
        for (let y = Math.floor((Math.min(start.y, end.y) - padding) / this.size); y <= lastY; y++) visit(x + ',' + y);
      start = end;
    }
  }

  add(path: PlotPath, radius: number, colour: string) {
    segments(path, (a, b) => {
      const stroke = { a, b, radius, colour };
      this.cells(a, b, 0, key => {
        const list = this.grid.get(key) ?? [];
        if (list.at(-1) !== stroke) list.push(stroke);
        this.grid.set(key, list);
      });
    });
  }

  clip(path: PlotPath, radius: number, colour: string): PlotPath[] {
    if (!this.grid.size) return [path];
    const parts: PlotPath[] = [];
    let run: Point[] = [], changed = false;
    const flush = () => {
      if (run.length > 1) parts.push({ ...path, id: path.id + '-cut-' + parts.length, points: run, closed: false, preserveGaps: true });
      run = [];
    };
    segments(path, (a, b) => {
      const len = distance(a, b);
      if (!len) return;
      const c = (b.x - a.x) / len, s = (b.y - a.y) / len;
      const cuts: Interval[] = [];
      const seen = new Set<Stroke>();
      this.cells(a, b, this.size, key => {
        for (const stroke of this.grid.get(key) ?? []) {
          if (stroke.colour === colour || seen.has(stroke)) continue;
          seen.add(stroke);
          covered(a, c, s, len, stroke, radius, cuts);
        }
      });
      let cursor = 0;
      const draw = (to: number) => {
        if (to - cursor < 1e-6) return;
        if (!run.length) run.push(mix(a, b, cursor / len));
        run.push(mix(a, b, to / len));
      };
      for (const [start, end] of cuts.sort((l, r) => l[0] - r[0])) {
        changed = true;
        draw(start);
        flush();
        cursor = Math.max(cursor, end);
      }
      draw(len);
    });
    flush();
    return changed ? parts : [path];
  }
}

// G-code runs merged passes at the position of their enabled owner.
export function plotOrder(passes: ProjectState['passes']) {
  const merged = new Set(passes.filter(p => p.separatePenId).map(p => p.penId));
  if (!merged.size) return passes;
  const positions = new Map(passes.map((pass, index) => [pass.id, index]));
  for (const id of merged) {
    const members = passes.filter(p => p.enabled && p.penId === id);
    const owner = members.find(p => !p.separatePenId) ?? members[0];
    if (owner) for (const p of members) positions.set(p.id, passes.indexOf(owner));
  }
  return [...passes].sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
}

export function mcpOutput(state: ProjectState) {
  const { passes, pens, geometry, canvas, border, gcode } = state;
  const tools = new Map(pens.map(p => [p.id, p]));
  const penIds = new Set(passes.filter(p => (tools.get(p.penId)?.mediaType ?? 'pen') === 'pen').map(p => p.id));
  // Bound preview and G-code expansion on large sheets with very fine nibs.
  const budget = { remaining: 2000000, limited: false };
  const paths = passes.flatMap(pass => {
    const source = geometry.paths.filter(p => p.passId === pass.id);
    const pen = tools.get(pass.penId);
    return pass.enabled && pass.loopFill && pen && penIds.has(pass.id) ? loopFills(source, pen.widthMm, budget) : source;
  });
  const output = applyPlotBorder(handDrawnGeometry({ ...geometry, paths }, canvas, gcode.handDrawn, penIds), canvas, border);
  const visible = new Set([BORDER_LAYER_ID, ...state.layers.filter(l => l.visible).map(l => l.id)]);
  const mask = state.avoidInkOverlap && new InkMask(Math.max(1, ...pens.map(p => p.widthMm)));
  const ordered = plotOrder(passes);
  const first = ordered.find(p => p.enabled && penIds.has(p.id));
  const groups = [...ordered].reverse().map(pass => {
    const source = output.paths.filter(p => p.passId === pass.id);
    const pen = tools.get(pass.penId);
    if (!mask || !pass.enabled || !pen || !penIds.has(pass.id)) return source;
    const colour = pen.color.toLowerCase(), radius = pen.widthMm / 2;
    const result = source.flatMap(p => visible.has(p.layerId) ? mask.clip(p, radius, colour) : [p]);
    if (pass !== first) for (const p of result) if (visible.has(p.layerId)) mask.add(p, radius, colour);
    return result;
  });
  return { ...output, paths: groups.reverse().flat(), loopLimitReached: budget.limited };
}
