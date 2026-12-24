import type { PlotPath, Point } from '@plotter/core';
import type { Bounds } from '@plotter/geometry';

type Options = {
  bounds: Bounds;
  placement: { x: number; y: number; width: number; height: number };
  luminance: Float32Array;
  width: number;
  height: number;
  nib: number;
  passId: string;
  palette?: { inks: { passId: string; nib: number }[]; at: (x: number, y: number) => number };
  settings: Record<string, number | string | boolean>;
  threshold: number;
  progress?: (fraction: number, stage: string) => void;
};

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

// Estimate the light paper underneath a photographed drawing. A high
// percentile ignores the pen marks and isolated glare. Interpolating the
// estimates avoids a visible grid as the lighting changes across the sheet.
function liftPaper(source: Float32Array, width: number, height: number) {
  const size = Math.max(8, Math.round(Math.min(width, height) / 20));
  const cols = Math.ceil(width / size),
    rows = Math.ceil(height / size);
  const tileW = width / cols,
    tileH = height / rows;
  const paper = new Float32Array(cols * rows);
  const histogram = new Uint32Array(256);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      histogram.fill(0);
      let count = 0;
      // Keep thin white scanner margins out of the paper estimate.
      const insetX = cols > 2 ? Math.floor(tileW * 0.44) : 0,
        insetY = rows > 2 ? Math.floor(tileH * 0.44) : 0;
      for (
        let y = Math.max(insetY, Math.round(j * tileH));
        y < Math.min(height - insetY, Math.round((j + 1) * tileH));
        y++
      ) {
        for (
          let x = Math.max(insetX, Math.round(i * tileW));
          x < Math.min(width - insetX, Math.round((i + 1) * tileW));
          x++
        ) {
          const level = Math.round(clamp(source[y * width + x]!, 0, 255));
          histogram[level] = histogram[level]! + 1;
          count++;
        }
      }
      let white = 255;
      let brightest = count * 0.12;
      while (white > 80 && (brightest -= histogram[white]!) > 0) white--;
      paper[j * cols + i] = white;
    }
  const result = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    const v = clamp((y + 0.5) / tileH - 0.5, 0, rows - 1);
    const j = Math.floor(v),
      next = Math.min(j + 1, rows - 1);
    for (let x = 0; x < width; x++) {
      const u = clamp((x + 0.5) / tileW - 0.5, 0, cols - 1);
      const i = Math.floor(u),
        right = Math.min(i + 1, cols - 1);
      const a = paper[j * cols + i]! * (1 - u + i) + paper[j * cols + right]! * (u - i);
      const b = paper[next * cols + i]! * (1 - u + i) + paper[next * cols + right]! * (u - i);
      const background = a * (1 - v + j) + b * (v - j);
      result[y * width + x] = 255 * clamp((source[y * width + x]! / background - 0.18) / 0.73);
    }
  }
  return result;
}

// Keep a real pen-down move for pinpoints. A spiral followed by a full
// perimeter builds larger round dots without extra lifts or pressure changes.
function dot(x: number, y: number, size: number, nib: number, phase: number): Point[] {
  const radius = (size - nib) / 2;
  const place = (r: number, a: number) => ({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
  if (radius < 0.016) return [place(-0.01, phase), place(0.01, phase)];
  const steps = Math.max(8, Math.min(20, Math.ceil((2 * Math.PI * radius) / 0.16)));
  const inside = radius < nib * 0.43 ? 0 : Math.ceil((radius / nib - 0.4) * steps);
  const points: Point[] = [];
  for (let i = -inside; i <= steps; i++) {
    const r = i < 0 ? (radius * (i + inside)) / inside : radius;
    points.push(place(r, phase + (i * 2 * Math.PI) / steps));
  }
  return points;
}

export function tonalStipple({
  bounds,
  placement: p,
  luminance,
  width,
  height,
  nib,
  passId,
  palette,
  settings,
  threshold,
  progress,
}: Options) {
  const paths: PlotPath[] = [];
  const read = (key: string, def: number, min: number, max: number) => {
    const n = Number(settings[key] ?? def);
    return Number.isFinite(n) ? clamp(n, min, max) : def;
  };
  nib = Number.isFinite(nib) ? clamp(nib, 0.1, 3) : 0.3;
  const black = read('blackPoint', 12, 0, 125),
    white = read('whitePoint', 246, 130, 255);
  const power = read('tonePower', 1, 0.35, 3) * 2 ** ((128 - threshold) / 128);
  const strength = read('inkCoverage', 100, 5, 150) / 100;
  const detail = read('edgeWeight', 42, 0, 100) / 100;
  const diameter = read('shadowDot', 0.8, 0.1, 2);
  const maxDot = Math.max(nib, Math.min(diameter, nib * 4));
  const jitter = read('jitter', 56, 0, 100) * 0.0037;
  const limit = read('dotLimit', 55000, 1000, 100000);
  let state = read('seed', 482923, 1, 999999);
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const left = Math.max(bounds.minX, p.x),
    right = Math.min(bounds.maxX, p.x + p.width);
  const top = Math.max(bounds.minY, p.y),
    bottom = Math.min(bounds.maxY, p.y + p.height);
  const w = right - left,
    h = bottom - top;
  if (!(w > nib + 0.02 && h > nib + 0.02) || !width || !height) return paths;
  if (settings.liftPaper) luminance = liftPaper(luminance, width, height);
  const pitch = Math.max(maxDot * 0.9, Math.sqrt((w * h) / 900000));
  const cols = Math.max(1, Math.ceil(w / pitch)),
    rows = Math.max(1, Math.ceil(h / (pitch * 0.89)));
  const dx = w / cols,
    dy = h / rows;
  const sample = (x: number, y: number) => {
    const u = clamp(((x - p.x) * width) / p.width - 0.5, 0, width - 1),
      v = clamp(((y - p.y) * height) / p.height - 0.5, 0, height - 1);
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * width + i;
    const sx = i === width - 1 ? 0 : 1,
      sy = j === height - 1 ? 0 : width;
    const a = luminance[k]! * (1 - u + i) + luminance[k + sx]! * (u - i);
    const b = luminance[k + sy]! * (1 - u + i) + luminance[k + sy + sx]! * (u - i);
    return clamp((white - (a * (1 - v + j) + b * (v - j))) / (white - black));
  };

  // Measure the expected area of ink before allocating a single dot. Limit
  // the entire image proportionally so the last rows are never starved.
  const sites = new Float32Array(rows * cols * 4);
  const colours = palette ? new Uint8Array(rows * cols) : undefined;
  let used = 0,
    total = 0,
    points = 0;
  for (let row = 0; row < rows; row++) {
    if (row % 32 === 0) progress?.(0.12 + (0.45 * row) / rows, 'Measuring shadows and fine details');
    for (let index = 0; index < cols; index++) {
      const col = row % 2 ? cols - 1 - index : index;
      const x = left + (col + 0.5 + (row % 2 ? 0.15 : -0.15) + (2 * random() - 1) * jitter) * dx;
      const y = top + (row + 0.5 + (2 * random() - 1) * jitter) * dy;
      if (x < left || x > right) continue;
      // Use the local dark centroid to retain narrow outlines and highlights.
      const a = sample(x - dx * 0.25, y - dy * 0.25),
        b = sample(x + dx * 0.25, y - dy * 0.25);
      const c = sample(x - dx * 0.25, y + dy * 0.25),
        d = sample(x + dx * 0.25, y + dy * 0.25);
      const centre = sample(x, y);
      const mass = a + b + c + d + centre * 2;
      if (!mass) continue;
      const peak = Math.max(a, b, c, d, centre);
      const tone = clamp(mass / 6 + detail * (peak - mass / 6)) ** power;
      const px = x + (dx * 0.25 * (b + d - a - c)) / mass;
      const py = y + (dy * 0.25 * (c + d - a - b)) / mass;
      const colour = palette?.at(px, py) ?? 0;
      if (colour < 0) continue;
      const tip = palette?.inks[colour]?.nib ?? nib;
      const max = Math.max(tip, Math.min(diameter, tip * 4));
      const size = Math.min(w - 0.02, h - 0.02, tip + (max - tip) * tone ** 0.64);
      const pad = size / 2 + 0.01;
      const chance = clamp((strength * tone * dx * dy) / (Math.PI * size * size * 0.25));
      const sx = clamp(px, left + pad, right - pad), sy = clamp(py, top + pad, bottom - pad);
      if (colours && palette) {
        if (palette.at(sx, sy) !== colour) continue;
        colours[used / 4] = colour;
      }
      sites[used++] = sx;
      sites[used++] = sy;
      sites[used++] = size;
      sites[used++] = chance;
      total += chance;
      points +=
        chance *
        (size < tip + 0.032
          ? 2
          : 2 +
            Math.max(8, Math.min(20, Math.ceil((Math.PI * (size - tip)) / 0.16))) *
              (1 + Math.max(0, (size - tip) / (2 * tip) - 0.4)));
    }
  }
  const scale = Math.min(1, limit / Math.max(1, total), 1100000 / Math.max(1, points));
  // Carry the fractional ink error through a serpentine scan with seeded
  // thresholds. This avoids both random clumps and regular halftone bands.
  let residual = 0;
  for (let i = 0; i < used && paths.length < limit; i += 4) {
    if (i % 8192 === 0) progress?.(0.6 + (0.38 * i) / used, 'Placing tonal dots');
    residual += sites[i + 3]! * scale;
    if (residual < 0.23 + 0.54 * random()) continue;
    residual -= 1;
    const ink = palette && colours ? palette.inks[colours[i / 4]!] : undefined;
    const points = dot(sites[i]!, sites[i + 1]!, sites[i + 2]!, ink?.nib ?? nib, random() * Math.PI * 2);
    paths.push({
      id: 'stipple-' + paths.length,
      points,
      passId: ink?.passId ?? passId,
      layerId: 'layer-1',
      channel: 'primary',
      preserveGaps: true,
    });
  }
  return paths;
}
