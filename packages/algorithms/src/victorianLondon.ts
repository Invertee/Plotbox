import type { IsometricMazeLayout, MazeCell } from './isometricMaze';
import { drawing, dice, type Drawing, type LondonScene } from './victorianDrawing';
import { terrace } from './victorianTerraces';
import { viaduct } from './victorianRail';

type RandomSample = (salt: number) => number;

// Transverse courses of granite setts. Stagger the joints, breaking the
// mortar lines where light catches the worn crown of the carriageway.
function setts(d: Drawing, from: number, to: number, road: number, roll: RandomSample, salt: number, light: number) {
  const at = (x: number, y: number) => d.p(x, y, 0.002);
  const n = Math.max(2, Math.round((to - from) / (d.fine ? 0.113 : 0.186)));
  const step = (to - from) / n;
  const width = (road * 2) / (d.fine ? Math.max(3, Math.round((road * 2) / 0.19)) : 2);
  const dark = roll(salt) < d.night * 0.68;
  for (let i = 0; i < n; i++) {
    const rnd = (j: number) => roll(salt + 1 + i * 32 + j);
    const x = from + step * i;
    const next = x + step;
    const phase = i % 2 ? 0.5 : 0;
    const knots = [-road];
    for (let v = -road + width * (1 - phase); v < road - 0.065; v += width) {
      knots.push(v + (rnd(knots.length) - 0.5) * 0.038);
    }
    knots.push(road);
    for (let j = 1; j < knots.length; j++) {
      const a = knots[j - 1]!,
        b = knots[j]!;
      const middle = (a + b) * 0.5;
      const edge = Math.abs(middle) > road * 0.5;
      const pool = light * middle > 0 && Math.abs((from + to) * 0.5 - x) < 0.24;
      const wear = pool ? 0.56 : edge ? 0.045 : dark ? 0.09 : 0.23;
      const bend = (rnd(12 + j) - 0.5) * 0.017;
      if (rnd(6 + j) < wear) continue;
      if (d.fine && step * d.scale > 1.65) {
        // At larger scales the pen can resolve recessed joints between
        // individual stones. Vary the shoulder and wear on each sett.
        const inset = 0.38 / d.scale;
        const l = x + inset,
          r = next - inset,
          low = a + inset,
          high = b - inset;
        const radius = Math.min(0.018 + rnd(18 + j) * 0.014, (r - l) * 0.38, (high - low) * 0.37);
        const stone = [
          at(l + radius, low),
          at(r - radius, low + bend),
          at(r, low + radius),
          at(r, high - radius),
          at(r - radius, high),
          at(l + radius, high),
          at(l, high - radius),
          at(l, low + radius),
        ];
        if (rnd(24 + j) > wear + 0.12) stone.push(stone[0]!);
        else stone.splice(0, 2);
        d.path('cobbles', ...stone);
      } else {
        // Share mortar lines on small plots so neighbouring stones do
        // not turn into a solid patch of ink.
        d.path('cobbles', at(x, a), at(x + bend, middle), at(x, b));
        if (j < knots.length - 1 && rnd(18 + j) > wear) d.path('cobbles', at(x, b), at(next, b + bend));
        if (d.fine && dark && edge && !pool && rnd(j) > 0.56) {
          d.path('shadow', at(x + 0.036, a + 0.016), at(x + 0.032, middle));
        }
      }
    }
  }
}

function pavement(d: Drawing, from: number, to: number, kerb: number, outer: number, side: number, drain: boolean) {
  const at = (x: number, v: number) => d.p(x, v * side, 0.002);
  d.path('kerbs', at(from, kerb), at(to, kerb));
  d.path('pavement', at(from, outer), at(to, outer));
  const count = Math.max(2, Math.round((to - from) / 0.245));
  for (let i = 1; i < count; i++) {
    const x = from + ((to - from) * i) / count;
    d.path('pavement', at(x, kerb), at(x, outer));
  }
  if (!d.fine) return;
  const lip = kerb + 0.039;
  d.path('kerbs', at(from, lip), at(to, lip));
  if (drain) {
    const x = from + (to - from) / count;
    for (let i = -2; i <= 2; i++) d.path('shadow', at(x + 0.039 * i, lip), at(x + 0.039 * i, outer));
  }
}

function gasLamp(d: Drawing, x: number, y: number) {
  const { p, path, panel, box, arc, night, solid } = d;
  const at = (u: number, z: number) => p(x + u, y, z);
  box(x, y, 0.088, 0.088, 0, 0.105, 'gaslamp');
  path('gaslamp', at(0, 0.105), at(0, 0.53));
  path('gaslamp', at(-0.085, 0.43), at(0.085, 0.43));
  const rim = [
    p(x - 0.082, y - 0.082, 0.74),
    p(x + 0.082, y - 0.082, 0.74),
    p(x + 0.082, y + 0.082, 0.74),
    p(x - 0.082, y + 0.082, 0.74),
  ];
  const foot = rim.map((q) => ({ x: (q.x + at(0, 0).x) / 2, y: (q.y + at(0, 0).y) / 2, z: at(0, 0.53).z }));
  for (let j = 0; j < 4; j++) {
    panel('gaslamp', rim[j]!, rim[(j + 1) % 4]!, at(0, 0.815));
    solid(rim[j]!, rim[(j + 1) % 4]!, foot[(j + 1) % 4]!, foot[j]!);
    path('gaslamp', rim[j]!, foot[j]!, foot[(j + 1) % 4]!);
  }
  path('gaslamp', at(0, 0.815), at(0, 0.87));
  path('lamplight', p(x, y + d.side * 0.062, 0.57), p(x, y + d.side * 0.083, 0.7));
  if (night > 0.55 && d.fine) {
    for (const s of [-1, 1]) {
      path('lamplight', at(0.135 * s, 0.655), at(0.205 * s, 0.665));
      path('lamplight', at(0.12 * s, 0.57), at(0.16 * s, 0.525));
    }
    path('lamplight', ...arc((t) => p(x + 0.19 * Math.cos(t), y - Math.sign(y) * 0.15 * Math.sin(t), 0.005), 6));
  }
}

// A small silhouette in a top hat and overcoat. Face the cutout toward
// the viewer so it remains readable when the streets turn edge-on.
function walker(d: Drawing, scene: LondonScene, x: number, y: number, turn: boolean) {
  const { path, panel, p } = d;
  const at = (u: number, z: number) =>
    p(
      x + u * (turn ? -Math.sin(scene.yaw) : Math.cos(scene.yaw)),
      y + u * (turn ? Math.cos(scene.yaw) : -Math.sin(scene.yaw)),
      z
    );
  path('walker', at(-0.07, 0), at(-0.025, 0.16), at(0.022, 0.16), at(0.074, 0));
  panel('walker', at(-0.082, 0.115), at(-0.055, 0.325), at(0.05, 0.325), at(0.085, 0.115));
  path('walker', at(-0.05, 0.31), at(-0.095, 0.183), at(-0.08, 0.05));
  path('walker', at(-0.036, 0.325), at(-0.036, 0.435), at(0.036, 0.435), at(0.036, 0.325));
  path('walker', at(-0.07, 0.393), at(0.07, 0.393));
  for (const u of [-0.033, 0, 0.033]) path('walker', at(u, 0.115), at(u, 0.325));
  path('walker', p(x - 0.27, y - 0.07, 0.002), p(x + 0.07, y, 0.002));
}

export function drawVictorianLondon(layout: IsometricMazeLayout, cells: MazeCell[], scene: LondonScene) {
  const { pitch: P, centre, seed } = scene;
  const index = new Map(layout.cells.map((c) => [c.column + ',' + c.row, c]));
  const at = (i: number, j: number) => index.get(i + ',' + j);
  const linked = (a?: MazeCell, b?: MazeCell) => !!a && !!b && a.neighbours.includes(b.id);
  const railway = scene.railway !== 'none';
  const route = new Map((scene.showSolution ? layout.solution : []).map((id, order) => [id, order]));
  const band = Math.max(1, Math.floor((layout.rows - 2) * 0.46));
  const road = 0.34 / scene.width;
  const setback = road + 0.14;
  const cardinal = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  let min = Infinity,
    max = -Infinity;
  for (const cell of cells) {
    const { column: i, row: j } = cell;
    const c = centre(cell);
    const d = drawing(scene, c.x, c.y);
    const roll = dice(seed, i, j);
    min = Math.min(min, i);
    max = Math.max(max, i);
    const open = cardinal.map(([dx, dy]) => linked(cell, at(i + dx, j + dy)));
    // Continue the dominant street surface through the intersection.
    // An indicated route needs a strip of clear paper along its centre.
    const vertical = Number(open[1]) + Number(open[3]) > Number(open[0]) + Number(open[2]);
    const junction = vertical ? drawing(scene, c.x, c.y, true) : d;
    const marker = scene.showEndpoints && (cell.id === layout.start || cell.id === layout.exit);
    if (!marker && !route.has(cell.id)) setts(junction, -road, road, road, roll, 350, 0);
    for (const [index, [dx, dy]] of cardinal.entries()) {
      const edge = (u: number, v: number) => d.p(dx * u - dy * v, dy * u + dx * v, 0.002);
      // A quarter-circle return meets both kerbs tangentially at each
      // inside corner. A blocked port gets a continuous flagged footway.
      const next = open[(index + 1) % 4];
      for (const kerb of d.fine ? [road, road + 0.039] : [road]) {
        if (open[index] && next) {
          const r = setback - kerb;
          d.path('kerbs', ...d.arc((t) => edge(setback - r * Math.sin(t / 2), setback - r * Math.cos(t / 2)), 5));
        } else if (open[index] || next) {
          d.path('kerbs', edge(open[index] ? setback : kerb, open[index] ? kerb : setback), edge(kerb, kerb));
        }
        if (!open[index]) d.path('kerbs', edge(kerb, -kerb), edge(kerb, kerb));
      }
      if (!open[index]) {
        d.path('pavement', edge(setback, -setback), edge(setback, setback));
        for (let j = -1; j <= 1; j++) d.path('pavement', edge(road, road * j * 0.66), edge(setback, road * j * 0.66));
        continue;
      }
      if (dx < 0 || dy < 0) continue;
      const other = at(i + dx, j + dy)!;
      const b = centre(other);
      scene.routes.set(
        Math.min(cell.id, other.id) + ',' + Math.max(cell.id, other.id),
        cell.id < other.id ? [c, b] : [b, c]
      );
      const along = drawing(scene, c.x, c.y, dy === 1);
      const salt = dx ? 130 : 230;
      const underArch = dy && railway && j === band;
      const lamp = roll(salt) < scene.lamps && !underArch;
      const side = roll(salt + 1) < 0.5 ? 1 : -1;
      const walk = (road + setback) * 0.5;
      if (scene.walkers && roll(salt + 3) < 0.13 && !underArch) walker(along, scene, P * 0.5, -side * walk, !!dy);
      const start = route.get(cell.id),
        end = route.get(other.id);
      if (start === undefined || end === undefined || Math.abs(start - end) !== 1)
        setts(along, road, P - road, road, roll, dx ? 700 : 1100, lamp ? side : 0);
      for (const s of [-1, 1]) {
        pavement(along, setback, P - setback, road, setback, s, roll(salt + 5 + s) < 0.16);
      }
      if (lamp) gasLamp(along, P * 0.5, side * walk);
    }

    // A building occupies a plot between four intersections. Extend the
    // terrace along missing roads, never across a live passage.
    if (railway && j === band) continue;
    const east = at(i + 1, j),
      south = at(i, j + 1),
      far = at(i + 1, j + 1);
    if (!east || !south || !far) continue;
    const left = linked(cell, south),
      right = linked(east, far),
      top = linked(cell, east),
      bottom = linked(south, far);
    const turn = Number(left) + Number(right) + roll(1) > Number(top) + Number(bottom) + 0.5;
    const x0 = left || turn ? setback : 0.02,
      x1 = P - (right || turn ? setback : 0.02);
    const y0 = top || !turn ? setback : 0.02,
      y1 = P - (bottom || !turn ? setback : 0.02);
    terrace(
      scene,
      c.x + (x0 + x1) / 2,
      c.y + (y0 + y1) / 2,
      x1 - x0,
      y1 - y0,
      turn,
      roll,
      roll(2) < scene.industry,
      cell.level
    );
  }
  if (railway && cells.length) viaduct(scene, band, layout.columns, min, max);
}
