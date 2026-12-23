import { blue, gold, green, ink, paper, person, rose, shade, StreetArt, detailHash } from './isometricStreet';

// Short broken reflections follow the picture plane rather than the tile edges.
export function ripples(d: StreetArt, variant: number, lake: boolean) {
  for (let row = 0; row < 9; row++) {
    const n = detailHash(variant, row, 6);
    const u = (n % 41) - 20,
      v = ((n >>> 6) % 41) - 20;
    const width = Math.min(3 + ((n >>> 16) % 12), 1.6 * (25 - Math.max(Math.abs(u), Math.abs(v))));
    const h = (lake ? 0.38 : 0.7) * (1 + 0.4 * Math.sin(n));
    const c = n % 6 === 0 ? shade : blue;
    if (n % 5 === 0) {
      d.upright(
        [u, v, 0],
        [
          [-width, 0],
          [-width * 0.35, h * 1.6],
          [width, 0],
          [0, -h * 0.6],
        ],
        'none',
        c
      );
    } else
      d.upright(
        [u, v, 0],
        [
          [-width, 0],
          [-width * 0.38, h],
          [0, 0],
          [width * 0.52, h * 0.67],
          [width, 0],
        ],
        c
      );
    if (n % 3 === 0)
      d.upright(
        [u, v, 0],
        [
          [-3, -2.3],
          [4, -2],
        ],
        n % 2 ? blue : gold
      );
  }
}

// Build dunes and a foam line in the ground plane. Adjacent bank tiles
// always share the same endpoints, even after a quarter turn at a bend.
export function beachTurn(d: StreetArt, rotation: number, inside: boolean) {
  // Convex tips straddle two neighbouring shore tiles. The concave return
  // spans a two-sided shore tile. Both meet the straight beach 18 units in.
  const corner = inside ? 25 : -25;
  const point = (x: number, y: number): [number, number, number] => {
    for (let i = 0; i < rotation; i++) [x, y] = [-y, x];
    return [x, y, 0];
  };
  const arc = (offset: number) =>
    Array.from({ length: 21 }, (_, i) => {
      const t = (i * Math.PI) / 40;
      const radius = (inside ? -32 : 18) + offset;
      return point(corner + radius * Math.cos(t), corner + radius * Math.sin(t));
    });
  const land = inside ? [point(-25, 25), point(-25, -25), point(25, -25)] : [point(-25, -25)];
  d.face([...land, ...(inside ? arc(0).reverse() : arc(0))], gold, 'none');
  d.line(arc(0), ink);
  d.line(arc(2.2), blue);
  d.line(arc(5).slice(3, 14), blue);
  if (inside)
    for (const x of [-19, -12])
      d.upright(
        point(x, -15),
        [
          [-2, 4],
          [0, 0],
          [2, 6],
        ],
        green
      );
}

export function beach(d: StreetArt, rotation: number, variant: number, lake: boolean) {
  const orient = (x: number, y: number, z = 0): [number, number, number] => {
    for (let r = 0; r < rotation; r++) [x, y] = [-y, x];
    return [x, y, z];
  };
  const shore = (distance: number) =>
    Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const bend = Math.sin(t * Math.PI) ** 2 * (4 * Math.cos(7 * t + variant) + 1.3 * Math.sin(t * 19 + variant));
      return orient(-7 + distance + bend, 50 * t - 25);
    });
  d.face([orient(-25, -25), ...shore(0), orient(-25, 25)], gold, 'none');
  d.line(shore(0), ink);
  d.line(shore(2.2), blue);
  d.line(shore(5).slice(3, 13), blue);
  for (const offset of [-17, 16]) {
    const p = orient(-19, offset);
    if (lake || variant % 2 === 0) {
      for (let i = -1; i <= 1; i++)
        d.upright(
          p,
          [
            [i, 0],
            [i * 2, 2],
            [i * 3, 5 + Math.cos(variant + i) * 2],
          ],
          green
        );
    } else d.oval(p, 2.8, 1.9, shade);
  }
  if (!lake && variant % 3 === 1) {
    const p = orient(-16, 1);
    d.upright(p, [
      [0, 0],
      [0, 10],
    ]);
    d.upright(
      p,
      [
        [-7, 8],
        [-5, 11],
        [0, 13],
        [5, 11],
        [7, 8],
        [0, 6],
      ],
      ink,
      rose
    );
    d.upright(
      p,
      [
        [-3, 7],
        [0, 13],
        [3, 7],
      ],
      'none',
      paper
    );
  }
}

function hull(d: StreetArt, colour: string, deck: number) {
  d.line(
    [
      [-22, 13, 0],
      [-13, 11, 0],
      [7, 12, 0],
      [22, 3, 0],
    ],
    blue
  );
  d.line(
    [
      [-24, 17, 0],
      [-16, 14, 0],
      [4, 15, 0],
    ],
    shade
  );
  d.face(
    [
      [-20, -8, deck],
      [10, -8, deck],
      [22, 0, deck + 1],
      [11, 8, deck],
      [-20, 8, deck],
    ],
    paper
  );
  d.face(
    [
      [-20, 8, deck],
      [11, 8, deck],
      [22, 0, deck + 1],
      [16, 2, 0],
      [9, 7, 0],
      [-17, 7, 0],
    ],
    colour
  );
  d.line(
    [
      [-16, 8, 1.35],
      [9, 8, 1.35],
      [17, 4, 2.6],
    ],
    ink
  );
}
function flag(d: StreetArt, u: number, z: number) {
  d.line([
    [u, 0, z - 8],
    [u, 0, z + 1],
  ]);
  d.face(
    [
      [u, 0, z],
      [u - 7, 0, z - 1.5],
      [u, 0, z - 3.4],
    ],
    rose,
    'none'
  );
}
function ferry(d: StreetArt) {
  hull(d, blue, 5);
  d.box(-16, -6, 5, 30, 12, 7, paper, shade, paper);
  for (let x = -14; x < 12; x += 5)
    d.face(
      [
        [x, 6, 8],
        [x + 2.7, 6, 8],
        [x + 2.7, 6, 10.8],
        [x, 6, 10.8],
      ],
      blue,
      'none'
    );
  d.box(2, -4, 12, 10, 8, 5, blue, blue, paper);
  d.box(-10, -2, 12, 4, 4, 7, rose, rose, ink);
  d.line(
    [
      [-9, 0, 20],
      [-12, 0, 22],
      [-15, 0, 21],
      [-18, 0, 23],
    ],
    shade
  );
  flag(d, -2, 20);
}
function tug(d: StreetArt) {
  hull(d, rose, 6);
  d.box(-9, -5, 6, 15, 10, 7, gold, shade, paper);
  d.box(-5, -4, 13, 10, 8, 5, blue, blue, paper);
  d.box(-14, -2, 6, 4, 4, 11, ink, ink, rose);
  for (const x of [-13, -4, 5]) d.oval([x, 8.4, 4.6], 1.8, 2.2, paper);
  flag(d, 0, 25);
}
function catboat(d: StreetArt) {
  hull(d, gold, 3.7);
  d.line([
    [2, 0, 4],
    [2, 0, 33],
  ]);
  d.face(
    [
      [0, 0, 31],
      [-9, 0, 25],
      [-15, 0, 15],
      [-17, 0, 7],
      [0, 0, 6],
    ],
    paper
  );
  d.face(
    [
      [-6, 0, 27],
      [-10, 0, 23],
      [0, 0, 19],
      [0, 0, 23],
    ],
    rose,
    'none'
  );
  d.face(
    [
      [4, 0, 28],
      [18, 0, 7],
      [4, 0, 9],
    ],
    blue
  );
  flag(d, 2, 35);
}
function runabout(d: StreetArt) {
  hull(d, green, 4);
  d.face(
    [
      [-12, -5, 4],
      [6, -5, 4],
      [6, 5, 4],
      [-12, 5, 4],
    ],
    shade
  );
  person(d, -4, 0, 9, 4, 0.75);
  d.face(
    [
      [8, -6, 4],
      [8, 6, 4],
      [4, 6, 10],
      [4, -6, 10],
    ],
    blue
  );
  d.box(-22, -2, 0, 4, 4, 6, ink, ink, paper);
  for (const side of [-1, 1])
    d.line(
      [
        [-16, 7 * side, 0],
        [-20, 10 * side, 0],
        [-24, 15 * side, 0],
      ],
      blue
    );
}
function kayak(d: StreetArt) {
  d.line(
    [
      [-24, 6, 0],
      [-11, 8, 0],
      [9, 7, 0],
      [19, 3, 0],
    ],
    blue
  );
  d.face(
    [
      [-21, 0, 1],
      [-11, -4, 1],
      [10, -4, 1],
      [21, 0, 1],
      [12, 4, 1],
      [-12, 4, 1],
    ],
    gold
  );
  d.oval([-1, 0, 1.6], 4.7, 2.5, ink);
  d.upright(
    [-2, 0, 1.5],
    [
      [-2, 0],
      [-2.2, 5],
      [0, 6],
      [2, 5],
      [2.5, 0],
    ],
    ink,
    rose
  );
  d.oval([-2, 0, 9.3], 1.85, 1.95, paper);
  d.line([
    [-8, -12, 10],
    [-2, 0, 5],
    [6, 13, 0],
  ]);
  d.face(
    [
      [4, 10, 1],
      [7, 12, 1],
      [9, 17, 0],
      [6, 16, 0],
    ],
    rose
  );
}
export const boats = { catboat, ferry, tug, runabout, kayak };

export function gulls(d: StreetArt) {
  for (const [x, y] of [
    [-8, 19],
    [5, 13],
    [12, 23],
  ] as const) {
    d.upright(
      [0, 0, 0],
      [
        [x - 4, y + 1.7],
        [x - 1.6, y + 1.4],
        [x, y],
        [x + 1.8, y + 1.9],
        [x + 4, y + 2.4],
      ],
      ink
    );
  }
}

export function lighthouse(d: StreetArt) {
  // A breakwater, a tapered striped tower and the lantern balcony.
  d.face(
    [
      [-16, -8, 0],
      [-4, -15, 1],
      [11, -11, 0],
      [18, 1, 0],
      [15, 8, 0],
      [0, 14, 0],
      [-16, 8, 0],
    ],
    shade
  );
  for (const [u, v] of [
    [-10, 7],
    [12, 4],
    [5, 12],
    [-2, 13],
  ] as const)
    d.upright(
      [u, v, 0],
      [
        [-4, 0],
        [-3, 3],
        [1, 4],
        [4, 1],
        [2, -1],
      ],
      ink,
      paper
    );
  for (let i = 0; i < 5; i++) {
    const z = i * 7 + 2,
      r = 8.3 - i * 0.72;
    d.upright(
      [0, 0, z],
      [
        [-r, 0],
        [-r * 0.53, -1.5],
        [0, -1.9],
        [r * 0.53, -1.5],
        [r, 0],
        [r - 0.72, 7],
        [-r + 0.72, 7],
      ],
      ink,
      i % 2 ? rose : paper
    );
  }
  d.upright(
    [0, 0, 3],
    [
      [-2, -1],
      [-2, 4],
      [0, 5.3],
      [2, 4],
      [2, -1],
    ],
    ink,
    blue
  );
  for (const z of [18, 31])
    d.line([
      [0, 0, z],
      [0, 0, z + 2.2],
    ]);
  d.oval([0, 0, 37], 8, 2.3, ink);
  d.upright(
    [0, 0, 37],
    [
      [-8, 0],
      [-8, 4.1],
      [8, 4.1],
      [8, 0],
    ]
  );
  d.upright(
    [0, 0, 37],
    [
      [-4, 1],
      [-4, 10],
      [4, 10],
      [4, 1],
    ],
    ink,
    gold
  );
  d.upright(
    [0, 0, 47],
    [
      [-6, 0],
      [0, 5],
      [6, 0],
    ],
    ink,
    rose
  );
  d.line([
    [0, 0, 52],
    [0, 0, 55],
  ]);
  for (const side of [-1, 1])
    for (const ray of [-1, 1])
      d.upright(
        [0, 0, 44],
        [
          [side * 7, ray],
          [side * 14, ray * 3.5],
        ],
        gold
      );
  for (let i = 0; i < 3; i++)
    d.upright(
      [0, 0, -9 - i * 3],
      [
        [-6 + i, 0],
        [-1, 0.8],
        [4 - i, 0],
      ],
      i === 1 ? rose : blue
    );
}
