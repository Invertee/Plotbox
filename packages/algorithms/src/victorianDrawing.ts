import type { MazeVertex } from './mazeProjection';
import type { MazeCell } from './isometricMaze';

export interface LondonScene {
  pitch: number;
  seed: number;
  yaw: number;
  tilt: number;
  heightScale: number;
  width: number;
  industry: number;
  lamps: number;
  night: number;
  railway: string;
  scale: number;
  walkers: boolean;
  showSolution: boolean;
  showEndpoints: boolean;
  centre: (cell: MazeCell) => MazeVertex;
  line: (a: MazeVertex, b: MazeVertex, channel?: string) => void;
  face: (vertices: MazeVertex[], channel?: string, outline?: boolean) => void;
  routes: Map<string, MazeVertex[]>;
}

// Stable per-lot variation, independent of crop, drawing order and selected pens.
export function dice(seed: number, x: number, y: number) {
  const s = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ seed;
  return (salt: number) => {
    let n = Math.imul(s ^ Math.imul(83492791, salt), 0x45d9f3b);
    n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
}

// Local x runs along the street, y across it. Only add fine detail to
// front-facing walls. The solid faces still occlude all background strokes.
export function drawing(scene: LondonScene, x: number, y: number, turn = false) {
  const { line, face, yaw, night, scale } = scene;
  const rise = 0.48 + 0.52 * scene.heightScale;
  const p = (u: number, v: number, z: number): MazeVertex => ({ x: x + (turn ? v : u), y: y + (turn ? u : v), z: z * rise });
  const path = (ink: string, ...pts: MazeVertex[]) => {
    for (let i = 1; i < pts.length; i++) line(pts[i - 1]!, pts[i]!, ink);
  };
  // Join hatch rows at alternating ends on a single flat patch. Do this
  // in world space so occlusion still breaks the line behind obstructions.
  function hatch(ink: string) {
    let previous: MazeVertex | undefined;
    let reverse = false;
    return (a: MazeVertex, b: MazeVertex) => {
      if (reverse) [a, b] = [b, a];
      if (previous) line(previous, a, ink);
      line(a, b, ink);
      previous = b;
      reverse = !reverse;
    };
  }
  const solid = (...pts: MazeVertex[]) => face(pts, 'architecture', false);
  const panel = (ink: string, ...pts: MazeVertex[]) => face(pts, ink);
  const side = Math.sign(turn ? Math.sin(yaw) : Math.cos(yaw)) || 1;
  const end = Math.sign(turn ? Math.cos(yaw) : Math.sin(yaw)) || 1;
  const fine = scale >= 7.8;
  const spacing = Math.max(0.043, 0.52 / scale) * (1.65 - 0.85 * night);
  function box(u: number, v: number, w: number, d: number, z: number, h: number, ink = 'architecture') {
    const corners = [
      [u - w / 2, v - d / 2],
      [u + w / 2, v - d / 2],
      [u + w / 2, v + d / 2],
      [u - w / 2, v + d / 2],
    ] as const;
    const top = corners.map(([a, b]) => p(a, b, h));
    panel(ink, ...top);
    const base = corners.map(([a, b]) => p(a, b, z));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      solid(base[i]!, base[j]!, top[j]!, top[i]!);
      path(ink, top[i]!, base[i]!, base[j]!);
    }
  }
  const arc = (fn: (t: number) => MazeVertex, n = 10) => Array.from({ length: n + 1 }, (_, i) => fn((i * Math.PI) / n));
  // A scalloped plume rises from the flue then drifts across the skyline.
  // Use small convex faces to knock out the roof detail behind the steam.
  function plume(origin: MazeVertex, size: number, ink: string) {
    if (scene.tilt >= Math.PI * 0.47) return; // Keep streets clear in plan view.
    const at = (u: number, v: number) => {
      const back = size * v * Math.sin(scene.tilt);
      return {
        x: origin.x - size * u * Math.cos(yaw) - back * Math.sin(yaw),
        y: origin.y + size * u * Math.sin(yaw) - back * Math.cos(yaw),
        z: origin.z + size * v * Math.cos(scene.tilt),
      };
    };
    const ribbon = (t: number, s: number) => {
      const a = t * 1.47;
      const r = (0.038 + 0.146 * t) * (1 + 0.25 * Math.sin(t * 35 + 1.8 * s)) * s;
      return at(1.26 * t * t + r * Math.cos(a), 0.7 * t + 0.08 * Math.sin(t * 3.5) - r * Math.sin(a));
    };
    const n = fine ? 32 : 20;
    for (let i = 0; i < n; i++) {
      const a = i / n,
        b = (i + 1) / n;
      solid(ribbon(a, -1), ribbon(a, 1), ribbon(b, 1), ribbon(b, -1));
      if (i < n - 2) path(ink, ribbon(a, -1), ribbon(b, -1));
      path(ink, ribbon(a, 1), ribbon(b, 1));
      if (fine && i % 9 < 5) path(ink, ribbon(a, 0.53), ribbon(b, 0.53));
    }
  }
  return { p, path, hatch, solid, panel, side, end, box, scale, fine, spacing, arc, night, plume };
}
export type Drawing = ReturnType<typeof drawing>;
