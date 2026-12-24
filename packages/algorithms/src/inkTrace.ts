import type { PlotGeometry, PlotPath, Point } from '@plotter/core';
import { clipLine, type Bounds, type ImagePlacement } from '@plotter/geometry';
import type { AlgorithmDefinition } from './index';
import { removeSmallRegions, simplifyPath } from './tonalAreaFill';
import { centreLines } from './inkCentreline';
import { inkContours, insideDistance } from './inkContours';

export const INK_TRACE: AlgorithmDefinition = {
  id: 'raster.ink-trace',
  name: 'Linocut ink trace',
  group: 'raster',
  worker: true,
  controls: [
    {
      key: 'traceStyle',
      label: 'Ink treatment',
      type: 'select',
      default: 'solid',
      options: [
        { value: 'solid', label: 'Solid ink · lines and fills' },
        { value: 'lines', label: 'Centrelines only' },
        { value: 'edges', label: 'Region outlines' },
      ],
    },
    {
      key: 'fillPitch',
      label: 'Spacing relative to pen width',
      type: 'range',
      min: 50,
      max: 100,
      default: 82,
      unit: '%',
      visibleWhen: { key: 'traceStyle', value: 'solid' },
    },
    { key: 'smooth', label: 'Curve smoothing', type: 'range', min: 0, max: 100, default: 58, unit: '%' },
    { key: 'speckle', label: 'Minimum ink area', type: 'range', min: 1, max: 30, step: 1, default: 3, unit: ' px²' },
    { key: 'minStroke', label: 'Minimum stroke', type: 'range', min: 0, max: 3, step: 0.05, default: 0.35, unit: ' mm' },
  ],
};

interface InkOptions {
  width: number;
  height: number;
  luminance: Float32Array;
  rgba?: Uint8ClampedArray;
  placement: ImagePlacement;
  bounds: Bounds;
  passId: string;
  penWidth: number;
  threshold: number;
  settings: Record<string, number | string | boolean>;
  progress?: (fraction: number, stage: string) => void;
}

function soften(points: Point[], closed: boolean, amount: number) {
  // Symmetric binomial filter with fixed ends. Unlike a polygon corner cut,
  // it leaves the number of samples and the location of junctions unchanged.
  if (!amount || points.length < 5) return points;
  const n = points.length;
  return points.map((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return p;
    const at = (j: number) => points[closed ? (i + j + n) % n : Math.min(n - 1, Math.max(0, i + j))]!;
    const a = at(-2),
      b = at(-1),
      c = at(1),
      d = at(2);
    return {
      x: p.x + (amount * (a.x + 4 * b.x - 10 * p.x + 4 * c.x + d.x)) / 16,
      y: p.y + (amount * (a.y + 4 * b.y - 10 * p.y + 4 * c.y + d.y)) / 16,
    };
  });
}

export function generateInkTrace({
  width,
  height,
  luminance,
  rgba,
  placement: p,
  bounds,
  passId,
  penWidth,
  settings,
  threshold,
  progress,
}: InkOptions): PlotGeometry {
  const paths: PlotPath[] = [];
  const result = { paths, generator: INK_TRACE.id, generatedAt: new Date().toISOString() };
  if (
    !width ||
    !height ||
    p.width <= 0 ||
    p.height <= 0 ||
    p.x >= bounds.maxX ||
    p.y >= bounds.maxY ||
    p.x + p.width <= bounds.minX ||
    p.y + p.height <= bounds.minY
  )
    return result;
  const value = (key: string, fallback: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Number(settings[key] ?? fallback)));
  const smooth = value('smooth', 58, 0, 100) / 100;
  const minimum = value('minStroke', 0.35, 0, 3);
  const nib = Math.max(0.05, penWidth);
  const mode = settings.traceStyle ?? 'solid';
  // Preserve samples at original pixel centres, including single-pixel diagonals.
  // One extra row of paper all around closes shapes touching the image edge.
  const desired = Math.ceil((2 * Math.max(p.width / width, p.height / height)) / nib);
  const scale = Math.min(16, Math.max(2, desired), Math.max(1, Math.floor(Math.sqrt(9600000 / (width * height)))));
  const stride = width * scale + 3,
    rows = height * scale + 3;
  const dx = p.width / (width * scale),
    dy = p.height / (height * scale);
  const ox = p.x + ((scale % 2) / 2 - 1) * dx,
    oy = p.y + ((scale % 2) / 2 - 1) * dy;
  progress?.(0.09, 'Separating ink from paper');
  const field = new Float32Array(stride * rows).fill(scale % 2 ? threshold - 255 : -0.001);
  const binary = new Uint8Array(field.length);
  const pad = Math.floor(scale / 2);
  const start = scale % 2 ? 1 : 2;
  const sample = (i: number) => threshold - 255 + (255 - luminance[i]!) * (rgba ? rgba[4 * i + 3]! / 255 : 1);
  for (let y = 0; y < height; y++) {
    const row = (1 + pad + y * scale) * stride;
    let last = sample(y * width);
    for (let u = start; u <= pad + 1; u++) field[row + u] = last;
    for (let x = 1; x < width; x++) {
      const next = sample(y * width + x),
        offset = row + 1 + pad + (x - 1) * scale;
      for (let j = 1; j <= scale; j++) field[offset + j] = last + ((next - last) * j) / scale;
      last = next;
    }
    field.fill(last, row + 1 + pad + (width - 1) * scale, row + stride - 2);
    if (y > 0)
      for (let step = 1; step < scale; step++) {
        const a = row - stride * scale,
          b = a + step * stride;
        for (let u = start; u < stride - 2; u++)
          field[b + u] = field[a + u]! + ((field[row + u]! - field[a + u]!) * step) / scale;
      }
  }
  const top = (1 + pad) * stride,
    bottom = top + (height - 1) * scale * stride;
  for (let r = start; r <= pad; r++) field.copyWithin(r * stride, top, top + stride);
  for (let r = bottom + stride; r < (rows - 2) * stride; r += stride) field.copyWithin(r, bottom, bottom + stride);
  for (let i = 0; i < field.length; i++) binary[i] = Number(field[i]! > 0);
  const speckle = value('speckle', 3, 1, 30);
  const ink = removeSmallRegions(binary, stride, rows, speckle === 1 ? 1 : speckle * scale * scale);
  for (let i = 0; i < field.length; i++) if (!ink[i] && field[i]! >= 0) field[i] = -0.001;
  const tolerance = Math.min(0.07, Math.min(dx, dy) * 0.35, nib * 0.1);
  let totalPoints = 0;
  const save = (points: Point[], closed: boolean, channel: string) => {
    if (points.length < (closed ? 3 : 2)) return;
    let length = 0;
    for (let i = 1; i < points.length; i++)
      length += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
    if (closed) length += Math.hypot(points[0]!.x - points.at(-1)!.x, points[0]!.y - points.at(-1)!.y);
    if ((length < minimum && channel !== 'ink-dot') || length < 0.001) return;
    totalPoints += points.length;
    if (totalPoints > 1500000 || paths.length >= 150000)
      throw new Error('Too many ink paths. Increase minimum stroke or minimum ink area.');
    paths.push({ id: 'ink-' + paths.length, channel, points, closed, passId, layerId: 'layer-1', preserveGaps: true });
  };
  const emit = (grid: Point[], closed: boolean, channel: string) => {
    let points = soften(grid, closed, Math.min(1, 2 * smooth));
    if (smooth > 0.5) points = soften(points, closed, 2 * smooth - 1);
    points = points.map((q) => ({ x: ox + q.x * dx, y: oy + q.y * dy }));
    if (closed) points.push(points[0]!);
    points = simplifyPath(points, tolerance);
    if (points.every((q) => q.x >= bounds.minX && q.x <= bounds.maxX && q.y >= bounds.minY && q.y <= bounds.maxY)) {
      if (closed) points.pop();
      save(points, closed, channel);
      return;
    }
    let run: Point[] = [];
    for (let i = 1; i < points.length; i++) {
      const segment = clipLine(points[i - 1]!, points[i]!, bounds);
      if (!segment) {
        save(run, false, channel);
        run = [];
        continue;
      }
      const [a, b] = segment,
        previous = run.at(-1);
      if (previous && Math.hypot(previous.x - a.x, previous.y - a.y) > 1e-6) {
        save(run, false, channel);
        run = [];
      }
      if (!run.length) run.push(a);
      run.push(b);
    }
    save(run, false, channel);
  };
  if (mode === 'edges') {
    progress?.(0.45, 'Tracing closed ink regions');
    inkContours(field, stride, 0, Infinity, (ring) => emit(ring, true, 'ink-edge'));
    return result;
  }
  progress?.(0.27, 'Measuring space for the nib');
  insideDistance(field, stride, dx, dy);
  progress?.(0.46, 'Following fine lines');
  centreLines(ink, stride, (line, isolated) => {
    // A small circular detail can shrink to just one vertex. Keep a tiny
    // pen movement at its centre if the original diameter passes the filter.
    if (line.length === 1) {
      const i = line[0]!;
      if (2 * field[i]! >= minimum) {
        const x = i % stride,
          y = Math.floor(i / stride);
        const radius = Math.min(0.01, nib * 0.1) / dx;
        emit(
          [
            { x: x - radius, y },
            { x: x + radius, y },
          ],
          false,
          'ink-dot'
        );
      }
      return;
    }
    const closed = line[0] === line.at(-1);
    if (closed) line.pop();
    const dot = isolated && line.length <= 3 && 2 * field[line[Math.floor(line.length / 2)]!]! >= minimum;
    emit(
      line.map((i) => ({ x: i % stride, y: Math.floor(i / stride) })),
      closed,
      dot ? 'ink-dot' : 'ink-line'
    );
  });
  if (mode === 'solid') {
    progress?.(0.8, 'Filling wide strokes along their contours');
    inkContours(field, stride, nib * 0.55, (nib * value('fillPitch', 82, 50, 100)) / 100, (ring) => {
      if (ring.length < 5) return;
      // Ignore slivers already covered by the centre stroke. Twice area
      // divided by perimeter approximates the width of a long thin loop.
      let previous = ring.at(-1)!,
        area = 0,
        length = 0;
      for (const point of ring) {
        area += previous.x * point.y - point.x * previous.y;
        length += Math.hypot(dx * (point.x - previous.x), dy * (point.y - previous.y));
        previous = point;
      }
      if (Math.abs(area) * dx * dy < 0.26 * nib * length) return;
      emit(ring, true, 'ink-fill');
    });
  }
  return result;
}
