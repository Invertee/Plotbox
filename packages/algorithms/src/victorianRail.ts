import { drawing, type Drawing, type LondonScene } from './victorianDrawing';

const deck = 1.09;
const rail = deck + 0.055;

// The spandrels are strips with an open underside. A street can pass
// under each span without being hidden by an invisible solid rectangle.
function span(d: Drawing, length: number) {
  const { p, path, box, solid, side, end, spacing, night } = d;
  const r = length / 2 - 0.135,
    half = 0.335;
  box(0, 0, length, 0.78, deck - 0.12, deck, 'railway');
  for (const s of [-1, 1]) {
    box(s * (r + 0.0675), 0, 0.135, half * 2, 0, deck - 0.12, 'railway');
    box(s * (r + 0.0675), 0, 0.155, 0.72, 0.34, 0.41, 'brick');
    if (night && s === -end) {
      const shade = d.hatch('shadow');
      for (let v = -half + spacing; v < half; v += spacing) shade(p(s * r, v, 0.02), p(s * r, v, 0.32));
    }
  }
  const steps = 12;
  const edge = (i: number, s: number, out = 0) => {
    const t = (i / steps) * Math.PI;
    return p(-(r + out) * Math.cos(t), s * half, 0.41 + (0.445 + out) * Math.sin(t));
  };
  for (let i = 0; i < steps; i++) {
    for (const s of [-1, 1]) {
      const a = edge(i, s),
        b = edge(i + 1, s);
      solid(a, b, { ...b, z: p(0, 0, deck - 0.12).z }, { ...a, z: p(0, 0, deck - 0.12).z });
      path('railway', a, b);
      if (s === side) {
        path('brick', edge(i, s, 0.075), edge(i + 1, s, 0.075));
        if (d.fine || !(i % 2)) path('brick', a, edge(i, s, 0.075));
      }
    }
    solid(edge(i, -1), edge(i + 1, -1), edge(i + 1, 1), edge(i, 1));
    if (night && Math.sign(Math.cos((Math.PI * i) / steps)) === end) path('shadow', edge(i, -1), edge(i, 1));
  }
}

// Low stone coping, capped masonry piers and iron railings along both edges.
// Leave openings between the uprights so the running gear remains visible.
function parapets(d: Drawing, length: number, first: boolean) {
  const { p, path, box, fine } = d;
  const l = length / 2;
  for (const s of [-1, 1]) {
    const v = s * 0.355;
    box(0, v, length, 0.07, deck, deck + 0.082, 'parapet');
    const at = (x: number, z: number) => p(x, v, deck + z);
    for (const x of first ? [-l, l] : [l]) {
      box(x, v, 0.105, 0.096, deck + 0.082, deck + 0.296, 'parapet');
      box(x, v, 0.14, 0.122, deck + 0.296, deck + 0.34, 'brick');
    }
    path('parapet', at(-l + 0.0525, 0.248), at(l - 0.0525, 0.248));
    const n = fine ? 13 : 7;
    for (let j = 1; j < n; j++) {
      const x = -l + (length * j) / n;
      path('parapet', at(x, 0.082), at(x, 0.248));
    }
  }
}

function wheel(d: Drawing, x: number, r: number, driver = false) {
  const { p, side, path, arc, panel } = d;
  const at = (u: number, z: number) => p(x + u, side * 0.18, rail + r + z);
  panel('train', ...arc((t) => at(r * Math.cos(2 * t), r * Math.sin(2 * t)), driver ? 20 : 14).slice(0, -1));
  if (d.fine) path('train', ...arc((t) => at(0.033 * Math.cos(2 * t), 0.033 * Math.sin(2 * t)), 8));
  if (driver && d.fine) {
    for (let j = 0; j < 3; j++) {
      const x = r * Math.cos((j * Math.PI) / 3),
        y = r * Math.sin((j * Math.PI) / 3);
      path('train', at(-x, -y), at(x, y));
    }
  }
}

// The wheels and coupling rods stand proud of the dark frame.
function chassis(d: Drawing, length: number, top: number) {
  d.box(0, 0, length, 0.29, rail + 0.086, rail + top, 'train');
  const shade = d.hatch('shadow');
  for (let z = 0.104; z < top; z += 0.04) {
    shade(d.p(-length / 2, 0.145 * d.side, rail + z), d.p(length / 2, 0.145 * d.side, rail + z));
  }
}

// Shallow bowed carriage roofs with rolled eaves, also used on the cab.
function coachRoof(d: Drawing, x: number, length: number, z: number, ink: string) {
  const { p, solid, path, panel } = d;
  const l = length / 2;
  const bow = (u: number) =>
    Array.from({ length: 7 }, (_, i) => {
      const t = (i - 3) / 3;
      return p(x + u, t * 0.232, rail + z + 0.08 * (1 - t * t));
    });
  const a = bow(-l),
    b = bow(l);
  for (let i = 0; i < 6; i++) solid(a[i]!, a[i + 1]!, b[i + 1]!, b[i]!);
  for (const end of [a, b]) panel(ink, ...end);
  for (const i of [0, 6, d.side > 0 ? 5 : 1]) path(ink, a[i]!, b[i]!);
  if (length > 1 && d.fine) {
    for (const u of [-l * 0.57, l * 0.57]) path(ink, ...bow(u));
    for (const u of [-0.52, 0, 0.52]) d.box(x + u, 0, 0.114, 0.124, rail + z + 0.08, rail + z + 0.122, ink);
  }
}

function carriage(d: Drawing) {
  const { box, p, path, side, fine, night } = d;
  chassis(d, 1.24, 0.15);
  for (const x of [-0.49, 0.49]) wheel(d, x, 0.11);
  box(0, 0, 1.4, 0.35, rail + 0.147, rail + 0.2, 'train');
  box(0, 0, 1.36, 0.4, rail + 0.2, rail + 0.568, 'carriage');
  coachRoof(d, 0, 1.44, 0.568, 'carriage');
  const at = (u: number, z: number) => p(u, side * 0.2, rail + z);
  path('brick', at(-0.68, 0.302), at(0.68, 0.302));
  // Compartment doors with a recessed panel below each sash.
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.262;
    const pane = (u: number, z: number) => at(x + u, z);
    path('carriage', pane(-0.087, 0.35), pane(-0.087, 0.503), pane(0.087, 0.503), pane(0.087, 0.35), pane(-0.087, 0.35));
    if (i === -1 || i === 2) {
      path('lamplight', pane(0, 0.35), pane(0, 0.503));
    } else if (night) {
      const shade = d.hatch('shadow');
      for (const u of fine ? [-0.045, 0, 0.045] : [0]) shade(pane(u, 0.35), pane(u, 0.503));
    }
    if (fine) path('brick', pane(-0.087, 0.302), pane(-0.087, 0.235), pane(0.087, 0.235), pane(0.087, 0.302));
    if (i < 2) path('carriage', pane(0.131, 0.2), pane(0.131, 0.568));
  }
}

function tender(d: Drawing) {
  const { p, box, panel, side, path } = d;
  chassis(d, 0.63, 0.15);
  for (const x of [-0.23, 0.23]) wheel(d, x, 0.105);
  box(0, 0, 0.74, 0.35, rail + 0.15, rail + 0.2, 'train');
  box(0, 0, 0.69, 0.395, rail + 0.2, rail + 0.416, 'train');
  const at = (x: number, z: number) => p(x, 0.198 * side, rail + z);
  path('brick', at(-0.28, 0.37), at(-0.28, 0.25), at(0.28, 0.25), at(0.28, 0.37), at(-0.28, 0.37));
  // The coal bunker sits immediately behind the cab.
  const coal = (x: number, z: number) => p(x, 0, rail + z);
  panel('train', coal(-0.31, 0.416), coal(-0.19, 0.5), coal(0.04, 0.55), coal(0.22, 0.51), coal(0.32, 0.416));
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 0.059;
    path('shadow', coal(x, 0.416), coal(x + 0.04, 0.47 + 0.024 * (i % 2)));
  }
}

function engine(d: Drawing) {
  const { p, path, box, panel, arc, side, solid, fine } = d;
  const at = (x: number, z: number) => p(x, side * 0.203, rail + z);
  // Coupled driving wheels, leading axle, footplate and buffer beam.
  for (const x of [-0.6, -0.235, 0.13]) wheel(d, x, 0.167, true);
  wheel(d, 0.58, 0.108);
  path('train', at(-0.6, 0.13), at(0.13, 0.13), at(0.405, 0.235));
  chassis(d, 1.46, 0.27);
  box(0, 0, 1.6, 0.36, rail + 0.27, rail + 0.32, 'train');
  box(0.795, 0, 0.081, 0.43, rail + 0.16, rail + 0.296, 'brick');
  for (const s of [-1, 1]) box(0.877, s * 0.126, 0.084, 0.075, rail + 0.19, rail + 0.254, 'train');
  box(-0.563, 0, 0.474, 0.406, rail + 0.32, rail + 0.76, 'train');
  coachRoof(d, -0.563, 0.57, 0.76, 'train');
  for (const x of [-0.67, -0.46]) {
    path('train', at(x - 0.066, 0.49), at(x - 0.066, 0.693), at(x + 0.066, 0.693), at(x + 0.066, 0.49), at(x - 0.066, 0.49));
    path('lamplight', at(x, 0.49), at(x, 0.693));
  }
  const shade = d.hatch('shadow');
  for (let i = 0; i < 8; i++) shade(at(-0.763 + i * 0.055, 0.332), at(-0.763 + i * 0.055, 0.441));
  // A dark iron boiler with a highlight along its crown and raised bands.
  const ring = (u: number, r = 0.188) => arc((t) => p(u, r * Math.cos(t * 2), rail + 0.515 + r * Math.sin(t * 2)), 32);
  const a = ring(-0.326),
    b = ring(0.74);
  for (let i = 0; i < 32; i++) {
    solid(a[i]!, a[i + 1]!, b[i + 1]!, b[i]!);
    if (i < 6 || i > 10) path('train', a[i]!, b[i]!);
  }
  panel('train', ...b.slice(0, -1));
  for (const u of [-0.19, 0.2, 0.435]) path('train', ...ring(u));
  path('train', ...ring(0.744, 0.135));
  path('lamplight', ...ring(0.747, 0.044));
  // Turn a flared funnel and a small steam dome from circular sections.
  function fitting(u: number, profile: [number, number][]) {
    const rings = profile.map(([z, r]) => arc((t) => p(u + r * Math.cos(2 * t), r * Math.sin(2 * t), rail + z), 12));
    for (let i = 1; i < rings.length; i++) {
      const lo = rings[i - 1]!,
        hi = rings[i]!;
      for (let j = 0; j < 12; j++) {
        solid(lo[j]!, lo[j + 1]!, hi[j + 1]!, hi[j]!);
        if (fine || j % 2 === 0) path('train', lo[j]!, hi[j]!);
      }
    }
    panel('train', ...rings.at(-1)!.slice(0, -1));
  }
  fitting(0.56, [
    [0.625, 0.126],
    [0.73, 0.077],
    [0.925, 0.091],
    [0.98, 0.137],
    [1.024, 0.137],
  ]);
  fitting(-0.01, [
    [0.64, 0.11],
    [0.799, 0.105],
    [0.854, 0.052],
  ]);
  d.plume(p(0.56, 0, rail + 1.024), 0.83, 'steam');
}

export function viaduct(scene: LondonScene, row: number, columns: number, min: number, max: number) {
  const y = (row + 0.5) * scene.pitch,
    P = scene.pitch;
  for (let i = min; i <= max; i++) {
    const d = drawing(scene, i * P, y);
    span(d, P);
    parapets(d, P, i === min);
    for (const s of [-1, 1]) {
      d.path('railway', d.p(-P / 2, s * 0.113, rail), d.p(P / 2, s * 0.113, rail));
    }
    for (let j = 0; j < 10; j++) {
      const x = P * ((j + 0.5) / 10 - 0.5);
      d.path('railway', d.p(x, -0.17, deck + 0.025), d.p(x, 0.17, deck + 0.025));
    }
  }
  // Keep the saved option key for projects made with the original train shed.
  if (scene.railway !== 'station') return;
  const count = Math.max(2, Math.min(4, Math.floor((columns - 2) * 0.55)));
  const x = ((columns - 1) * P) / 2 + 0.37 + count * 0.77;
  const loco = drawing(scene, x, y);
  engine(loco);
  tender(drawing(scene, x - 1.273, y));
  for (let i = 0; i < count; i++) carriage(drawing(scene, x - 2.48 - i * 1.54, y));
  // Paired buffers between the engine, tender and each carriage.
  const couple = (from: number, to: number) => {
    for (const s of [-1, 1]) loco.box((from + to) / 2, s * 0.126, to - from, 0.06, rail + 0.145, rail + 0.199, 'train');
  };
  couple(-0.903, -0.8);
  couple(-1.78, -1.643);
  for (let i = 1; i < count; i++) {
    const rear = -2.48 - (i - 1) * 1.54 - 0.7;
    couple(rear - 0.14, rear);
  }
}
