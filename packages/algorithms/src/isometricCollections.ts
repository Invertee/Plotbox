import type { SourcePath } from '@plotter/core';
import { blue, gold, green, ink, paper, person, rose, shade, StreetArt } from './isometricStreet';

// Additional artwork uses only the six inks already assigned to its host pack.
const heritage = {
  [ink]: '#493c32',
  [rose]: '#b8583c',
  [gold]: '#bc9356',
  [green]: '#758464',
  [blue]: '#5a9296',
  [shade]: '#b6a58d',
};
const palettes: Record<string, Record<string, string>> = {
  antiquity: heritage,
  medieval: heritage,
  neon: {
    [ink]: '#26213f',
    [rose]: '#ef4baf',
    [gold]: '#f6ac57',
    [green]: '#855bc0',
    [blue]: '#23becb',
    [shade]: '#626487',
  },
  night: {
    [ink]: '#e8f4ff',
    [rose]: '#ff74da',
    [gold]: '#ffe580',
    [green]: '#97ffd4',
    [blue]: '#65f2ff',
    [shade]: '#c5a3ff',
  },
};
export function edition(id: string) {
  if (id.startsWith('antiquity-')) return 'antiquity';
  if (id.startsWith('medieval-')) return 'medieval';
  if (id.startsWith('cyberpunk-gel-')) return 'night';
  if (id.startsWith('cyberpunk-')) return 'neon';
  if (id.startsWith('cityscape-')) return 'city';
}
export type Edition = NonNullable<ReturnType<typeof edition>>;
export const tint = (style: Edition, c: string) => palettes[style]?.[c] ?? c;
export function themed(style: Edition, paths: SourcePath[]) {
  if (style === 'city') return paths;
  return paths.map((path) => {
    const fill = tint(style, path.fill ?? 'none'),
      stroke = tint(style, path.stroke ?? 'none');
    if (style === 'night' && path.closed) {
      return { ...path, fill: paper, paper: true, stroke: !path.paper && fill !== 'none' ? fill : stroke };
    }
    return { ...path, fill, stroke };
  });
}

function urn(d: StreetArt, u: number, v: number, z: number, colour: string) {
  d.upright(
    [u, v, z],
    [
      [-1.2, 0],
      [-2.2, 3],
      [-2, 5],
      [-1, 6],
      [-1.3, 7],
      [1.3, 7],
      [1, 6],
      [2, 5],
      [2.2, 3],
      [1.2, 0],
    ],
    ink,
    colour
  );
  d.upright(
    [u, v, z],
    [
      [-1.7, 4],
      [1.7, 4],
    ],
    gold
  );
}

function trader(d: StreetArt, x: number, y: number, roman: boolean) {
  d.upright(
    [x, y, 0],
    [
      [-1, 0],
      [-0.7, 4],
      [0.7, 4],
      [1.5, 0],
    ]
  );
  d.upright(
    [x, y, 0],
    [
      [-2.8, 2],
      [-1.7, 8],
      [0, 9],
      [1.8, 8],
      [2.8, 2],
    ],
    ink,
    roman ? paper : green
  );
  d.upright(
    [x, y, 0],
    [
      [-1.7, 8],
      [1.8, 5],
    ],
    rose
  );
  d.oval([x, y, 10.5], 1.55, 1.8);
  if (!roman)
    d.upright(
      [x, y, 0],
      [
        [-2, 11],
        [0, 14],
        [2, 11],
      ],
      ink,
      rose
    );
  d.upright(
    [x, y, 0],
    [
      [2, 7],
      [3.7, 6],
      [4, 9],
      [4, 0],
    ]
  );
}

export function oldStreet(d: StreetArt, roman: boolean, cart: boolean, walkers: boolean, variant: number) {
  if (cart) {
    d.line(
      [
        [-11, 6, 4],
        [16, 6, 4],
      ],
      gold
    );
    d.line(
      [
        [-11, -5, 4],
        [16, -5, 4],
      ],
      gold
    );
    d.box(-12, -5, 3, 18, 11, 4, gold, shade, paper);
    if (variant % 3 === 0) {
      for (const x of [-9, -2]) {
        d.oval([x, 1, 9], 3, 3, gold);
        d.upright(
          [x, 1, 9],
          [
            [-1.5, 0],
            [1.5, 0],
          ]
        );
      }
      d.oval([-6, 1, 14], 3, 3, gold);
    } else if (roman) {
      for (let i = 0; i < 3; i++) urn(d, -9 + 5 * i, 1, 7, i === 0 ? green : rose);
    } else if (variant % 3 === 1) {
      d.upright(
        [-3, 1, 6],
        [
          [-9, 0],
          [-9, 7],
          [-6, 11],
          [0, 13],
          [6, 11],
          [9, 7],
          [9, 0],
        ],
        ink,
        paper
      );
      for (const x of [-5, 5])
        d.upright(
          [-3, 1, 6],
          [
            [x, 0],
            [x, 10],
          ],
          rose
        );
    } else {
      d.box(-10, -3, 7, 8, 7, 6, green, shade, gold);
      urn(d, 2, 2, 7, rose);
    }
    d.oval([-3, 6, 4], 3.7, 4.2, paper);
    d.upright(
      [-3, 6, 4],
      [
        [-2.6, -2.8],
        [2.6, 2.8],
      ]
    );
    d.upright(
      [-3, 6, 4],
      [
        [-2.6, 2.8],
        [2.6, -2.8],
      ]
    );
    trader(d, 14, 4, roman);
  }
  if (walkers) {
    trader(d, -5, 18, roman);
    if (variant % 3 === 1) trader(d, 5, 17, roman);
  }
}

export function bazaar(d: StreetArt, roman: boolean) {
  d.box(-16, -9, 0, 25, 14, 6, gold, shade, paper);
  if (roman) {
    for (const x of [-15, 8]) {
      d.box(x, -6, 6, 2, 2, 12, paper, shade, paper);
      d.box(x - 1, -7, 17, 4, 4, 2, paper, shade, paper);
    }
    d.box(-17, -8, 19, 29, 6, 2, rose, shade, paper);
    for (let i = 0; i < 4; i++) urn(d, -13 + i * 6, 2, 6, i % 2 ? blue : rose);
  } else {
    for (const x of [-15, 8])
      d.line([
        [x, 0, 6],
        [x, 0, 23],
      ]);
    d.line([
      [-15, 0, 22],
      [-4, 0, 19],
      [8, 0, 22],
    ]);
    for (let i = 0; i < 5; i++) {
      const x = -15 + i * 4.6,
        z = 19 + Math.abs(i - 2) * 1.2;
      d.face(
        [
          [x, 0, z],
          [x + 4.6, 0, z],
          [x + 2, 0, z - 5],
        ],
        i % 2 ? gold : rose
      );
    }
    for (let i = 0; i < 6; i++) d.oval([-13 + i * 3.4, 3, 7.8], 1.8, 1.6, i % 3 ? green : rose);
    urn(d, 9, 7, 0, rose);
  }
  trader(d, 2, 14, roman);
}

export function nightMarket(d: StreetArt) {
  d.box(-15, -8, 0, 24, 13, 7, rose, shade, blue);
  d.line(
    [
      [-13, 5, 4],
      [7, 5, 4],
    ],
    gold
  );
  for (const u of [-15, 9])
    d.line(
      [
        [u, -4, 7],
        [u, -4, 20],
      ],
      blue
    );
  d.box(-17, -9, 18, 28, 16, 2, blue, rose, ink);
  for (const x of [-11, -4, 3]) d.oval([x, 6, 15], 1.8, 2.8, rose);
  d.upright(
    [-4, 1, 21],
    [
      [-6, 5],
      [-3, 0],
      [3, 0],
      [6, 5],
      [-6, 5],
    ],
    gold,
    shade
  );
  for (const x of [-3, 2])
    d.upright(
      [-4, 1, 21],
      [
        [x, 7],
        [x + 1, 9],
        [x, 11],
      ],
      blue
    );
  person(d, 10, 10, 3);
}
export function drone(d: StreetArt) {
  d.oval([0, 0, 23], 4, 2.1, shade, blue);
  for (const side of [-1, 1]) {
    d.upright(
      [0, 0, 23],
      [
        [side * 3, 0],
        [side * 8, 3],
      ],
      blue
    );
    d.upright(
      [0, 0, 23],
      [
        [side * 4, 3],
        [side * 12, 3],
      ],
      rose
    );
  }
  d.upright(
    [0, 0, 23],
    [
      [0, -2],
      [0, -4],
    ],
    gold
  );
  d.box(-2, -2, 14, 4, 4, 4, gold, rose, paper);
}

export function portBeacon(d: StreetArt, style: Edition) {
  d.box(-7, -7, 0, 14, 14, 4, shade, shade, paper);
  if (style === 'night' || style === 'neon') {
    for (const x of [-4, 4])
      d.line(
        [
          [x, 0, 4],
          [x, 0, 15],
          [x * 2, 0, 22],
        ],
        blue
      );
    d.oval([0, 0, 25], 5, 5, rose, rose);
    d.oval([0, 0, 25], 11, 2.8, 'none', blue);
    d.upright(
      [0, 0, 0],
      [
        [0, 32],
        [0, 38],
      ],
      gold
    );
  } else {
    d.box(-5, -5, 4, 10, 10, 12, paper, shade, shade);
    d.box(-6, -6, 16, 12, 12, 2, gold, shade, paper);
    d.box(-3, -3, 18, 6, 6, 8, paper, shade, paper);
    d.oval([0, 0, 26], 6, 2, ink);
    d.upright(
      [0, 0, 26],
      [
        [-4, 1],
        [-5, 6],
        [-2, 4],
        [0, 13],
        [2, 7],
        [4, 8],
        [4, 1],
      ],
      rose,
      gold
    );
    d.line(
      [
        [0, 0, 10],
        [0, 0, 13],
      ],
      ink
    );
    for (const side of [-1, 1])
      d.upright(
        [0, 0, 32],
        [
          [6 * side, 0],
          [10 * side, 2],
        ],
        gold
      );
  }
}
