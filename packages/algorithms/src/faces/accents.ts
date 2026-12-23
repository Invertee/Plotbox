import type { Point } from '@plotter/core';
import type { Stroke, Pen } from './ink';
import { solidInk } from '../isometricInk';

// Most hats share the head silhouette. Close just the crown against its
// lowest connecting seam before the ears and chin are added to that path.
export function hatRegion(top: Pen, edge: Stroke) {
  // A seam may meet a curve between two of its sampled points.
  const index = (p: Point) => {
    const exact = edge.points.findIndex((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1.1);
    if (exact >= 0) return exact;
    for (let i = 1; i < edge.points.length; i++) {
      const a = edge.points[i - 1]!,
        b = edge.points[i]!;
      const x = b.x - a.x,
        y = b.y - a.y;
      const t = ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y);
      if (t > 0 && t < 1 && Math.hypot(a.x + x * t - p.x, a.y + y * t - p.y) < 1.5) return t < 0.5 ? i - 1 : i;
    }
    return -1;
  };
  let brim: Point[] | undefined;
  let lowest = -Infinity;
  for (const stroke of top.strokes) {
    if (stroke === edge || stroke.closed) continue;
    const a = stroke.points[0]!,
      b = stroke.points.at(-1)!;
    if (b.x - a.x < 24 || a.y + b.y <= lowest) continue;
    const start = index(a),
      end = index(b);
    if (start < 0 || end <= start) continue;
    lowest = a.y + b.y;
    brim = [...edge.points.slice(start, end + 1), ...stroke.points.slice(1, -1).reverse()];
  }
  // Floating hats and ornaments already have a closed contour. Leave
  // internal details (such as spots or buttons) to the black line pass.
  const peak = Math.min(...edge.points.map((p) => p.y));
  for (const stroke of top.strokes) {
    if (stroke.closed && (!brim || stroke.points.some((p) => p.y < peak))) stroke.accent = 'hat';
  }
  if (brim) {
    const region = top.path(0, 0);
    region.points.splice(0, 1, ...brim);
    region.close();
    region.fillOnly = true;
    region.accent = 'hat';
  }
}

export function faceInk(stroke: Stroke, points: Point[], width: number, nib: number, glasses: boolean) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  if (stroke.accent === 'frame') {
    // A ring keeps the eye colour clear of the spectacle ink. The doubled
    // bridge between the two loops cancels in the even–odd scanline fill.
    const inner = points.map((p) => ({ x: cx + (p.x - cx) * 0.72, y: cy + (p.y - cy) * 0.72 }));
    points = [...points, points[0]!, ...inner, inner[0]!];
  } else if (!stroke.closed && stroke.accent !== 'hat') {
    // Closed eyelids and little ink dots have no enclosing outline.
    const radius = width * (stroke.accent === 'eye' ? (glasses ? 0.052 : 0.082) : 0.063);
    points = Array.from({ length: 24 }, (_, i) => ({
      x: cx + radius * Math.cos((i * Math.PI) / 12),
      y: cy + radius * Math.sin((i * Math.PI) / 12),
    }));
  }
  return solidInk({ id: 'accent', closed: true, points }, Math.max(0.05, nib));
}
