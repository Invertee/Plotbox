import type { MazeCell, IsometricMazeLayout } from './isometricMaze';
import { mixMazeVertex as mix, type MazeVertex } from './mazeProjection';

type BlockStyle = 'arcade' | 'citadel' | 'slabs';
interface Builder {
  half: number;
  heightScale: number;
  shading: boolean;
  centre: (cell: MazeCell) => MazeVertex;
  line: (a: MazeVertex, b: MazeVertex, channel?: string) => void;
  face: (vertices: MazeVertex[], channel?: string, outline?: boolean) => void;
  box: (x0: number, y0: number, x1: number, y1: number, bottom: number, top: number) => void;
  routes: Map<string, MazeVertex[]>;
}
const point = (x: number, y: number, z: number) => ({ x, y, z });
const height = (p: MazeVertex, z: number) => ({ ...p, z });
const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

// Each open port spans the full width of its block. Straight pieces, elbows,
// junctions and end caps share a continuous roof, with no seams across a passage.
export function drawMazeBlocks(layout: IsometricMazeLayout, theme: BlockStyle | 'mixed', draw: Builder, cells: MazeCell[]) {
  const { half: h, centre, line, face, box, routes, shading, heightScale } = draw;
  const surface = (corners: MazeVertex[]) => face(corners, 'architecture', false);
  const detail = (a: MazeVertex, b: MazeVertex) => line(a, b, 'detail');
  const rim = h * 0.19;

  // Wall-local coordinates run along an exposed edge, then into its roof.
  function wall(
    style: BlockStyle,
    a: MazeVertex,
    b: MazeVertex,
    options: {
      closeA?: boolean;
      closeB?: boolean;
      tower?: boolean;
      stairs?: boolean;
    } = {}
  ) {
    const { closeA, closeB, tower, stairs } = options;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const dx = (b.x - a.x) / length,
      dy = (b.y - a.y) / length;
    const at = (u: number, z: number, inset = 0) => point(a.x + dx * u - dy * inset, a.y + dy * u + dx * inset, z);
    const z = a.z;
    surface([a, b, at(length, 0), at(0, 0)]);
    line(a, b);
    line(at(0, 0), at(length, 0));
    const band = (level: number) => detail(at(0, level), at(length, level));
    const vertical = (u: number, lo: number, hi: number) => detail(at(u, lo), at(u, hi));
    const hatch = (lo: number, hi: number, spacing: number) => {
      for (let u = spacing * 0.5; u < length; u += spacing) line(at(u, lo), at(u, hi), 'shading');
    };
    if (style === 'arcade') {
      // A coping stone follows the inside of each turn. Short and long bays
      // have different numbers of arched recesses.
      if (!stairs) detail(at(closeA ? rim : 0, z, rim), at(length - (closeB ? rim : 0), z, rim));
      band(z - 0.12);
      const bays = Math.max(1, Math.round(length / (tower ? 0.46 : 0.34)));
      const pitch = length / bays;
      const radius = pitch * 0.32;
      const storeys = Math.max(1, Math.round((z - 0.13) / 0.72));
      for (let row = 0; row < storeys; row++) {
        const floor = (z - 0.12) / storeys;
        const lo = row * floor,
          hi = lo + floor;
        if (row) band(lo);
        const sill = lo + 0.1,
          spring = hi - 0.09 - radius;
        for (let bay = 0; bay < bays; bay++) {
          const u = (bay + 0.5) * pitch;
          vertical(u - radius, sill, spring);
          vertical(u + radius, sill, spring);
          detail(at(u - radius, sill), at(u + radius, sill));
          let p = at(u - radius, spring);
          for (let i = 1; i <= 6; i++) {
            const angle = (i * Math.PI) / 6;
            const q = at(u - Math.cos(angle) * radius, spring + Math.sin(angle) * radius);
            detail(p, q);
            p = q;
          }
          if (shading) {
            const strokes = Math.max(1, Math.round((2 * radius) / 0.07) - 1);
            for (let i = 1; i <= strokes; i++) {
              const du = radius * ((2 * i) / (strokes + 1) - 1);
              line(at(u + du, sill), at(u + du, spring + Math.sqrt(radius * radius - du * du)), 'shading');
            }
          }
        }
      }
    } else if (style === 'citadel') {
      const walk = z - 0.16;
      band(walk);
      const count = Math.max(1, Math.round(length / 0.44));
      const step = length / count;
      for (let i = 0; i < count; i++) {
        const u = (i + 0.5) * step;
        const p = at(u - step * 0.27, z),
          q = at(u + step * 0.27, z, rim * 1.35);
        if (!stairs)
          box(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y), z, z + (tower ? 0.29 : 0.16));
        for (let level = walk - 0.3; level > 0.18; level -= 0.8) {
          vertical(u, level - 0.14, level + 0.14);
          detail(at(u - 0.065, level + 0.03), at(u + 0.065, level + 0.03));
        }
      }
      if (z > 1.15) band(0.24);
      if (shading) hatch(0, walk, 0.115);
    } else {
      // Each floor is a projecting plate over recessed panelling.
      const floors = Math.max(1, Math.round(z / 0.65));
      const step = z / floors;
      for (let i = 0; i < floors; i++) {
        const hi = z - i * step,
          lo = hi - step;
        if (i) band(hi);
        band(hi - 0.15);
        const margin = Math.min(0.14, length * 0.2);
        const u = i % 2 === 0 ? margin : length - margin;
        vertical(u, lo, hi - 0.15);
        vertical(u + (i % 2 === 0 ? 0.09 : -0.09), lo, hi - 0.15);
        if (shading) hatch(lo, hi - 0.15, 0.105);
      }
    }
  }

  // The stair tread and its riser are actual faces so a low camera cannot
  // see through the stairs. Flat joints are rendered as a single long bay.
  function connect(style: BlockStyle, a: MazeVertex, b: MazeVertex, dx: number, dy: number) {
    const start = point(a.x + dx * h, a.y + dy * h, a.z),
      end = point(b.x - dx * h, b.y - dy * h, b.z);
    const side = (v: MazeVertex, d: number) => point(v.x - dy * d, v.y + dx * d, v.z);
    const steps = Math.ceil(Math.abs(end.z - start.z) / (0.115 * heightScale));
    if (!steps) {
      surface([side(start, -h), side(end, -h), side(end, h), side(start, h)]);
      wall(style, side(start, -h), side(end, -h));
      wall(style, side(end, h), side(start, h));
      return [a, start, end, b];
    }
    const route = [a, start];
    // Continue the facade under the stairs and draw the sloping stringer.
    const foot = Math.min(start.z, end.z) - 0.16;
    wall(style, side(height(start, foot), -h), side(height(end, foot), -h), { stairs: true });
    wall(style, side(height(end, foot), h), side(height(start, foot), h), { stairs: true });
    for (const offset of [-h, h]) {
      detail(side(height(start, start.z - 0.12), offset), side(height(end, end.z - 0.12), offset));
    }
    for (let i = 0; i < steps; i++) {
      const p = mix(start, end, i / steps),
        q = mix(start, end, (i + 1) / steps);
      const z = Math.max(p.z, q.z);
      const left = height(p, z),
        right = height(q, z);
      const edge = p.z < q.z ? p : q;
      face([side(left, -h), side(right, -h), side(right, h), side(left, h)]);
      face([side(edge, h), side(edge, -h), side(height(edge, z), -h), side(height(edge, z), h)]);
      for (const offset of [-h, h]) {
        const s = side(left, offset),
          t = side(right, offset);
        surface([s, t, height(t, foot), height(s, foot)]);
      }
      route.push(p.z < q.z ? left : right, q);
    }
    route.push(b);
    return route;
  }

  for (const cell of cells) {
    const c = centre(cell);
    // The height field creates contiguous districts without consuming maze randomness.
    const style = theme === 'mixed' ? (cell.tower ? 'citadel' : cell.level < 2 ? 'slabs' : 'arcade') : theme;
    const ports = directions.map(([dx, dy]) =>
      cell.neighbours.find((id) => {
        const n = layout.cells[id]!;
        return n.column === cell.column + dx && n.row === cell.row + dy;
      })
    );
    const corners = directions.map(([dx, dy]) => point(c.x + (dx + dy) * h, c.y + (dy - dx) * h, c.z));
    surface(corners);
    for (let i = 0; i < 4; i++) {
      const [dx, dy] = directions[i]!;
      const next = ports[i];
      const a = corners[i]!,
        b = corners[(i + 1) % 4]!;
      const previousClosed = ports[(i + 3) % 4] === undefined;
      const nextClosed = ports[(i + 1) % 4] === undefined;
      if (previousClosed === (next === undefined)) line(a, height(a, 0));
      if (next === undefined) {
        wall(style, a, b, { closeA: previousClosed, closeB: nextClosed, tower: cell.tower });
      } else {
        if (next > cell.id) routes.set(cell.id + ',' + next, connect(style, c, centre(layout.cells[next]!), dx, dy));
        if (style === 'arcade' && !previousClosed) {
          const p = point(a.x - dx * rim, a.y - dy * rim, a.z),
            q = point(a.x - dy * rim, a.y + dx * rim, a.z);
          const corner = point(p.x - dy * rim, p.y + dx * rim, a.z);
          detail(p, corner);
          detail(q, corner);
        }
      }
    }
  }
}
