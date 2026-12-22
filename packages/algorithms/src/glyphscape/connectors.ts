import { sample, tau, type XY, type Stroke, type Random } from './drawing';
import type { Route } from './layout';

export type Routing = {
  style: string;
  tracks: number;
  decoration: number;
  nib: number;
  colours: number;
  roads: boolean;
};

function loop(draw: Stroke, ink: number, x: number, y: number, r: number) {
  draw(ink, sample(14, (t) => [x + r * Math.cos(t * tau), y + r * Math.sin(t * tau)]).slice(1), true);
}

export function scatterMark(draw: Stroke, random: Random, colours: number) {
  const ink = Math.floor(random() * colours);
  const accent = ink + 1;
  switch (Math.floor(random() * 9)) {
    case 0:
      draw(
        ink,
        [
          [-0.32, -0.32],
          [0.32, -0.32],
          [0.32, 0.32],
          [-0.32, 0.32],
        ],
        true
      );
      draw(accent, [
        [-0.14, 0],
        [0.14, 0],
      ]);
      draw(accent, [
        [0, -0.14],
        [0, 0.14],
      ]);
      break;
    case 1:
      for (const x of [-0.2, 0.2]) for (const y of [-0.2, 0.2]) loop(draw, x * y < 0 ? accent : ink, x, y, 0.085);
      break;
    case 2:
      draw(ink, [
        [-0.24, -0.24],
        [0.24, 0.24],
      ]);
      draw(accent, [
        [0.24, -0.24],
        [-0.24, 0.24],
      ]);
      break;
    case 3:
      draw(
        ink,
        sample(28, (t) => [0.38 * t * Math.cos(t * tau * 1.8), 0.38 * t * Math.sin(t * tau * 1.8)])
      );
      break;
    case 4:
      loop(draw, ink, 0, 0, 0.31);
      loop(draw, accent, 0, 0, 0.11);
      break;
    case 5:
      draw(
        ink,
        [
          [0, -0.36],
          [0.27, 0.12],
          [0.16, 0.32],
          [-0.16, 0.32],
          [-0.27, 0.12],
        ],
        true
      );
      draw(accent, [
        [0, -0.06],
        [0, 0.17],
      ]);
      break;
    default:
      for (let i = 0; i < 5; i++) {
        const x = random() * 0.45 - 0.28,
          y = random() * 0.59 - 0.32;
        draw(i + ink, [
          [x, y],
          [x + 0.13, y + random() * 0.15 - 0.06],
        ]);
      }
  }
}

function straightMotif(draw: Stroke, length: number, ink: number, random: Random, style: string) {
  const count = Math.max(1, Math.floor(length / 0.72));
  const type = style === 'springs' ? Math.floor(random() * 3) : Math.floor(random() * 8);
  if (type === 0) {
    const turns = Math.round(length * 2.1);
    draw(
      ink,
      sample(turns * 12, (t) => [t * length + 0.18 * Math.sin(t * tau * turns), 0.34 * Math.cos(t * tau * turns)])
    );
  } else if (type === 1) {
    const turns = Math.ceil(length * 0.7);
    for (const s of [-1, 1])
      draw(
        ink + (s + 1) / 2,
        sample(turns * 16, (t) => [length * t, 0.29 * s * Math.sin(tau * turns * t)])
      );
  } else if (type === 2) {
    const turns = Math.ceil(length * 0.95);
    for (let i = -1; i <= 1; i++)
      draw(
        ink + i + 1,
        sample(turns * 14, (t) => [length * t, i * 0.18 + 0.14 * Math.sin(tau * turns * t)])
      );
  } else if (type === 3) {
    for (let i = 0; i < count; i++) {
      const x = (length * (i + 0.5)) / count;
      loop(draw, ink + i, x, 0, 0.235);
      if (random() < 0.75) loop(draw, ink + i, x, 0, 0.1);
    }
    for (const y of [-0.39, 0.39])
      draw(ink, [
        [0, y],
        [length, y],
      ]);
  } else if (type === 4) {
    draw(ink, [
      [0, 0],
      [length, 0],
    ]);
    for (let i = 0; i < count; i++) {
      const x = (length * (i + 0.5)) / count;
      draw(ink + i, [
        [x - 0.12, -0.2],
        [x + 0.12, 0],
        [x - 0.12, 0.2],
      ]);
    }
  } else if (type === 5) {
    const turns = Math.round(length * 1.3);
    draw(
      ink,
      sample(2 * turns, (t) => [t * length, Math.cos(turns * t * tau) * 0.22])
    );
    for (const y of [-0.37, 0.37])
      draw(ink + 1, [
        [0, y],
        [length, y],
      ]);
  } else if (type === 6) {
    for (let i = 0; i < count * 2; i++) {
      const x = (length * (i + 0.5)) / (count * 2);
      const radius = 0.1 + 0.24 * (0.5 - 0.5 * Math.cos(i * 0.95));
      draw(ink + i, sample(12, (t) => [x + 0.114 * Math.cos(t * tau), radius * Math.sin(t * tau)]).slice(1), true);
    }
  } else {
    for (let j = -1; j <= 1; j++)
      for (let i = 0; i < count * 2; i++) {
        const x = (i * length) / (count * 2),
          y = j * 0.26;
        draw(ink + i + j + 1, [
          [x, y],
          [x + 0.17, y + random() * 0.16 - 0.08],
        ]);
      }
  }
}

function offset([x, y]: XY, [dx, dy]: XY, along: number, side: number): XY {
  return [x + dx * along - dy * side, y + dy * along + dx * side];
}

function direction(a: XY, b: XY): XY {
  return [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
}

function corners(points: XY[]) {
  return points.filter(([x, y], i) => {
    if (i === 0 || i === points.length - 1) return true;
    const before = points[i - 1]!,
      after = points[i + 1]!;
    return before[0] + after[0] !== 2 * x || before[1] + after[1] !== 2 * y;
  });
}

export function drawConnector(draw: Stroke, route: Route, random: Random, options: Routing) {
  const { colours, style, tracks, nib, decoration } = options;
  const path = corners(route.cells);
  const start = path[0]!,
    last = path.at(-1)!;
  const firstDir = direction(start, path[1]!);
  const finalDir = direction(path.at(-2)!, last);
  const ink = Math.floor(random() * colours);
  const length = route.cells.length - 1;
  if (path.length === 2 && random() < decoration && style !== 'pipes' && style !== 'wire') {
    const local: Stroke = (colour, points, closed) =>
      draw(
        colour,
        points.map(([x, y]) => offset(start, firstDir, x - 0.28, y)),
        closed
      );
    straightMotif(local, length + 0.56, ink, random, style);
    return;
  }

  const road = options.roads && length > 12 && random() < 0.11;
  const strength = random();
  const mode = road
    ? 'road'
    : style === 'mixed' || style === 'springs'
      ? strength < 0.105
        ? 'wire'
        : strength < 0.36
          ? 'pipes'
          : 'ribbon'
      : style;
  const count = mode === 'wire' ? 1 : mode === 'ribbon' ? Math.min(tracks, random() < 0.3 ? 3 : 5) : 2;
  const half = mode === 'road' ? 0.38 : count === 1 ? 0 : Math.min(0.33, (count - 1) * 0.105 + 0.08);
  const spacing = (half * 2) / Math.max(1, count - 1);
  const crimp = random() < decoration * 0.58 && mode === 'ribbon';
  const solid = random() < 0.18;
  const laneInks = Array.from({ length: count }, (_, i) =>
    mode === 'road' ? 0 : mode === 'pipes' || solid ? ink : ink + i
  );
  const twists = path.map((point, i) => {
    const prev = path[i - 1];
    if (!prev || mode !== 'ribbon') return false;
    const run = Math.abs(point[0] - prev[0]) + Math.abs(point[1] - prev[1]);
    return run >= 3 && random() < decoration * 0.35;
  });
  const lead = route.fromGlyph ? 0.43 : 0.18;
  const tail = route.toGlyph ? 0.43 : 0.18;
  const radius = 0.48;
  for (let lane = 0; lane < count; lane++) {
    const side = lane * spacing - half;
    const line: XY[] = [offset(start, firstDir, -lead, side)];
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1]!,
        b = path[j]!,
        c = path[j + 1];
      const dir = direction(a, b);
      const run = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      const from = j === 1 ? -lead : radius;
      const to = run + (c ? -radius : tail);
      if (twists[j]) {
        const waves = Math.ceil((to - from) / 2.8);
        for (let k = 1; k < waves * 20; k++) {
          const t = k / (waves * 20);
          line.push(offset(a, dir, from + (to - from) * t, side * Math.cos(t * tau * waves)));
        }
      } else if (crimp && to - from > 1.6) {
        const waves = Math.round((to - from) / 1.45);
        for (let k = 1; k < waves * 12; k++) {
          const t = k / (waves * 12);
          const wiggle = 0.076 * Math.sin(t * tau * waves) * Math.sin(Math.PI * t);
          line.push(offset(a, dir, from + (to - from) * t, side + wiggle));
        }
      }
      line.push(offset(a, dir, to, side));
      if (c) {
        // Every lane shares a bend centre, so even adjacent U-turns nest cleanly.
        const next = direction(b, c);
        const sign = dir[0] * next[1] - dir[1] * next[0];
        const centre = offset(b, dir, -radius, sign * radius);
        const r = radius - sign * side;
        const steps = r > 0.5 ? 7 : 4;
        for (let k = 1; k <= steps; k++) {
          const u = (k * Math.PI) / (2 * steps);
          line.push(offset(centre, dir, r * Math.sin(u), -sign * r * Math.cos(u)));
        }
      }
    }
    draw(laneInks[lane]!, line);
  }

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!,
      b = path[i]!,
      dir = direction(a, b);
    const run = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    if (road) {
      for (let j = 0; j < run; j++) {
        if (run > 3 && random() < 0.13) {
          const x = j + 0.5;
          draw(
            ink + 1,
            [
              [x - 0.33, -0.18],
              [x + 0.33, -0.18],
              [x + 0.33, 0.18],
              [x - 0.33, 0.18],
            ].map(([u, v]) => offset(a, dir, u!, v!)),
            true
          );
          draw(ink + 1, [offset(a, dir, x - 0.11, -0.18), offset(a, dir, x - 0.11, 0.18)]);
        } else draw(0, [offset(a, dir, j + 0.26, 0), offset(a, dir, j + 0.74, 0)]);
      }
    } else if (!twists[i] && run >= 3 && random() < decoration) {
      if (mode === 'pipes') {
        const waves = Math.round((run - 1) * 0.92);
        draw(
          ink + 1,
          sample(waves * 14, (t) => offset(a, dir, 0.5 + t * (run - 1), 0.12 * Math.sin(t * tau * waves)))
        );
      } else if (mode === 'wire') {
        const centre = offset(a, dir, run / 2, 0);
        loop(draw, ink + 1, ...centre, 0.28);
        loop(draw, ink + 1, ...centre, 0.14);
      } else if (random() < 0.42) {
        const bands = random() < 0.4 ? 2 : 1;
        const centre = 1 + random() * (run - 2);
        for (let j = -bands; j <= bands; j++) {
          const x = centre + j * Math.max(nib * 1.6, 0.19);
          draw(ink + 1, [offset(a, dir, x, -half - 0.07), offset(a, dir, x, half + 0.07)]);
        }
      }
    }
  }
  function terminal(pt: XY, dir: XY, extended: boolean) {
    if (road) return;
    const end = offset(pt, dir, extended ? 0.43 : 0.18, 0);
    if (count === 1) {
      if (extended || random() < 0.6) loop(draw, ink, ...end, extended ? 0.115 : 0.16);
      else
        draw(
          ink,
          sample(22, (t) =>
            offset(end, dir, 0.25 * (1 - t) * Math.sin(t * tau * 1.45), 0.25 * (1 - t) * Math.cos(t * tau * 1.45) - 0.25)
          )
        );
    } else if (extended || random() < 0.62) {
      draw(
        ink,
        sample(12, (t) => offset(end, dir, (extended ? 0.08 : 0.14) * Math.sin(t * tau), half * Math.cos(t * tau))).slice(1),
        true
      );
    } else if (random() < 0.6) {
      for (let i = 0; i < count; i++) {
        const side = i * spacing - half;
        draw(laneInks[i]!, [offset(end, dir, 0, side), offset(end, dir, 0.23, side * 0.22)]);
      }
    }
  }
  terminal(start, [-firstDir[0], -firstDir[1]], route.fromGlyph);
  terminal(last, finalDir, route.toGlyph);
}
