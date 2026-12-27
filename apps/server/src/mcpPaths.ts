import type { Point, PlotPath } from '@plotter/core';

type Contour = Pick<PlotPath, 'points' | 'closed'>;
const tau = 2 * Math.PI;
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Flatten in paper coordinates, retaining separate subpaths for pen lifts and holes.
export function svgContours(d: string, tolerance = 0.025): Contour[] {
  const tokens = d.match(/[a-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[^\s,]/gi) ?? [];
  const contours: Contour[] = [];
  let i = 0, count = 0, command = '', previous = '';
  let p: Point = { x: 0, y: 0 }, control = p;
  let current: Contour | undefined;
  function number() {
    const n = Number(tokens[i++]);
    if (!Number.isFinite(n) || Math.abs(n) > 100000) throw new Error('Invalid SVG path number.');
    return n;
  }
  function line(q: Point) {
    if (++count > 50000) throw new Error('SVG path too detailed.');
    if (!current) {
      current = { points: [p], closed: false };
      contours.push(current);
    }
    if (p.x !== q.x || p.y !== q.y) current.points.push(q);
    p = q;
  }
  function cubic(a: Point, b: Point, c: Point, end: Point, depth = 0) {
    // The control polygon bounds deviation from the chord, including reversals.
    const dx = end.x - a.x, dy = end.y - a.y;
    const distance = (q: Point) => {
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
    };
    if (depth >= 16 || Math.max(distance(b), distance(c)) <= tolerance) return line(end);
    const ab = midpoint(a, b), bc = midpoint(b, c), cd = midpoint(c, end);
    const left = midpoint(ab, bc), right = midpoint(bc, cd), middle = midpoint(left, right);
    cubic(a, ab, left, middle, depth + 1);
    cubic(middle, right, cd, end, depth + 1);
  }
  function arc(rx: number, ry: number, degrees: number, large: number, sweep: number, end: Point) {
    if (rx < 0 || ry < 0 || ![0, 1].includes(large) || ![0, 1].includes(sweep)) throw new Error('Invalid SVG arc.');
    if (!rx || !ry || (p.x === end.x && p.y === end.y)) return line(end);
    const cos = Math.cos(degrees * tau / 360), sin = Math.sin(degrees * tau / 360);
    const dx = (p.x - end.x) / 2, dy = (p.y - end.y) / 2;
    const x = cos * dx + sin * dy, y = cos * dy - sin * dx;
    const scale = Math.max(1, Math.hypot(x / rx, y / ry));
    rx *= scale; ry *= scale;
    const factor = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, 1 / ((x / rx) ** 2 + (y / ry) ** 2) - 1));
    const u = factor * rx * y / ry, v = -factor * ry * x / rx;
    const cx = (p.x + end.x) / 2 + cos * u - sin * v, cy = (p.y + end.y) / 2 + sin * u + cos * v;
    const start = Math.atan2((y - v) / ry, (x - u) / rx);
    let delta = Math.atan2((-y - v) / ry, (-x - u) / rx) - start;
    if (sweep && delta < 0) delta += tau;
    if (!sweep && delta > 0) delta -= tau;
    const steps = Math.ceil(Math.abs(delta) / (2 * Math.acos(1 - Math.min(0.05, tolerance / Math.max(rx, ry)))));
    if (!Number.isFinite(steps) || steps > 50000) throw new Error('Invalid or oversized SVG arc.');
    for (let step = 1; step < steps; step++) {
      const t = start + delta * step / steps;
      line({ x: cx + rx * cos * Math.cos(t) - ry * sin * Math.sin(t), y: cy + rx * sin * Math.cos(t) + ry * cos * Math.sin(t) });
    }
    line(end);
  }
  if (!/^[Mm]$/.test(tokens[0] ?? '')) throw new Error('Start SVG path data with M.');
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i]!)) command = tokens[i++]!;
    const op = command.toUpperCase(), relative = command !== op;
    const x = () => number() + (relative ? p.x : 0);
    const y = () => number() + (relative ? p.y : 0);
    const point = () => ({ x: x(), y: y() });
    const reflected = { x: 2 * p.x - control.x, y: 2 * p.y - control.y };
    switch (op) {
      case 'M':
        p = point();
        current = undefined;
        command = relative ? 'l' : 'L';
        break;
      case 'L': line(point()); break;
      case 'H': line({ x: x(), y: p.y }); break;
      case 'V': line({ x: p.x, y: y() }); break;
      case 'C': case 'S': {
        const first = op === 'C' ? point() : ['C', 'S'].includes(previous) ? reflected : p;
        control = point();
        cubic(p, first, control, point());
        break;
      }
      case 'Q': case 'T': {
        control = op === 'Q' ? point() : ['Q', 'T'].includes(previous) ? reflected : p;
        const end = point();
        const toward = (q: Point) => ({ x: (q.x + 2 * control.x) / 3, y: (q.y + 2 * control.y) / 3 });
        cubic(p, toward(p), toward(end), end);
        break;
      }
      case 'A': arc(number(), number(), number(), number(), number(), point()); break;
      case 'Z':
        if (!current) throw new Error('Empty SVG contour.');
        current.closed = true;
        p = current.points[0]!;
        current = undefined;
        command = '';
        break;
      default: throw new Error('Invalid SVG path command.');
    }
    previous = op;
  }
  if (!contours.length || contours.some(path => path.points.length < 2)) throw new Error('Empty SVG path.');
  return contours;
}

export type Fill = 'solid' | 'hatch' | 'crosshatch' | 'none';
export type Style = { fill?: Fill; spacingMm?: number; angle?: number; outline?: boolean; outlinePassId?: string };

// Intersect all subpaths together using the even-odd rule. Inset both ends for round pen caps.
export function fillContours(contours: Contour[], style: Style, width: number, allowEmpty = false, budget?: { remaining: number }): Point[][] {
  if (contours.some(c => !c.closed || c.points.length < 3)) throw new Error('Use closed shapes or close each SVG subpath with Z to fill.');
  const spacing = style.spacingMm ?? (style.fill === 'solid' ? width * 0.85 : Math.max(width, 1.2));
  if (!Number.isFinite(spacing) || spacing <= 0) throw new Error('Invalid pen width.');
  const lines: Point[][] = [];
  let work = 0;
  for (const offset of style.fill === 'crosshatch' ? [0, 90] : [0]) {
    const radians = ((style.angle ?? 0) + offset) * tau / 360;
    const c = Math.cos(radians), s = Math.sin(radians);
    const rows = new Map<number, number[]>();
    for (const contour of contours) {
      const rotated = contour.points.map(({ x, y }) => ({ x: c * x + s * y, y: c * y - s * x }));
      let a = rotated.at(-1)!;
      for (const b of rotated) {
        const low = Math.ceil(Math.min(a.y, b.y) / spacing - 0.5);
        const high = Math.ceil(Math.max(a.y, b.y) / spacing - 0.5);
        if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || (work += high - low) > 150000) throw new Error('Fill too dense. Increase spacing.');
        if (budget && (budget.remaining -= high - low) < 0) throw new Error('Too many fill intersections. Reduce repeats or increase spacing.');
        for (let row = low; row < high; row++) {
          const xs = rows.get(row) ?? [];
          xs.push(a.x + ((row + 0.5) * spacing - a.y) * (b.x - a.x) / (b.y - a.y));
          rows.set(row, xs);
        }
        a = b;
      }
    }
    for (const [row, xs] of rows) {
      const y = (row + 0.5) * spacing;
      const point = (x: number) => ({ x: x * c - y * s, y: x * s + y * c });
      xs.sort((a, b) => a - b);
      for (let j = 1; j < xs.length; j += 2) {
        const start = xs[j - 1]! + width / 2, end = xs[j]! - width / 2;
        if (end > start) lines.push([point(start), point(end)]);
      }
    }
  }
  if (!lines.length && !allowEmpty) throw new Error('No fill fits. Reduce pen width or spacing.');
  return lines;
}
