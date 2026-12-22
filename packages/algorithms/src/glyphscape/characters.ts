import { sample, tau, type Glyph, type Illustration } from './drawing';

function rider({ a, b, c, oval, line, dot }: Illustration, bike: boolean) {
  if (bike) {
    for (const x of [2.4, 9.6]) oval(0, x, 9.4, 2.28);
    line(a, 2.4, 9.4, 4.1, 6, 5.7, 9.4, 2.4, 9.4);
    line(b, 5.7, 9.4, 8.6, 5.8, 4.1, 6);
    line(0, 9.6, 9.4, 8.3, 4.9, 9.5, 4.9);
  } else {
    line(0, 0, 11.8, 10, 11.8, 12, 10.6);
    line(a, 0.1, 9.7, 9, 9.7, 10.8, 8.9);
    line(0, 8, 5.2, 1.7, 9.4);
  }
  oval(0, 7.4, 1.5, 1.15);
  line(a, 6, 1, 7.2, 0, 9.1, 0.8, 9.5, 1.3);
  line(b, 6.4, 2.35, 3.3, 5.1, 4.6, 6, 6.9, 3.2, 8.2, 5.1);
  line(c, 4.1, 5.8, 6.5, 6.8, 5.25, 9.5, 6.6, 9.5);
  if (!bike) line(0, 3.8, 6, 4.2, 7.2, 2.5, 11.3, 4, 11.3);
  dot(c, 8.4, 5.1, 0.44);
  line(a, 0.5, 2.5, 3.8, 2.5);
  line(b, 1.5, 3.9, 2.9, 3.9);
}

function juggler({ a, b, c, oval, line, dot, box }: Illustration) {
  oval(0, 6, 4.1, 1.2);
  line(a, 4.1, 4, 5.4, 3, 7.4, 3.1);
  box(b, 4.6, 5.5, 2.8, 3);
  line(0, 4.6, 6.6, 2.8, 6.8, 1.3, 4.3);
  line(0, 7.4, 6.4, 9.5, 5.9, 10.8, 3.6);
  for (let i = 0; i < 5; i++) dot([a, b, c][i % 3]!, 1.1 + i * 2.4, 0.65 + 0.49 * (2 - i) ** 2, 0.62);
  line(c, 5.3, 8.5, 4.1, 11.8, 2.5, 11.8);
  line(b, 6.6, 8.5, 8.6, 10.9, 10.4, 10.4);
}

export const people: Glyph[] = [
  {
    name: 'Paddler',
    w: 5,
    h: 3,
    draw({ a, b, c, oval, line, wave, shade }) {
      line(0, 0, 7.6, 5, 8.3, 12, 7.6, 9.8, 10.1, 2, 10.1, 0, 7.6);
      oval(0, 5, 1.55, 0.92, 1.4);
      line(b, 3.8, 8, 4.2, 3.6, 5.5, 3.4, 6.1, 7.9);
      line(0, 5.6, 4.3, 7.6, 4, 8.1, 3.1);
      line(a, 9.5, 1.1, 4.1, 9.6);
      shade(c, 3.1, 9.5, 1.26, 1.36);
      wave(b, 0, 11.52, 12, 0.45, 4);
    },
  },
  { name: 'Cyclist', w: 4, h: 4, draw: (d) => rider(d, true) },
  { name: 'Skier', w: 3, h: 3, draw: (d) => rider(d, false) },
  { name: 'Juggler', w: 3, h: 4, draw: juggler },
  {
    name: 'At work',
    w: 4,
    h: 3,
    draw({ a, b, c, line, box, oval, shade }) {
      oval(0, 3.25, 2.3, 1.2, 1.6);
      line(a, 1.9, 3, 2, 0.5, 4.5, 0.5, 4.5, 1.7);
      line(b, 1.6, 8.3, 1.8, 4.8, 3.3, 4, 4.5, 6.4, 6.5, 6.4);
      line(0, 0, 4.6, 0.6, 9, 4.1, 9, 4.1, 12);
      line(c, 2.5, 5.6, 2.9, 8, 5.7, 8, 5.7, 11.9, 7.1, 11.9);
      line(0, 4.2, 7.1, 11.9, 7.1, 11.9, 12);
      box(a, 7.1, 1.8, 4.3, 3.7);
      shade(b, 7.8, 2.6, 2.8, 1.8);
      line(0, 9.2, 5.5, 9.2, 7.1);
    },
  },
  {
    name: 'Runner',
    w: 3,
    h: 3,
    draw({ a, b, c, line, oval, shade }) {
      oval(0, 7.7, 1.4, 1.25);
      line(a, 3.9, 6.5, 5.7, 2.7, 7.3, 3.2, 5.8, 7, 3.9, 6.5);
      line(0, 5.7, 3, 3.3, 2.7, 1.6, 5);
      line(b, 6.8, 3.9, 8.9, 5.6, 11.4, 2.9);
      line(0, 4.1, 6.7, 2.7, 9.9, 0.4, 7.4, 0.1, 8.8);
      line(c, 5.6, 7, 8.5, 7.4, 9.8, 11.7, 11.5, 11.2);
      shade(b, 0, 0.5, 3.2, 0.7);
    },
  },
  {
    name: 'Guitarist',
    w: 3,
    h: 4,
    draw({ a, b, c, line, curve, oval, box }) {
      oval(0, 4, 1.9, 1.6, 1.4);
      curve(a, 4, 1.6, 2, 1.55, 1, 2);
      line(b, 2.6, 3.1, 1, 5, 2.1, 5.8);
      line(b, 5.4, 3.1, 7.5, 4.4);
      oval(a, 3.6, 6.9, 2.9, 2.1);
      oval(0, 4.4, 6.7, 0.9, 0.7);
      line(0, 5.4, 5.3, 10.6, 2.1, 11.3, 2.9, 6.5, 6.5);
      box(c, 10.1, 1, 1.7, 1.6);
      line(0, 3.4, 9, 2.8, 11.6, 1, 11.6);
      line(b, 5.8, 8.2, 8, 11.6, 9.8, 11.6);
    },
  },
  {
    name: 'Balloon seller',
    w: 3,
    h: 5,
    draw({ a, b, c, oval, line, box }) {
      for (const [x, y, ink] of [
        [2, 3, a],
        [6, 1.6, b],
        [10, 3.5, c],
      ] as const) {
        oval(ink, x, y, 1.9, 1.45);
        line(0, x, y + 1.45, 7.3, 7.5);
      }
      oval(0, 3.1, 6.1, 1.3, 0.85);
      box(a, 1.8, 7.2, 2.6, 2.4);
      line(0, 4.4, 8.3, 7.3, 7.5);
      line(0, 2.6, 9.6, 1, 12, 0, 12);
      line(b, 3.7, 9.6, 5.5, 12, 6.6, 12);
    },
  },
];

export const circus: Glyph[] = [
  {
    name: 'Strongman',
    w: 4,
    h: 4,
    draw({ a, b, c, line, oval, box, shade }) {
      line(0, 0, 1.3, 12, 1.3);
      for (const x of [0.6, 10.3]) shade(a, x, 0, 1.1, 2.6);
      oval(0, 6, 3.4, 1.38);
      line(b, 3.8, 5.4, 1.8, 4.4, 2.8, 1.3);
      line(b, 8.2, 5.4, 10.2, 4.4, 9.2, 1.3);
      box(0, 3.8, 5.2, 4.4, 3.8);
      shade(c, 4.1, 7.6, 3.8, 0.9);
      line(0, 4.6, 9, 2.9, 11.8, 1.2, 11.8);
      line(0, 7.4, 9, 9.1, 11.8, 10.8, 11.8);
      line(a, 5.1, 3.9, 6, 3.4, 6.9, 3.9);
    },
  },
  {
    name: 'Big top',
    w: 5,
    h: 4,
    draw({ a, b, c, line, curve, box, stroke }) {
      line(0, 6, 2, 6, 0, 8.4, 0.75, 6, 1.4);
      for (let i = 0; i <= 6; i++)
        stroke(
          i % 2 ? a : 0,
          sample(10, (t) => [6 + (2 * i - 6) * t ** 1.5, 2 + 4.1 * t])
        );
      line(0, 0, 6.1, 12, 6.1);
      for (let i = 0; i < 6; i++) curve(i % 2 ? a : b, 1 + i * 2, 6.1, 1, 1.1, 0, 1);
      box(0, 0.7, 7.1, 10.6, 4.8);
      for (const x of [2, 3.4, 8.6, 10]) line(a, x, 7.2, x, 11.8);
      line(c, 4, 11.9, 6, 7.3, 8, 11.9);
    },
  },
  {
    name: 'Bear',
    w: 3,
    h: 4,
    draw({ a, b, c, oval, line, curve, dot }) {
      for (const x of [2.6, 9.4]) curve(a, x, 1.55, 1.6, 1.3, 0.86, 2.3);
      oval(0, 6, 3, 3.9, 2.5);
      oval(b, 6, 4, 1.95, 1);
      dot(0, 6, 3.7, 0.52);
      for (const x of [4.3, 7.7]) dot(0, x, 2.3, 0.41);
      oval(a, 6, 8.2, 3.35, 2.7);
      line(c, 3, 7.3, 0.1, 5.5, 0.1, 7.3, 2.7, 8.5);
      line(c, 9, 7.4, 11.8, 5.5, 11.8, 7.3, 9.2, 8.6);
      for (const x of [3, 9]) oval(0, x, 11, 1.8, 0.9);
      line(b, 4, 6, 8, 7.4, 8, 6, 4, 7.4, 4, 6);
    },
  },
  {
    name: 'Clown',
    w: 4,
    h: 4,
    draw({ a, b, c, line, curve, oval, dot }) {
      oval(0, 6, 7, 4.25, 4.15);
      for (let i = 0; i < 2; i++) {
        const x = i ? 10.7 : 1.3;
        for (const y of [5.7, 7.8]) oval(b, x, y, 1.1);
        dot(0, i ? 7.6 : 4.4, 5.8, 0.55);
      }
      dot(a, 6, 7.35, 1.1);
      curve(c, 6, 8.1, 2.45, 1.85, 0, 1);
      line(0, 2.3, 3.85, 9.7, 3.85);
      line(a, 3.6, 3.65, 5.9, 0.6, 8.1, 3.65);
      dot(c, 5.9, 0.6, 0.6);
    },
  },
  {
    name: 'Ferris wheel',
    w: 4,
    h: 5,
    draw({ a, b, c, oval, line, box }) {
      oval(0, 6, 4.8, 4.85, 4);
      for (let i = 0; i < 10; i++) {
        const x = 6 + 4.85 * Math.cos((tau * i) / 10),
          y = 4.8 + 4 * Math.sin((tau * i) / 10);
        line(i % 2 ? b : a, 6, 4.8, x, y);
        box(i % 3 ? c : 0, x - 0.7, y, 1.4, 1.1);
      }
      line(0, 2, 11.8, 6, 4.8, 10, 11.8, 2, 11.8);
      oval(b, 6, 4.8, 0.94, 0.8);
    },
  },
  {
    name: 'High dive',
    w: 3,
    h: 6,
    draw({ a, b, c, box, line, wave, oval }) {
      box(0, 0.8, 2, 3.1, 9);
      for (let i = 0; i < 12; i++) line(a, 0.8, 2.7 + i * 0.7, 3.9, 2.7 + i * 0.7);
      line(b, 0.2, 1.9, 9.9, 1.9);
      line(c, 4, 4.5, 8.4, 1.9);
      oval(0, 10.8, 5.9, 0.8, 0.45);
      line(a, 6, 3.1, 9.4, 4, 10.6, 5.4, 8.4, 6.8);
      line(0, 9.9, 4.6, 11.9, 6.7);
      for (const y of [10.9, 11.7]) wave(b, 4.6, y, 7.4, 0.24, 3);
    },
  },
  {
    name: 'Unicycle',
    w: 2,
    h: 4,
    draw({ a, b, c, line, oval, box }) {
      oval(0, 6, 9, 5.2, 2.8);
      oval(b, 6, 9, 4.2, 2.3);
      line(a, 6, 9, 6, 5.4);
      line(0, 2, 5.4, 10, 5.4);
      box(c, 4.7, 2.3, 2.6, 3.1);
      oval(0, 6, 1.1, 1.8, 0.9);
      line(b, 0, 1.7, 4.7, 3, 7.3, 3, 12, 1.7);
      line(0, 2, 8.4, 4.5, 8.4, 7.4, 9.6, 10, 9.6);
    },
  },
  people.find((g) => g.name === 'Juggler')!,
];

export const abstract: Glyph[] = [
  {
    name: 'Pinball',
    w: 4,
    h: 5,
    draw({ a, b, c, line, box, oval, dot, curve }) {
      box(0, 0, 0, 12, 12);
      curve(a, 6, 5, 5.25, 4.2, 1, 2);
      for (const [x, y, ink] of [
        [4.1, 3.4, b],
        [7.9, 3.4, c],
        [6, 6.4, a],
      ] as const) {
        oval(ink, x, y, 1.5, 1.2);
        dot(ink, x, y, 0.72);
      }
      for (const s of [-1, 1]) {
        line(0, 6 + s * 5, 6.4, 6 + s * 5, 9.2, 6 + s * 1, 10.6);
        line(b, 6 + s * 4, 8.6, 6 + s * 1, 9.8);
      }
      dot(c, 3.2, 7.5, 0.65);
    },
  },
  {
    name: 'Prism',
    w: 5,
    h: 4,
    draw({ a, b, c, line, stroke }) {
      line(0, 0, 9.9, 3.8, 2, 7.6, 9.9, 0, 9.9);
      line(b, 1.6, 9, 3.8, 4.3, 6.1, 9, 1.6, 9);
      for (let i = 0; i < 5; i++) {
        stroke(
          [a, b, c, 0, b][i]!,
          sample(16, (t) => [5.8 + 6 * t, 6.7 + (i - 2) * 0.66 + (i - 2) * 2 * t * t])
        );
      }
    },
  },
  {
    name: 'Whirlpool',
    w: 4,
    h: 4,
    draw({ a, b, c, stroke, random }) {
      const twist = random() * 1.4 + 1;
      for (let j = 0; j < 15; j++)
        stroke(
          [a, b, c, 0][j % 4]!,
          sample(22, (t) => {
            const u = (j * tau) / 15 + twist * (1 - t) ** 2;
            return [6 + 6 * t * Math.cos(u), 6 + 6 * t * Math.sin(u)];
          })
        );
    },
  },
  {
    name: 'Streamer',
    w: 4,
    h: 4,
    draw({ a, b, c, stroke, random }) {
      const s = random() * 4 - 2;
      for (let j = 0; j < 13; j++)
        stroke(
          [b, c, a, 0][j % 4]!,
          sample(24, (t) => [
            6 + (j - 6) * t ** 1.7 + s * Math.sin(Math.PI * t),
            0.25 + 11.5 * t - Math.abs(j - 6) * 0.68 * t * t,
          ])
        );
    },
  },
  {
    name: 'Orbit',
    w: 4,
    h: 3,
    draw({ stroke, a, b, oval }) {
      for (let j = 0; j < 8; j++)
        stroke(
          j % 2 ? a : b,
          sample(44, (t) => {
            const u = t * tau,
              v = (j * Math.PI) / 8;
            return [
              6 + 5.9 * Math.cos(u) * Math.cos(v) - 2 * Math.sin(u) * Math.sin(v),
              6 + 5.9 * Math.cos(u) * Math.sin(v) + 2 * Math.sin(u) * Math.cos(v),
            ];
          }),
          true
        );
      oval(0, 6, 6, 1.25);
    },
  },
  {
    name: 'Pulsar',
    w: 4,
    h: 2,
    draw({ wave, a, b, c, box, random }) {
      box(0, 0, 0, 12, 12);
      const turns = 2 + Math.floor(random() * 3);
      for (let i = 0; i < 3; i++) wave([a, b, c][i]!, 0.5, 6, 11, 4.9, turns, i * 0.85);
    },
  },
  {
    name: 'Instant camera',
    w: 4,
    h: 3,
    draw({ a, b, c, oval, box, line, shade, dot }) {
      box(0, 0, 2.6, 12, 9.4);
      line(a, 3.8, 2.6, 4.7, 0.25, 8, 0.25, 8.8, 2.6);
      oval(b, 6.6, 7.3, 3.1, 4.1);
      oval(0, 6.6, 7.3, 2.3, 3.1);
      dot(c, 6.6, 7.3, 1.45);
      shade(a, 0.75, 4.1, 1.9, 1.5);
      box(b, 9.6, 1.4, 1.6, 1.2);
      line(c, 0, 8.1, 3.5, 8.1);
      line(c, 9.7, 8.1, 12, 8.1);
    },
  },
  {
    name: 'Colour matrix',
    w: 4,
    h: 3,
    draw({ a, b, c, random, shade, box }) {
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 6; j++) {
          const ink = [a, b, c, 0][Math.floor(random() * 4)]!;
          (random() < 0.67 ? shade : box)(ink, 0.25 + 1.5 * i, 0.3 + 2 * j, 0.95, 1.27);
        }
    },
  },
  {
    name: 'Impossible knot',
    w: 4,
    h: 4,
    draw({ stroke, a, b, c }) {
      for (let i = 0; i < 3; i++)
        stroke(
          [a, b, c][i]!,
          sample(120, (t) => {
            const u = tau * t,
              r = 4.45 + 0.69 * i;
            return [6 + r * Math.sin(3 * u), 6 + r * Math.sin(2 * u + 0.6)];
          }),
          true
        );
    },
  },
  {
    name: 'Watching eye',
    w: 4,
    h: 2,
    draw({ a, b, c, stroke, oval, dot }) {
      for (const s of [-1, 1])
        stroke(
          a,
          sample(20, (t) => [12 * t, 6 + s * 5.75 * Math.sin(t * Math.PI)])
        );
      oval(0, 6, 6, 2.5, 5);
      oval(b, 6, 6, 1.85, 3.7);
      dot(c, 6, 6, 1.2);
    },
  },
];
