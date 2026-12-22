import { BITMAP_FONT } from './bitmapFont';
import type { BorderSettings, CanvasSettings, PlotGeometry, PlotPath, Point } from '@plotter/core';

const BORDER_LAYER_ID = 'plot-border';
const EPSILON = 1e-7;

type Rect = { left: number; top: number; right: number; bottom: number };

function pointAt(a: Point, b: Point, t: number): Point {
  const point: Point = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  if (a.pressure !== undefined || b.pressure !== undefined) point.pressure = (a.pressure ?? 0) + ((b.pressure ?? 0) - (a.pressure ?? 0)) * t;
  return point;
}

function inWhitespaceBand(point: Point, outer: Rect, inner: Rect): boolean {
  const inOuter = point.x >= outer.left - EPSILON && point.x <= outer.right + EPSILON && point.y >= outer.top - EPSILON && point.y <= outer.bottom + EPSILON;
  const inInner = point.x > inner.left + EPSILON && point.x < inner.right - EPSILON && point.y > inner.top + EPSILON && point.y < inner.bottom - EPSILON;
  return inOuter && !inInner;
}

function segmentCuts(a: Point, b: Point, outer: Rect, inner: Rect): number[] {
  const cuts = [0, 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) > EPSILON) for (const x of [outer.left, outer.right, inner.left, inner.right]) {
    const t = (x - a.x) / dx;
    if (t > EPSILON && t < 1 - EPSILON) cuts.push(t);
  }
  if (Math.abs(dy) > EPSILON) for (const y of [outer.top, outer.bottom, inner.top, inner.bottom]) {
    const t = (y - a.y) / dy;
    if (t > EPSILON && t < 1 - EPSILON) cuts.push(t);
  }
  return [...new Set(cuts.map(value => Math.round(value * 1e9) / 1e9))].sort((aValue, bValue) => aValue - bValue);
}

function knockOutPath(path: PlotPath, outer: Rect, inner: Rect): PlotPath[] {
  const points = path.closed ? [...path.points, path.points[0]!] : path.points;
  const pieces: Point[][] = [];
  let active: Point[] = [];
  const flush = () => {
    if (active.length > 1) pieces.push(active);
    active = [];
  };
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1]!;
    const end = points[index]!;
    const cuts = segmentCuts(start, end, outer, inner);
    for (let cutIndex = 1; cutIndex < cuts.length; cutIndex += 1) {
      const from = pointAt(start, end, cuts[cutIndex - 1]!);
      const to = pointAt(start, end, cuts[cutIndex]!);
      const midpoint = pointAt(from, to, 0.5);
      if (inWhitespaceBand(midpoint, outer, inner)) { flush(); continue; }
      if (!active.length) active.push(from);
      else if (Math.hypot(active[active.length - 1]!.x - from.x, active[active.length - 1]!.y - from.y) > EPSILON) active.push(from);
      active.push(to);
    }
  }
  flush();
  return pieces.map((piece, index) => ({ ...path, id: `${path.id}-border-mask-${index}`, points: piece, closed: false, preserveGaps: true }));
}

function rectanglePerimeter(rect: Rect, step: number): Array<{ point: Point; distance: number }> {
  const width = Math.max(0, rect.right - rect.left);
  const height = Math.max(0, rect.bottom - rect.top);
  const perimeter = 2 * (width + height);
  const count = Math.max(4, Math.ceil(perimeter / Math.max(0.35, step)));
  const result: Array<{ point: Point; distance: number }> = [];
  for (let index = 0; index < count; index += 1) {
    const distance = perimeter * index / count;
    let point: Point;
    if (distance < width) point = { x: rect.left + distance, y: rect.top };
    else if (distance < width + height) point = { x: rect.right, y: rect.top + distance - width };
    else if (distance < width * 2 + height) point = { x: rect.right - (distance - width - height), y: rect.bottom };
    else point = { x: rect.left, y: rect.bottom - (distance - width * 2 - height) };
    result.push({ point, distance });
  }
  return result;
}

function wavyBorder(rect: Rect, settings: BorderSettings, scallops: boolean): Point[] {
  const sampleStep = Math.max(0.35, settings.spacingMm / 16);
  return rectanglePerimeter(rect, sampleStep).map(({ point, distance }) => {
    const phase = distance / Math.max(1, settings.spacingMm) * Math.PI * 2;
    const offset = settings.amplitudeMm * (scallops ? (1 - Math.cos(phase)) / 2 : Math.sin(phase));
    if (Math.abs(point.y - rect.top) < EPSILON) return { x: point.x, y: point.y + offset };
    if (Math.abs(point.x - rect.right) < EPSILON) return { x: point.x - offset, y: point.y };
    if (Math.abs(point.y - rect.bottom) < EPSILON) return { x: point.x, y: point.y - offset };
    return { x: point.x + offset, y: point.y };
  });
}

// Work clockwise in local edge coordinates. Positive depth points into the page.
function decorativeBorder(rect: Rect, settings: BorderSettings): PlotPath[] {
  const { left, top, right, bottom } = rect;
  const width = right - left, height = bottom - top;
  const depth = Math.min(Math.max(0.1, settings.amplitudeMm), width / 4, height / 4);
  const spacing = Math.max(1, settings.spacingMm);
  const paths: PlotPath[] = [];
  const add = (points: Point[], closed = false) => paths.push({
    id: `plot-border-${paths.length}`, layerId: BORDER_LAYER_ID, passId: settings.passId,
    channel: BORDER_LAYER_ID, points, closed, preserveGaps: true,
  });
  if (settings.pattern === 'double' || settings.pattern === 'scale') {
    for (const d of [0, depth]) add([
      { x: left + d, y: top + d }, { x: right - d, y: top + d },
      { x: right - d, y: bottom - d }, { x: left + d, y: bottom - d },
    ], true);
    if (settings.pattern === 'double') return paths;
  }
  const edges = [
    { length: width, point: (x: number, y: number) => ({ x: left + x, y: top + y }) },
    { length: height, point: (x: number, y: number) => ({ x: right - y, y: top + x }) },
    { length: width, point: (x: number, y: number) => ({ x: right - x, y: bottom - y }) },
    { length: height, point: (x: number, y: number) => ({ x: left + y, y: bottom - x }) },
  ];
  if (settings.pattern === 'stamp') {
    const outline: Point[] = [];
    // Fit whole perforations per edge. Leave flat bridges and square corner tabs.
    const radius = Math.min(depth, spacing * 0.4, settings.whitespace ? settings.whitespaceWidthMm / 2 : Infinity);
    const segments = 2 * Math.max(5, Math.ceil(Math.PI * radius / 0.8));
    for (const { length, point } of edges) {
      outline.push(point(0, 0));
      const count = Math.max(1, Math.floor((length - 2 * radius) / spacing));
      const pitch = (length - 2 * radius) / count;
      for (let i = 0; i < count; i++) {
        const centre = radius + (i + 0.5) * pitch;
        for (let j = 0; j <= segments; j++) {
          const angle = Math.PI * j / segments;
          outline.push(point(centre - radius * Math.cos(angle), radius * Math.sin(angle)));
        }
      }
    }
    add(outline, true);
    return paths;
  }
  const phrase = [...((settings.text ?? 'PLOTBOX').trim().toUpperCase() + '   ')];
  let character = 0;
  for (const { length, point } of edges) {
    const span = length - 2 * depth;
    if (settings.pattern === 'scale') {
      // Odd divisions leave both corner squares clear. Hatch alternate blocks in one stroke.
      const blocks = 2 * Math.floor(span / (2 * spacing)) + 1;
      const rows = Math.ceil(depth / 0.25);
      for (let i = 0; i < blocks; i += 2) {
        const a = depth + span * i / blocks, b = depth + span * (i + 1) / blocks;
        const hatch: Point[] = [];
        for (let j = 0; j <= rows; j++) {
          const y = depth * j / rows;
          hatch.push(point(j % 2 ? b : a, y), point(j % 2 ? a : b, y));
        }
        add(hatch);
      }
    } else if (settings.pattern === 'text') {
      const cell = depth / 7;
      const advance = 6 * cell + Math.max(0, settings.letterSpacingMm ?? 0.8);
      const count = Math.floor(span / advance);
      for (let i = 0; i < count; i++) {
        const letter = phrase[character++ % phrase.length]!;
        const x = (length - count * advance) / 2 + i * advance;
        const rows = BITMAP_FONT[letter] ?? BITMAP_FONT['?']!;
        rows.forEach((row, j) => {
          for (let col = 0; col < 5; col++) {
            if (!(row & (16 >> col))) continue;
            const start = col;
            while (col < 4 && (row & (8 >> col))) col++;
            const y = (j + 0.5) * cell;
            add([point(x + (start + 0.15) * cell, y), point(x + (col + 0.85) * cell, y)]);
          }
        });
      }
    } else {
      const cycles = Math.max(1, Math.round(length / spacing));
      const steps = cycles * 32;
      for (const strand of settings.pattern === 'braid' ? [-1, 1] : [1]) {
        const points: Point[] = [];
        for (let i = 0; i <= steps; i++) {
          const x = length * i / steps;
          const t = i * Math.PI / 16;
          const taper = Math.min(1, x / depth, (length - x) / depth);
          let u = x, v = (1 - strand * Math.cos(t)) / 2;
          if (settings.pattern === 'sketch') {
            v = 0.45 + 0.2 * Math.sin(t) + 0.15 * Math.sin(2.71 * t) + 0.08 * Math.cos(5.13 * t);
          } else if (settings.pattern === 'loops') {
            u += length / cycles * 0.24 * Math.sin(t);
          } else if (settings.pattern === 'signature') {
            v *= 0.64 + 0.33 * Math.sin(0.37 * t);
            u += Math.min(depth, length / cycles * 0.4) * v;
          }
          points.push(point(Math.min(length, u), depth * v * taper));
        }
        add(points);
      }
    }
  }
  return paths;
}

function borderPaths(canvas: CanvasSettings, settings: BorderSettings): PlotPath[] {
  if (!settings.enabled) return [];
  const bandWidth = settings.whitespace ? Math.max(0, settings.whitespaceWidthMm) : 0;
  const position = Math.max(0, settings.insetMm) + bandWidth / 2;
  const rect: Rect = { left: position, top: position, right: canvas.widthMm - position, bottom: canvas.heightMm - position };
  if (rect.right <= rect.left || rect.bottom <= rect.top) return [];
  if (!['straight', 'waves', 'dotted', 'scallops'].includes(settings.pattern)) {
    return decorativeBorder(rect, settings);
  }
  const base = { layerId: BORDER_LAYER_ID, passId: settings.passId, channel: 'plot-border' };
  if (settings.pattern === 'dotted') {
    const radius = Math.max(0.18, Math.min(settings.amplitudeMm, settings.spacingMm * 0.3) / 2);
    const dots = rectanglePerimeter(rect, Math.max(1, settings.spacingMm));
    return dots.map(({ point }, index) => {
      const segments = 10;
      return { ...base, id: `plot-border-dot-${index}`, closed: true, points: Array.from({ length: segments }, (_, pointIndex) => {
        const angle = pointIndex / segments * Math.PI * 2;
        return { x: point.x + Math.cos(angle) * radius, y: point.y + Math.sin(angle) * radius };
      }) };
    });
  }
  const points = settings.pattern === 'straight'
    ? [{ x: rect.left, y: rect.top }, { x: rect.right, y: rect.top }, { x: rect.right, y: rect.bottom }, { x: rect.left, y: rect.bottom }]
    : wavyBorder(rect, settings, settings.pattern === 'scallops');
  return [{ ...base, id: 'plot-border-line', points, closed: true }];
}

/** Applies an optional untouched rectangular band and then adds its plotted border. */
export function applyPlotBorder(geometry: PlotGeometry, canvas: CanvasSettings, settings?: BorderSettings): PlotGeometry {
  if (!settings || (!settings.enabled && !settings.whitespace)) return geometry;
  let paths = geometry.paths.filter(path => path.layerId !== BORDER_LAYER_ID);
  if (settings.whitespace && settings.whitespaceWidthMm > 0) {
    const inset = Math.max(0, settings.insetMm);
    const width = Math.max(0, settings.whitespaceWidthMm);
    const outer = { left: inset, top: inset, right: canvas.widthMm - inset, bottom: canvas.heightMm - inset };
    const inner = { left: inset + width, top: inset + width, right: canvas.widthMm - inset - width, bottom: canvas.heightMm - inset - width };
    if (outer.right > outer.left && outer.bottom > outer.top && inner.right > inner.left && inner.bottom > inner.top) paths = paths.flatMap(path => path.layerId === 'map-title' ? [path] : knockOutPath(path, outer, inner));
  }
  return { ...geometry, paths: [...paths, ...borderPaths(canvas, settings)] };
}

export { BORDER_LAYER_ID };
