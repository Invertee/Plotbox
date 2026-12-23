import type { IsometricSettings, Point, SourcePath } from '@plotter/core';

// Cityscape tiles span 50 units along both ground axes. Swapping the axes
// mirrors a vehicle across the street while keeping its roof and wheels upright.
export const ink = '#343750',
  blue = '#579cad',
  rose = '#db829c',
  shade = '#9697bd',
  gold = '#cea35e',
  green = '#7d9e86';
export const paper = '#fff5df';
type XYZ = [number, number, number];
type XY = [number, number];
export type Project = (u: number, v: number) => Point;

export function detailHash(u: number, v: number, seed: number) {
  let a = Math.imul(u, 0x41c64e6d) ^ Math.imul(v, 0x4c957f2d) ^ Math.imul(seed, 0x9e3779b1);
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d);
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b);
  return (a ^ (a >>> 16)) >>> 0;
}

export class StreetArt {
  paths: SourcePath[] = [];
  private origin: Point;
  private stepX: number;
  private stepY: number;
  constructor(
    project: Project,
    u: number,
    v: number,
    private mirror = false
  ) {
    this.origin = project(u, v);
    const edge = project(u + 1, v);
    this.stepX = (edge.x - this.origin.x) / 50;
    this.stepY = (edge.y - this.origin.y) / 50;
  }
  point([u, v, z]: XYZ): Point {
    return {
      x: this.origin.x + (u - v) * this.stepX * (this.mirror ? -1 : 1),
      y: this.origin.y + (u + v - 2 * z) * this.stepY,
    };
  }
  path(points: Point[], stroke = ink, fill = 'none', closed = false) {
    this.paths.push({ id: 'detail-' + this.paths.length, points, stroke, fill, closed, paper: fill === paper });
  }
  line(points: XYZ[], stroke = ink) {
    this.path(
      points.map((p) => this.point(p)),
      stroke
    );
  }
  face(points: XYZ[], fill = paper, stroke = ink) {
    this.path(
      points.map((p) => this.point(p)),
      stroke,
      fill,
      true
    );
  }
  // Small upright details, in the picture plane, anchored to a ground point.
  upright(at: XYZ, points: XY[], stroke = ink, fill = 'none') {
    const origin = this.point(at),
      unit = this.stepY * 2;
    this.path(
      points.map(([x, y]) => ({ x: origin.x + x * unit * (this.mirror ? -1 : 1), y: origin.y - y * unit })),
      stroke,
      fill,
      fill !== 'none'
    );
  }
  oval(at: XYZ, rx: number, ry: number, fill = paper, stroke = ink) {
    this.upright(
      at,
      Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8;
        return [Math.cos(a) * rx, Math.sin(a) * ry];
      }),
      stroke,
      fill
    );
  }
  box(u: number, v: number, z: number, w: number, d: number, h: number, front = paper, side = shade, roof = paper) {
    this.face(
      [
        [u, v + d, z],
        [u + w, v + d, z],
        [u + w, v + d, z + h],
        [u, v + d, z + h],
      ],
      front
    );
    this.face(
      [
        [u + w, v, z],
        [u + w, v + d, z],
        [u + w, v + d, z + h],
        [u + w, v, z + h],
      ],
      side
    );
    this.face(
      [
        [u, v, z + h],
        [u + w, v, z + h],
        [u + w, v + d, z + h],
        [u, v + d, z + h],
      ],
      roof
    );
  }
}

const accents = [rose, blue, gold, green, shade];
export function person(d: StreetArt, u: number, v: number, variant: number, z = 0, size = 1) {
  const p: XYZ = [u, v, z];
  const direction = variant % 2 ? -1 : 1;
  const pose = (coords: XY[], stroke = ink, fill = 'none') =>
    d.upright(
      p,
      coords.map(([x, y]) => [x * size * direction, y * size]),
      stroke,
      fill
    );
  const stride = variant % 3 === 0 ? 0.8 : 1.9;
  pose([
    [-stride - 0.7, 0],
    [-stride, 0],
    [-0.4, 4.7],
    [0.6, 4.7],
    [stride, 0],
    [stride + 0.7, 0],
  ]);
  pose([
    [-2.4, 5.1],
    [-1.2, 7.8],
    [1.2, 7.8],
    [2.4, 6.1],
    [3.4, 6.3],
  ]);
  const hip = variant % 4 === 0 ? 2.1 : 1.4;
  pose(
    [
      [-hip, 4.1],
      [-1.25, 8],
      [0, 8.6],
      [1.3, 7.8],
      [hip, 4.1],
    ],
    'none',
    accents[variant % 5]
  );
  d.oval([u, v, z + 9.9 * size], 1.35 * size, 1.48 * size, paper, ink);
  if (variant % 3 === 0)
    pose(
      [
        [-1.5, 10.5],
        [2, 10.5],
      ],
      rose
    );
  if (variant % 4 === 1)
    pose(
      [
        [-2.4, 4.9],
        [-3.3, 3.3],
        [-1.7, 3.3],
        [-2, 4.9],
      ],
      gold,
      gold
    );
}

function car(d: StreetArt, variant: number) {
  const colour = accents[(variant >>> 9) % accents.length]!;
  const van = variant % 4 === 0,
    taxi = variant % 4 === 1;
  const lane = variant % 2 ? 5.6 : -5.6;
  const v = lane - 4.9,
    tint = taxi ? gold : colour;
  const u = ((variant >>> 12) % 14) - 7,
    length = van ? 26 : 21;
  const a = u - length / 2,
    b = u + length / 2;
  d.line(
    [
      [a - 1, v + 9.4, 0],
      [b, v + 9.4, 0],
      [b, v + 3, 0],
    ],
    shade
  );
  d.box(a, v, 1.3, length, 9.8, 3.9, tint, tint, tint);
  const back = van ? a + 0.5 : a + 5,
    front = b - 5.9,
    roof = van ? 10.3 : 8.5;
  d.face(
    [
      [a + 0.6, v + 9.8, 5.2],
      [back, v + 9.8, roof],
      [front, v + 9.8, roof],
      [b - 2, v + 9.8, 5.2],
    ],
    paper
  );
  d.face(
    [
      [front, v + 9.8, roof],
      [front, v, roof],
      [b - 2, v, 5.2],
      [b - 2, v + 9.8, 5.2],
    ],
    blue
  );
  d.face(
    [
      [back, v, roof],
      [front, v, roof],
      [front, v + 9.8, roof],
      [back, v + 9.8, roof],
    ],
    van ? paper : tint
  );
  if (van) {
    d.line(
      [
        [back + 2, v + 9.8, 7.4],
        [front - 7, v + 9.8, 7.4],
      ],
      tint
    );
    d.line([
      [front - 5, v + 9.8, 5.4],
      [front - 5, v + 9.8, roof],
    ]);
  } else
    d.line([
      [u, v + 9.8, 5.4],
      [u, v + 9.8, roof],
    ]);
  if (taxi) d.box(u - 1.8, v + 3, roof, 3.6, 3, 1.3, paper, ink, gold);
  for (const x of [a + 3.7, b - 3.7]) {
    d.oval([x, v + 10, 2], 1.75, 2.2, ink);
    d.oval([x, v + 10, 2], 0.65, 0.85, paper, 'none');
  }
  d.line(
    [
      [b, v + 2, 3.3],
      [b, v + 7.8, 3.3],
    ],
    ink
  );
}

function market(d: StreetArt, variant: number) {
  const tint = variant % 2 ? rose : green;
  person(d, -6, -11, variant, 0, 1.08);
  d.box(-15, -6, 2, 24, 10, 6, tint, shade, paper);
  for (const x of [-11, 5]) d.oval([x, 4.5, 2.5], 1.95, 2.5, paper);
  for (const u of [-15, 9])
    d.line([
      [u, 1, 8],
      [u, 1, 18],
    ]);
  for (let i = 0; i < 4; i++) d.oval([-10 + 3 * i, 2, 9], 1.45, 1.3, i % 2 ? gold : rose, 'none');
  d.box(4, -1, 8, 2.8, 2.8, 4, blue, shade);
  if (variant % 3) {
    for (let i = 0; i < 6; i++) {
      const u = -18 + i * 5;
      const stripe = i % 2 ? tint : paper;
      d.face(
        [
          [u, -9, 17],
          [u + 5, -9, 17],
          [u + 5, -1, 21],
          [u, -1, 21],
        ],
        stripe
      );
      d.face(
        [
          [u, -1, 21],
          [u + 5, -1, 21],
          [u + 5, 7, 16],
          [u, 7, 16],
        ],
        stripe
      );
      d.face(
        [
          [u, 7, 16],
          [u + 5, 7, 16],
          [u + 4, 7, 13.8],
          [u + 1, 7, 13.8],
        ],
        stripe
      );
    }
    for (let i = 0; i < 2; i++)
      d.line(
        [
          [1 + i * 4, 2, 10],
          [i * 4, 2, 11],
          [2 + i * 4, 2, 12],
        ],
        shade
      );
  } else {
    d.oval([-3, -1, 17], 14.8, 4.7, paper);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * i) / 6,
        b = a + Math.PI / 6;
      d.upright(
        [-3, -1, 17],
        [
          [0, 5],
          [14.8 * Math.cos(a), -4.7 * Math.sin(a)],
          [14.8 * Math.cos(b), -4.7 * Math.sin(b)],
        ],
        ink,
        i % 2 ? gold : paper
      );
    }
  }
  person(d, 10, 12, variant + 2);
  person(d, 16, 6, variant + 6, 0, 0.83);
}

export function streets(d: StreetArt, s: IsometricSettings, variant: number, straight: boolean, leafy: boolean) {
  if (straight && variant % 100 < s.traffic) car(d, variant >>> 5);
  if ((variant >>> 8) % 100 < s.pedestrians) {
    const v = leafy ? 18 : 19,
      u = ((variant >>> 17) % 13) - 6;
    person(d, u, v, variant);
    if (variant % 3 === 0) person(d, u + 7, v - 1, variant + 1, 0, 0.8);
    if (variant % 4 === 0) person(d, u - 3, -18, variant + 3);
  }
}

function tree(d: StreetArt, u: number, v: number, variant: number) {
  const h = 16 + (variant % 6);
  d.line(
    [
      [u - 4, v + 1, 0],
      [u + 6, v + 1, 0],
    ],
    shade
  );
  d.line([
    [u, v, 0],
    [u, v, h],
  ]);
  d.upright(
    [u, v, 6],
    [
      [-4.5, 5],
      [0, 1],
      [4, 6],
    ]
  );
  const count = 44;
  d.upright(
    [u, v, h],
    Array.from({ length: count }, (_, i) => {
      const a = (2 * Math.PI * i) / count;
      const r = 1 + 0.105 * Math.sin(a * 9 + variant) + 0.085 * Math.sin(a * 5 + variant);
      return [8.8 * Math.cos(a) * r, 9.4 * Math.sin(a) * r];
    }),
    ink,
    variant % 5 ? green : rose
  );
  d.upright(
    [u, v, h],
    [
      [-6, 1],
      [-4, 4],
      [-2, 4],
      [0, 6],
    ],
    gold
  );
  d.upright(
    [u, v, h],
    [
      [1, -5],
      [4, -4],
      [4, -2],
      [6, -1],
    ],
    ink
  );
}

export function plaza(d: StreetArt, s: IsometricSettings, variant: number, vendor: boolean) {
  if (vendor) market(d, variant);
  else {
    tree(d, -10, -9, variant);
    d.box(-1, -1, 0, 17, 5, 3, gold, shade, paper);
    if (variant % 100 < s.pedestrians) person(d, 7, 11, variant);
  }
}
