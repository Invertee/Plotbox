import type { PenProfile, PlotGeometry, PlotPass, PlotPath, Point } from '@plotter/core';
import { clipLine, passTransform, type Bounds, type ImagePlacement } from '@plotter/geometry';
import { colourPassId, separateColours } from './colourSeparation';
import { generateColourTonalAreaFill } from './colourTonalAreaFill';
import { tonalStipple } from './tonalStipple';

type Settings = Record<string, string | number | boolean>;
interface Options {
  algorithmId: string;
  image: { width: number; height: number; data: Uint8ClampedArray };
  luminance: Float32Array;
  bounds: Bounds;
  placement: ImagePlacement;
  passes: PlotPass[];
  pens: PenProfile[];
  settings: Settings;
  threshold: number;
  draw: (style: string, tones: Float32Array) => PlotGeometry;
  progress?: (fraction: number, stage: string) => void;
}

// Walk every pixel boundary crossed by a line, even a long two-point fill.
// Only insert a vertex when the ink actually changes. Holes are genuine lifts.
function separateLine(
  path: PlotPath,
  p: ImagePlacement,
  width: number,
  height: number,
  labels: Int16Array,
  emit: (colour: number, points: Point[]) => void
) {
  const sx = width / p.width,
    sy = height / p.height;
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height ? labels[Math.floor(y) * width + Math.floor(x)]! : -1;
  let ink = -1,
    run: Point[] = [];
  const flush = () => {
    if (ink >= 0 && run.length > 1) emit(ink, run);
    run = [];
  };
  const n = path.points.length;
  for (let i = 1; i < n + Number(!!path.closed); i++) {
    const a = path.points[i - 1]!,
      b = path.points[i % n]!;
    const x = (a.x - p.x) * sx,
      y = (a.y - p.y) * sy;
    const dx = (b.x - a.x) * sx,
      dy = (b.y - a.y) * sy;
    if (Math.abs(dx) + Math.abs(dy) < 1e-9) continue;
    const boundary = (v: number, d: number) =>
      d === 0 ? Infinity : ((d > 0 ? Math.floor(v) + 1 : Math.ceil(v) - 1) - v) / d;
    let u = boundary(x, dx),
      v = boundary(y, dy);
    const stepX = 1 / Math.abs(dx),
      stepY = 1 / Math.abs(dy);
    let t = 0;
    while (t < 1) {
      const end = Math.min(1, u, v);
      const mid = (t + end) * 0.5;
      const next = at(x + mid * dx, y + mid * dy);
      if (next !== ink && end - t > 1e-10) {
        const q = t === 0 ? a : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        if (ink >= 0) {
          if (t > 0) run.push(q);
          flush();
        }
        ink = next;
        if (ink >= 0) run = [q];
      }
      if (u <= end) u += stepX;
      if (v <= end) v += stepY;
      t = end;
    }
    if (ink >= 0) run.push(b);
  }
  flush();
}

export function generateColourRaster({
  algorithmId,
  image,
  luminance,
  bounds,
  placement,
  settings,
  passes,
  pens,
  threshold,
  draw,
  progress,
}: Options): PlotGeometry {
  const { width, height, data } = image;
  const style = algorithmId.slice(0, -3);
  progress?.(0.06, 'Separating pen colours');
  const separated = separateColours(image, settings);
  const { palette, regions, regionLabels } = separated;
  const paths: PlotPath[] = [];
  const result = {
    generator: algorithmId,
    generatedAt: new Date().toISOString(),
    paths,
    colourSeparation: { palette, regions },
  };
  if (!palette.length || !regions.length || !(placement.width > 0 && placement.height > 0)) return result;
  const cx = placement.x + placement.width / 2,
    cy = placement.y + placement.height / 2;
  const inks = palette.map((colour) => {
    const passId = colourPassId(colour.id);
    const pass = passes.find((p) => p.id === passId);
    const pen = pens.find((p) => p.id === pass?.penId) ?? pens[0];
    const nib = Math.min(3, Math.max(0.1, pen?.widthMm ?? 0.3));
    const transform = pass?.rasterTransform;
    const move =
      transform &&
      (transform.rotationDegrees || transform.scalePercent !== 100 || transform.offsetXmm || transform.offsetYmm)
        ? passTransform(cx, cy, transform)
        : undefined;
    return { passId, nib, move, count: 0 };
  });
  const byId = new Map(inks.map((ink, i) => [ink.passId, i]));
  const labels = new Int16Array(width * height).fill(-1);
  const colourIndices = regions.map((region) => Number(region.colourId));
  const tones = new Float32Array(luminance.length).fill(255);
  const boost = Math.max(0, Math.min(1, Number(settings.colourStrength ?? 65) / 100));
  for (let i = 0; i < labels.length; i++) {
    const region = regionLabels[i]!;
    if (region < 0) continue;
    labels[i] = colourIndices[region]!;
    const r = data[4 * i]!,
      g = data[4 * i + 1]!,
      b = data[4 * i + 2]!;
    // A saturated yellow is light in greyscale, but needs plenty of yellow ink.
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    tones[i] = 255 - ((255 - luminance[i]! * (1 - boost * chroma)) * data[4 * i + 3]!) / 255;
  }
  const at = (x: number, y: number) => {
    const u = Math.floor(((x - placement.x) * width) / placement.width),
      v = Math.floor(((y - placement.y) * height) / placement.height);
    return u >= 0 && u < width && v >= 0 && v < height ? labels[v * width + u]! : -1;
  };
  const output = (index: number, points: Point[], kind: string) => {
    const ink = inks[index];
    if (!ink) return;
    const push = (line: Point[]) => {
      if (line.length < 2) return;
      if (paths.length >= 300000) throw new Error('Too many separate marks. Increase spacing or the minimum colour region.');
      paths.push({
        id: kind + '-' + index + '-' + ink.count++,
        channel: kind,
        layerId: 'layer-1',
        passId: ink.passId,
        points: line,
        preserveGaps: true,
      });
    };
    if (
      !ink.move &&
      points.every((p) => p.x >= bounds.minX && p.x <= bounds.maxX && p.y >= bounds.minY && p.y <= bounds.maxY)
    ) {
      push(points);
      return;
    }
    // Clip rotated strokes again. Never clamp an outside stroke onto the page rim.
    let last: Point | undefined,
      run: Point[] = [];
    for (const point of points) {
      const next = ink.move ? ink.move(point.x - cx, point.y - cy) : point;
      if (last) {
        const pair = clipLine(last, next, bounds);
        if (!pair) {
          push(run);
          run = [];
        } else {
          const [a, b] = pair,
            prev = run.at(-1);
          if (prev && Math.hypot(prev.x - a.x, prev.y - a.y) > 1e-6) {
            push(run);
            run = [];
          }
          if (!run.length) run.push(a);
          if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-6) run.push(b);
        }
      }
      last = next;
    }
    push(run);
  };
  const pure = style === 'raster.stipple';
  if (!pure) {
    progress?.(0.2, 'Drawing colour regions');
    if (style === 'raster.colour-tonal-area-fill') {
      const colourFill = generateColourTonalAreaFill(image, tones, {
        bounds,
        placement,
        settings,
        separated,
        onProgress: (v, msg) => progress?.(0.2 + 0.4 * v, msg),
      });
      // A smoothed detail contour can stray outside its source mask.
      for (const path of colourFill.paths)
        separateLine(path, placement, width, height, labels, (i, points) => {
          if (inks[i]!.passId === path.passId) output(i, points, 'colour-fill');
        });
    } else {
      const base = draw(style, tones);
      for (const path of base.paths)
        separateLine(path, placement, width, height, labels, (i, points) => output(i, points, 'colour-line'));
    }
  }
  if (pure || settings.addStipple !== false) {
    const from = pure ? 0.12 : 0.62;
    // One shared sampler preserves the global dot budget across all inks.
    const dots = tonalStipple({
      luminance: tones,
      width,
      height,
      bounds,
      placement,
      settings,
      threshold,
      nib: Math.max(...inks.map((ink) => ink.nib)),
      passId: inks[0]!.passId,
      palette: { inks, at },
      progress: (v, msg) => progress?.(from + (0.97 - from) * v, msg),
    });
    for (const dot of dots) output(byId.get(dot.passId)!, dot.points, 'colour-dot');
  }
  progress?.(0.98, 'Preparing colour passes');
  // Keep each pen together so preview and export can batch its marks.
  paths.sort((a, b) => byId.get(a.passId)! - byId.get(b.passId)!);
  return result;
}
