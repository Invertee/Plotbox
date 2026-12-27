import type { Point } from '@plotter/core';
import { clipLine, type Bounds } from '@plotter/geometry';

type Mask = Bounds & { rings: Point[][] };
type Span = [number, number];
const same = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-7;

// Walk the scene from front to back. Each opaque object removes the intervals
// it covers from strokes behind it, independent of the machine's pass order.
export class Visibility {
  private masks: Mask[] = [];
  private work = 0;
  constructor(private bounds: Bounds) {}

  cover(rings: Point[][]) {
    const mask: Mask = { rings, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const ring of rings) for (const p of ring) {
      mask.minX = Math.min(mask.minX, p.x);
      mask.maxX = Math.max(mask.maxX, p.x);
      mask.minY = Math.min(mask.minY, p.y);
      mask.maxY = Math.max(mask.maxY, p.y);
    }
    this.masks.push(mask);
  }

  private visible(a: Point, b: Point) {
    const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
    const spans: Span[] = [];
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    for (const mask of this.masks) {
      if (++this.work > 40000000) throw new Error('Too many overlaps. Simplify the scene or use data-overlay for textures.');
      if (mask.minX > maxX || mask.maxX < minX || mask.minY > maxY || mask.maxY < minY) continue;
      // Signed distance to the infinite stroke line, then projection onto it.
      // Pair crossings across all rings to preserve even-odd cutouts.
      const hits: number[] = [];
      for (const ring of mask.rings) {
        this.work += ring.length;
        let p = ring.at(-1)!;
        let h = (p.x - a.x) * dy - (p.y - a.y) * dx;
        for (const q of ring) {
          const k = (q.x - a.x) * dy - (q.y - a.y) * dx;
          if ((h > 0) !== (k > 0)) {
            const t = h / (h - k);
            hits.push(((p.x - a.x + t * (q.x - p.x)) * dx + (p.y - a.y + t * (q.y - p.y)) * dy) / length2);
          }
          p = q;
          h = k;
        }
      }
      hits.sort((u, v) => u - v);
      for (let i = 1; i < hits.length; i += 2) {
        const start = Math.max(0, hits[i - 1]!), end = Math.min(1, hits[i]!);
        if (start === 0 && end === 1) return [];
        if (end > start) spans.push([start, end]);
      }
    }
    if (!spans.length) return [[a, b] as [Point, Point]];
    spans.sort((u, v) => u[0] - v[0]);
    const at = (t: number) => ({ x: a.x + t * dx, y: a.y + t * dy });
    const result: [Point, Point][] = [];
    let cursor = 0;
    for (const [start, end] of spans) {
      if (start > cursor) result.push([at(cursor), at(start)]);
      cursor = Math.max(cursor, end);
    }
    if (cursor < 1) result.push([at(cursor), b]);
    return result;
  }

  *strokes(points: Point[], closed = false) {
    let run: Point[] = [];
    const { minX, minY, maxX, maxY } = this.bounds;
    // Keep interpolated endpoints inside the editor's strict margin checks.
    const bounded = (p: Point) => ({
      x: Math.max(minX, Math.min(maxX, p.x)), y: Math.max(minY, Math.min(maxY, p.y)),
    });
    for (let i = 1; i < points.length + Number(closed); i++) {
      const clipped = clipLine(points[i - 1]!, points[i % points.length]!, this.bounds);
      if (!clipped || same(...clipped)) continue;
      for (const [a, b] of this.visible(...clipped)) {
        if (same(a, b)) continue;
        if (run.length && !same(run.at(-1)!, a)) {
          yield run;
          run = [];
        }
        if (!run.length) run.push(bounded(a));
        run.push(bounded(b));
      }
    }
    if (run.length) yield run;
  }
}
