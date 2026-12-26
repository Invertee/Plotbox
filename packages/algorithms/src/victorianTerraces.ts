import { drawing, type Drawing, type LondonScene } from './victorianDrawing';

type Roll = (salt: number) => number;

// Slate pitches meet at a shared ridge. The darker plane gets close courses
// and the gable gets diagonal cuts like an engraved shadow.
function roof(d: Drawing, half: number, depth: number, wall: number, rise: number, offset = 0) {
  const { p, path, panel, spacing, night, side, end } = d;
  const eave = (x: number, s: number) => p(x, offset + depth * s, wall);
  const ridge = (x: number) => p(x, offset, wall + rise);
  for (const s of [-1, 1]) {
    panel('slate', eave(-half, s), eave(half, s), ridge(half), ridge(-half));
    panel('architecture', eave(s * half, -1), eave(s * half, 1), ridge(s * half));
    if (!night) continue;
    const n = Math.floor((Math.hypot(depth, rise) / spacing) * (s === side ? 1.28 : 0.72));
    const course = d.hatch('slate');
    for (let j = 1; j < n; j++) {
      const f = j / n;
      course(
        p(-half + 0.035, offset + s * depth * f, wall + rise * (1 - f)),
        p(half - 0.035, offset + s * depth * f, wall + rise * (1 - f))
      );
    }
  }
  for (let v = -depth + spacing; v < depth; v += spacing) {
    if (night)
      path('shadow', p(end * half, offset + v, wall), p(end * half, offset + v, wall + rise * (1 - Math.abs(v) / depth)));
  }
}

function stack(d: Drawing, u: number, v: number, base: number, height: number, industrial = false) {
  const { box, p, path, end, spacing, night } = d;
  const w = industrial ? 0.21 : 0.14;
  box(u, v, w, w, base, height, industrial ? 'factory' : 'architecture');
  box(u, v, w + 0.06, w + 0.06, height, height + 0.065, 'brick');
  if (!industrial) {
    for (const i of [-1, 1]) path('pots', p(u + i * 0.044, v, height + 0.065), p(u + i * 0.044, v, height + 0.15));
  } else {
    for (const z of [height - 0.12, height - 0.24]) {
      path(
        'brick',
        p(u - w / 2, v - w / 2, z),
        p(u + w / 2, v - w / 2, z),
        p(u + w / 2, v + w / 2, z),
        p(u - w / 2, v + w / 2, z),
        p(u - w / 2, v - w / 2, z)
      );
    }
  }
  if (night)
    for (let t = -w / 2 + spacing; t < w / 2 - 0.012; t += spacing)
      path('shadow', p(u + (end * w) / 2, v + t, base), p(u + (end * w) / 2, v + t, height));
}

function opening(
  d: Drawing,
  at: (u: number, z: number) => ReturnType<Drawing['p']>,
  u: number,
  z: number,
  w: number,
  h: number,
  lit: boolean,
  arch = false
) {
  const { path, arc, spacing, fine, night } = d;
  const r = w / 2,
    top = z + h - (arch ? r : 0);
  const crown = arch ? arc((t) => at(u - r * Math.cos(t), top + r * Math.sin(t)), 6) : [at(u - r, top), at(u + r, top)];
  path('windows', at(u - r, z), ...crown, at(u + r, z), at(u - r, z));
  if (lit) {
    path('lamplight', at(u, z), at(u, z + h));
    if (fine || arch) path('lamplight', at(u - r, top - 0.07), at(u + r, top - 0.07));
  } else if (night) {
    const n = Math.max(2, Math.round(w / spacing));
    for (let i = 1; i < n; i++) {
      const x = (w * i) / n - r;
      path('shadow', at(u + x, z), at(u + x, top + (arch ? Math.sqrt(r * r - x * x) : 0)));
    }
  }
}

export function terrace(
  scene: LondonScene,
  x: number,
  y: number,
  w: number,
  h: number,
  turn: boolean,
  roll: Roll,
  industrial: boolean,
  level: number
) {
  const d = drawing(scene, x, y, turn);
  const { p, side, end, box, path, spacing, fine, night } = d;
  const half = (turn ? h : w) / 2,
    depth = (turn ? w : h) / 2;
  const floors = industrial ? 2 : level >= 3 && roll(4) > 0.34 ? 3 : 2;
  const storey = industrial ? 0.45 : 0.335;
  const wall = 0.08 + floors * storey;
  const bays = Math.max(1, Math.round((half * 2) / (industrial ? 0.345 : 0.54)));
  const pitch = (half * 2) / bays;
  box(0, 0, 2 * half, 2 * depth, 0, wall);
  const front = (u: number, z: number) => p(u, side * depth, z);
  const gable = (v: number, z: number) => p(end * half, v, z);
  for (const z of [0.065, wall - 0.065]) {
    path('brick', front(-half, z), front(half, z));
    path('brick', gable(-depth, z), gable(depth, z));
  }
  if (night) {
    const vertical = d.hatch('shadow');
    for (let v = -depth + spacing; v < depth - 0.01; v += spacing) {
      vertical(gable(v, 0.1), gable(v, wall - 0.1));
    }
    if (night > 0.6) {
      const horizontal = d.hatch('shadow');
      for (let z = 0.12; z < wall - 0.1; z += spacing * 1.35) {
        horizontal(gable(-depth + 0.035, z), gable(depth - 0.035, z));
      }
    }
    // A deep cornice shadow and patches of weathered brick.
    if (night > 0.45) {
      const cornice = d.hatch('shadow');
      const n = Math.ceil((half * 2) / spacing);
      for (let k = 1; k < n; k++) {
        const u = half * ((2 * k) / n - 1);
        cornice(front(u, wall - 0.012), front(u - 0.02, wall - 0.087));
      }
    }
    if (night > 0.65 && fine) {
      for (let k = 0; k < 7; k++) {
        const u = (half - 0.085) * (roll(140 + k) * 2 - 1);
        const z = storey * ((k % floors) + 1);
        path('masonry', front(u - 0.06, z), front(u + 0.06, z));
      }
    }
  }
  for (let i = 0; i < bays; i++) {
    const u = -half + pitch * (i + 0.5);
    if (i) path('masonry', front(u - pitch / 2, 0), front(u - pitch / 2, wall));
    // Shadow falling from the eaves, broken by the light from each floor.
    // Leave clear paper around the window surrounds.
    if (night > 0.55 && roll(180) < night * 0.76) {
      for (let j = 0; j < floors; j++) {
        const y = storey * j;
        const inset = industrial ? 0.36 : 0.39;
        for (const s of [-1, 1]) {
          for (let dx = pitch * inset; dx < pitch * 0.49; dx += spacing) {
            path('shadow', front(u + s * dx, y + 0.06), front(u + s * dx, y + storey + 0.04));
          }
        }
        if (j > 0 || industrial) {
          for (let z = y + (industrial ? 0.41 : 0.25) + spacing; z < y + storey + 0.045; z += spacing) {
            path('shadow', front(u - pitch * inset, z), front(u + pitch * inset, z));
          }
        }
      }
    }
    if (industrial) {
      for (let j = 0; j < floors; j++)
        opening(d, front, u, 0.11 + j * storey, pitch * 0.64, 0.3, roll(30 + i * 3 + j) > 0.79, true);
      path('brick', front(u - pitch / 2, storey + 0.035), front(u + pitch / 2, storey + 0.035));
    } else {
      // Alternating pairs of doors, fanlights, sash windows and party stacks.
      const hand = i % 2 ? -1 : 1;
      const door = u + hand * pitch * 0.238,
        window = u - hand * pitch * 0.19;
      const r = pitch * 0.125;
      path(
        'brick',
        front(door - r, 0),
        front(door - r, 0.23),
        front(door, 0.275),
        front(door + r, 0.23),
        front(door + r, 0)
      );
      if (fine) path('brick', front(door, 0.065), front(door, 0.21));
      opening(d, front, window, 0.095, pitch * 0.32, 0.17, roll(i + 13) > 0.65);
      for (let j = 1; j < floors; j++) {
        const z = 0.07 + storey * j;
        if (fine)
          for (const dx of [-0.22, 0.22])
            opening(d, front, u + pitch * dx, z, pitch * 0.235, 0.17, roll(i * 7 + j + (dx > 0 ? 30 : 50)) > 0.76);
        else opening(d, front, u, z, pitch * 0.43, 0.16, roll(i + j + 12) > 0.66);
      }
      if (night) path('shadow', front(u - pitch * 0.43, 0.31), front(u + pitch * 0.43, 0.31));
    }
  }
  if (industrial) {
    // Twin foundry roofs with a tall banded flue.
    for (const s of [-1, 1]) roof(d, half, depth / 2, wall, 0.2, (depth * s) / 2);
    const flue = 1.55 + roll(5) * 0.66;
    stack(d, -half + 0.17, -depth * 0.45, wall, flue, true);
    if (roll(83) < 0.32 && night > 0.25)
      d.plume(p(-half + 0.17, -depth * 0.45, flue + 0.065), 0.72 + roll(84) * 0.33, 'smoke');
    if (roll(9) > 0.65) stack(d, half - 0.17, -depth * 0.45, wall, 1.53, true);
  } else {
    const rise = 0.18 + depth * 0.16;
    roof(d, half, depth, wall, rise);
    for (let i = 0; i < bays; i += 2) stack(d, -half + 0.12 + i * pitch, 0, wall + rise - 0.06, wall + rise + 0.16);
    if (roll(96) < 0.06 && night > 0.55) d.plume(p(-half + 0.12, 0, wall + rise + 0.3), 0.56, 'smoke');
    if (fine && roll(8) > 0.62) {
      const u = half - 0.24,
        v = side * depth * 0.57;
      box(u, v, 0.21, 0.19, wall, wall + rise * 0.87);
      path('lamplight', p(u, v + side * 0.095, wall + rise * 0.59), p(u, v + side * 0.095, wall + rise * 0.8));
    }
  }
}
