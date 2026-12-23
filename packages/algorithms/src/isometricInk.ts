import type { Point, SourcePath } from '@plotter/core';

// Follow the longest edge so a narrow strip gets one continuous pass along
// its centre. Convex faces can be filled in a single trip. Concave faces need
// independent runs to avoid crossing a recess with the pen down.
export function solidInk(source: SourcePath, nib: number): Point[][] {
  const { points } = source;
  if (!source.closed || points.length < 3) return [];
  let length = 0,
    dx = 1,
    dy = 0,
    positive = false,
    negative = false;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!,
      b = points[(i + 1) % points.length]!,
      c = points[(i + 2) % points.length]!;
    const x = b.x - a.x,
      y = b.y - a.y;
    const cross = x * (c.y - b.y) - y * (c.x - b.x);
    positive ||= cross > 1e-8;
    negative ||= cross < -1e-8;
    const edge = Math.hypot(x, y);
    if (edge > length) {
      length = edge;
      dx = x / edge;
      dy = y / edge;
    }
  }
  if (!positive && !negative) return [];
  const plane = points.map((p) => ({ x: dx * p.x + dy * p.y, y: dx * p.y - dy * p.x }));
  const restore = (x: number, y: number) => ({ x: x * dx - y * dy, y: x * dy + y * dx });
  const low = Math.min(...plane.map((p) => p.y)),
    high = Math.max(...plane.map((p) => p.y));
  const rows = Math.max(1, Math.ceil((high - low) / (0.86 * nib)));
  const runs: Point[][] = [];
  const convex = !(positive && negative);
  for (let row = 0; row < rows; row++) {
    const y = low + ((high - low) * (row + 0.5)) / rows;
    const cuts: number[] = [];
    for (let i = 0; i < plane.length; i++) {
      const a = plane[i]!,
        b = plane[(i + 1) % plane.length]!;
      if (a.y > y !== b.y > y) cuts.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const a = cuts[i]!,
        b = cuts[i + 1]!;
      if (b - a < 0.04) continue;
      const inset = Math.min(nib * 0.38, (b - a) * 0.32);
      const pair = [restore(a + inset, y), restore(b - inset, y)];
      if (row % 2) pair.reverse();
      if (convex && runs.length) runs[0]!.push(...pair);
      else runs.push(pair);
    }
  }
  return runs;
}

// A gel nib extends past the end of its centreline. Pull newly clipped ends
// back from windows and other masks, including cuts across a return bend.
export function trimInk(points: Point[], original: Point[], nib: number) {
  const line = points.slice();
  const trim = (end: Point) => {
    const tip = line.at(-1);
    if (!tip || Math.hypot(tip.x - end.x, tip.y - end.y) < 1e-7) return;
    let remaining = nib * 0.48;
    while (line.length > 1) {
      const a = line.pop()!,
        b = line.at(-1)!;
      const len = Math.hypot(a.x - b.x, a.y - b.y);
      if (len > remaining + 0.03) {
        line.push({ x: a.x + ((b.x - a.x) * remaining) / len, y: a.y + ((b.y - a.y) * remaining) / len });
        break;
      }
      remaining -= len;
      if (remaining <= 0) break;
    }
  };
  trim(original.at(-1)!);
  line.reverse();
  trim(original[0]!);
  return line.reverse();
}

// All passes share a slowly wandering, continuous field in paper coordinates.
// Coincident corners, cutouts and their outlines move together, even when the
// plotter draws them in a different order.
export function sketchStroke(amount: number, seed: number) {
  const phase = seed * 2.39996;
  const shift = (x: number, y: number) =>
    amount *
    0.001 *
    (1.45 * Math.sin(0.63 * x + 0.47 * y + phase) +
      0.74 * Math.sin(1.17 * y - 1.5 * x + phase * 2) +
      0.32 * Math.sin(x * 3.4 + y * 2.8 + phase * 3));
  const move = (x: number, y: number): Point => ({ x: x + shift(x, y), y: y + shift(y + 3.8, -x) });
  return (points: Point[], closed: boolean) => {
    const drawn: Point[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!,
        b = points[(i + 1) % points.length]!;
      drawn.push(move(a.x, a.y));
      if (!closed && i === points.length - 1) break;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const steps = Math.ceil(Math.hypot(dx, dy) / 0.85);
      for (let j = 1; j < steps; j++) drawn.push(move(a.x + (dx * j) / steps, a.y + (dy * j) / steps));
    }
    return drawn;
  };
}
