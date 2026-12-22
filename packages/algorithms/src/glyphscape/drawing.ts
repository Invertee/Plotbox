import type { PlotPath } from '@plotter/core';
import { tileRandom } from '../tileRandom';

export type XY = [number, number];
export type Random = () => number;
export const tau = Math.PI * 2;
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export function stream(seed: number, key: number): Random {
  let index = 0;
  return () => tileRandom(seed, key, index++, 17);
}

export function sample(count: number, at: (t: number) => XY): XY[] {
  return Array.from({ length: count + 1 }, (_, i) => at(i / count));
}

export function arc(x: number, y: number, rx: number, ry: number, start: number, end: number): XY[] {
  const steps = Math.max(4, Math.ceil(Math.abs(end - start) * Math.sqrt(Math.max(rx, ry) * 3)));
  return sample(steps, (t) => {
    const angle = start + (end - start) * t;
    return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)];
  });
}

export type Stroke = (ink: number, points: XY[], closed?: boolean) => void;

// Quantise once in millimetres so saved scenes with thousands of curves stay small.
export function plotter(paths: PlotPath[], passes: string[], channel: string): Stroke {
  return (ink, vertices, closed = false) => {
    const points: PlotPath['points'] = [];
    for (const [x, y] of vertices) {
      const last = points.at(-1);
      const px = Math.round(x * 1000) / 1000;
      const py = Math.round(y * 1000) / 1000;
      if (last && last.x === px && last.y === py) continue;
      points.push({ x: px, y: py });
    }
    if (points.length < 2) return;
    paths.push({
      id: `gs-${paths.length}`,
      layerId: 'layer-1',
      passId: passes[ink % passes.length]!,
      points,
      channel,
      closed,
      preserveGaps: true,
    });
  };
}

// Glyphs have a local 12 by 12 drawing space. The grid footprint sets the aspect ratio.
export function illustration(stroke: Stroke, random: Random, colours: number, width: number, height: number, nib: number) {
  const accent = 1 + Math.floor(random() * Math.max(1, colours - 1));
  const inks = [0, accent, 1 + (accent % Math.max(1, colours - 1)), 1 + ((accent + 1) % Math.max(1, colours - 1))];
  const line = (ink: number, ...coords: number[]) => {
    const points: XY[] = [];
    for (let i = 0; i < coords.length; i += 2) points.push([coords[i]!, coords[i + 1]!]);
    stroke(ink, points);
  };
  const box = (ink: number, x: number, y: number, w: number, h: number) =>
    stroke(
      ink,
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      true
    );
  const oval = (ink: number, x: number, y: number, rx: number, ry = rx) =>
    stroke(ink, arc(x, y, rx, ry, 0, tau).slice(1), true);
  const curve = (ink: number, x: number, y: number, rx: number, ry: number, from: number, to: number) =>
    stroke(ink, arc(x, y, rx, ry, from * Math.PI, to * Math.PI));
  const wave = (ink: number, x: number, y: number, w: number, a: number, turns: number, phase = 0) =>
    stroke(
      ink,
      sample(Math.ceil(turns * 14), (t) => [x + t * w, y + a * Math.sin(t * turns * tau + phase)])
    );
  const shade = (ink: number, x: number, y: number, w: number, h: number) => {
    const rows = Math.max(1, Math.floor((h * height) / 12 / (nib * 1.2)));
    const points: XY[] = [];
    for (let i = 0; i <= rows; i++) {
      const yy = y + (h * i) / rows;
      points.push([i % 2 ? x + w : x, yy], [i % 2 ? x : x + w, yy]);
    }
    stroke(ink, points);
  };
  const dot = (ink: number, x: number, y: number, r: number) => {
    const rings = Math.max(1, Math.ceil((r * Math.max(width, height)) / (12 * nib)));
    // Finish the spiral with a whole rim so even the smallest eyes and hubs close.
    const points = sample(rings * 12, (t) => [x + r * t * Math.cos(tau * rings * t), y + r * t * Math.sin(tau * rings * t)]);
    stroke(ink, [...points, ...arc(x, y, r, r, 0, tau).slice(1)]);
  };
  return {
    stroke,
    random,
    line,
    box,
    oval,
    curve,
    wave,
    shade,
    dot,
    width,
    height,
    nib,
    a: inks[1]!,
    b: inks[2]!,
    c: inks[3]!,
  };
}

export type Illustration = ReturnType<typeof illustration>;
export type Glyph = {
  name: string;
  w: number;
  h: number;
  draw: (d: Illustration) => void;
};
