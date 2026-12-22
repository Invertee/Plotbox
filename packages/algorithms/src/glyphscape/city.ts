import { sample, tau, type Glyph, type Illustration } from './drawing';

function facade(d: Illustration, roof: 'gable' | 'steps' | 'flat' | 'spire') {
  const { a, b, c, box, line, shade, oval, random, width, height, nib } = d;
  const top = roof === 'flat' ? 1.6 : 2.8;
  const cols = Math.max(2, Math.min(6, Math.floor(width / (nib * 5))));
  const rows = Math.max(2, Math.min(12, Math.floor(((10 - top) * height) / (12 * nib * 4.8))));
  const dx = 10 / cols,
    dy = (10 - top) / rows;
  if (roof === 'gable') {
    line(0, 0, top, 6, 0, 12, top);
    line(a, 1, top, 6, 0.8, 11, top);
    oval(b, 6, 1.95, 0.65, 0.45);
  } else if (roof === 'steps') {
    line(0, 1, top, 1, 1.7, 3, 1.7, 3, 0.7, 9, 0.7, 9, 1.7, 11, 1.7, 11, top);
    shade(a, 3.4, 1.4, 5.2, 0.8);
  } else if (roof === 'spire') {
    line(0, 1, top, 1, 2, 4, 2, 5, 1.25, 7, 1.25, 8, 2, 11, 2, 11, top);
    line(b, 6, 0, 6, 1.25);
    line(a, 2, 2.35, 10, 2.35);
  } else {
    box(0, 1, 0.2, 3, 1.4);
    line(c, 8, 1.6, 8, 0, 10, 0, 10, 1.6);
  }
  box(0, 0, top, 12, 12 - top);
  const stripes = random() < 0.32;
  for (let i = 0; i < cols; i++) {
    const x = 1 + i * dx;
    if (stripes) {
      box(i % 2 ? b : a, x + dx * 0.2, top + 0.45, dx * 0.6, 9.4 - top);
      line(0, x + dx / 2, top + 0.6, x + dx / 2, 9.7);
    } else {
      for (let j = 0; j < rows; j++) {
        const y = top + j * dy;
        const colour = random() < 0.22 ? b : a;
        if (random() < 0.24) shade(colour, x + dx * 0.18, y + dy * 0.25, dx * 0.64, dy * 0.55);
        else box(colour, x + dx * 0.16, y + dy * 0.24, dx * 0.68, dy * 0.56);
      }
    }
  }
  line(0, 0, 10.1, 12, 10.1);
  line(b, 4.6, 12, 4.6, 10.5, 7.4, 10.5, 7.4, 12);
  for (const x of [0.8, 8.1]) shade(c, x, 10.55, 3.1, 0.88);
}

function vehicle(d: Illustration, bus: boolean) {
  const { a, b, c, box, line, oval, dot, shade } = d;
  if (bus) {
    line(0, 1, 9, 0, 9, 0, 1, 10, 1, 12, 3, 12, 9, 11, 9);
    for (let i = 0; i < 4; i++) box(a, 0.75 + i * 2.1, 2.2, 1.3, 3);
    box(b, 9.1, 3, 1.9, 4.9);
    shade(c, 0.7, 6.5, 7.6, 1.2);
  } else {
    line(0, 1, 9, 0, 9, 0, 5, 2, 4.5, 3, 1, 7.5, 1, 9.6, 4.6, 12, 5.4, 12, 9, 11, 9);
    line(a, 2.7, 4.6, 8.8, 4.6, 7.2, 2, 3.6, 2, 2.7, 4.6);
    line(0, 5.4, 1, 5.4, 4.5);
    shade(b, 0.6, 6.2, 9.8, 1.2);
  }
  line(0, 4, 9, 8, 9);
  for (const x of [2.5, 9.5]) {
    oval(0, x, 9.6, 1.35, 2);
    dot(a, x, 9.6, 0.48);
  }
}

export const city: Glyph[] = [
  { name: 'Townhouse', w: 2, h: 3, draw: (d) => facade(d, 'gable') },
  { name: 'Hotel', w: 3, h: 4, draw: (d) => facade(d, 'flat') },
  { name: 'Art deco tower', w: 3, h: 6, draw: (d) => facade(d, 'steps') },
  { name: 'Needle tower', w: 2, h: 6, draw: (d) => facade(d, 'spire') },
  {
    name: 'Tower block',
    w: 6,
    h: 7,
    draw({ a, b, c, random, line, shade, box, height, nib }) {
      for (let i = 0; i < 3; i++) {
        const x = i * 4 + 0.16;
        const y = i === 1 ? 1.25 : 2.1 + random() * 2.4;
        const base = 11.9 - (i === 1 ? 0 : random() * 1.6);
        const ink = [a, b, c][i]!;
        const rows = Math.max(3, Math.min(10, Math.floor(((base - y - 1.3) * height) / 12 / (nib * 3.8))));
        const pitch = (base - y - 1.3) / rows;
        box(0, x, y, 3.65, base - y);
        if (i === 1) {
          line(0, x + 0.6, y, x + 0.6, y - 0.5, x + 1.8, 0, x + 3.1, y - 0.5, x + 3.1, y);
        } else {
          box(ink, x + 0.45, y - 0.7, 1.7, 0.7);
          line(0, x + 2.9, y, x + 2.9, y - 1.48);
        }
        const striped = random() < 0.35;
        for (let j = 0; j < rows; j++) {
          const top = y + 0.35 + j * pitch;
          if (striped) shade(ink, x + 0.35, top, 2.95, pitch * 0.53);
          else
            for (const side of [x + 0.41, x + 2.1]) {
              (random() < 0.5 ? box : shade)(ink, side, top, 1.12, 0.56 * pitch);
            }
        }
        line(0, x, base - 1, x + 3.65, base - 1);
        shade(ink, x + 0.5, base - 0.75, 2.65, 0.5);
      }
    },
  },
  {
    name: 'Station',
    w: 5,
    h: 3,
    draw({ a, b, c, curve, line, box, shade, oval }) {
      curve(0, 6, 5, 5.9, 4.8, 1, 2);
      curve(a, 6, 5, 5.15, 3.9, 1, 2);
      line(0, 0.1, 5, 0.1, 12, 11.9, 12, 11.9, 5, 0.1, 5);
      oval(b, 6, 3.2, 0.92, 1.44);
      for (let i = 0; i < 5; i++) {
        const x = 1.56 + i * 2.2;
        curve(b, x, 8.4, 0.78, 1.6, 1, 2);
        for (const side of [-0.78, 0.78]) line(0, x + side, 8.4, x + side, 12);
        shade(i % 2 ? c : a, x - 0.36, 8.8, 0.72, 2.6);
      }
      line(c, 0.1, 5.9, 11.9, 5.9);
    },
  },
  {
    name: 'Shops',
    w: 4,
    h: 3,
    draw({ line, a, b, c, box, shade }) {
      box(0, 0.4, 0.2, 11.2, 11.6);
      for (let i = 0; i < 7; i++) {
        const x = 0.2 + 1.66 * i;
        if (i % 2 === 0) shade(a, x, 3.8, 1.48, 2.1);
        else box(b, x, 3.8, 1.5, 2.1);
      }
      for (let i = 0; i < 5; i++) box(0, 1 + i * 2.1, 0.9, 1.29, 1.91);
      box(b, 1.2, 7, 5.8, 3.5);
      line(c, 4, 7, 4, 10.5);
      box(0, 8, 7, 2.7, 4.8);
      shade(c, 8.6, 7.8, 1.5, 1.1);
    },
  },
  {
    name: 'Round tower',
    w: 2,
    h: 6,
    draw({ a, b, c, oval, curve, line, height, nib }) {
      const floors = Math.max(3, Math.floor(height / (nib * 6)));
      oval(0, 6, 0.65, 5.8, 0.65);
      for (const x of [0.2, 11.8]) line(0, x, 0.65, x, 11.3);
      for (let i = 1; i <= floors; i++) {
        const y = 0.65 + (i * 10.65) / floors;
        curve(a, 6, y, 5.8, 0.65, 0, 1);
        for (let j = 1; j <= 5; j++) {
          const x = 2 * j,
            base = y + 0.65 * Math.sqrt(1 - ((x - 6) / 5.8) ** 2);
          line(j % 2 ? b : c, x, base - 10.65 / floors + 0.16, x, base - 0.15);
        }
      }
    },
  },
  {
    name: 'Glass offices',
    w: 4,
    h: 5,
    draw({ a, b, c, line, stroke, box, shade }) {
      line(0, 0, 12, 0, 1.2, 7, 0, 12, 1, 12, 12, 0, 12);
      for (let i = 1; i < 9; i++) {
        const x = i * 1.3;
        line(a, x, Math.abs(x - 7) * 0.19, x, 11.9);
      }
      for (let i = 0; i < 10; i++) {
        const y = 1.8 + i;
        stroke(
          i % 3 ? b : 0,
          sample(14, (t) => [12 * t, y + 0.38 * Math.cos(4 * t + i * 0.18)])
        );
      }
      box(0, 0, 1, 4.7, 1.6);
      shade(c, 0.4, 1.4, 3.9, 0.8);
    },
  },
  {
    name: 'City hall',
    w: 4,
    h: 4,
    draw({ a, b, c, line, box, curve, oval, shade }) {
      curve(b, 6, 3.3, 2.5, 2.5, 1, 2);
      line(0, 6, 0, 6, 0.8);
      box(0, 3.5, 3.3, 5, 8.7);
      oval(a, 6, 5.2, 1.3);
      line(0, 6, 4.4, 6, 5.2, 6.8, 5.5);
      curve(b, 6, 9.1, 1.35, 1.35, 1, 2);
      line(b, 4.65, 9.1, 4.65, 12, 7.35, 12, 7.35, 9.1);
      for (const x of [0, 8.5]) {
        box(a, x, 5.8, 3.5, 6.2);
        shade(c, x, 5, 3.5, 0.8);
        for (const y of [6.6, 9.3]) box(0, x + 0.8, y, 1.9, 1.7);
      }
    },
  },
  {
    name: 'Factory',
    w: 4,
    h: 3,
    draw({ box, line, a, b, c, shade }) {
      line(0, 0, 12, 0, 6, 4, 3.4, 4, 6, 8, 3.4, 8, 6, 12, 3.4, 12, 12, 0, 12);
      line(a, 8.5, 5.5, 8.9, 0.2, 10.7, 0.2, 10.9, 4);
      line(a, 1, 5, 1, 1.6, 2.5, 1.6, 2.5, 4.2);
      for (const y of [1.1, 2.4, 3.7]) line(b, 8.8, y, 10.8, y);
      for (let i = 0; i < 5; i++) box(b, 0.65 + 2.2 * i, 6.8, 1.35, 1.7);
      shade(c, 0.6, 9.5, 6.8, 1.7);
      box(0, 8.3, 9.5, 2.9, 2.5);
    },
  },
  { name: 'Hatchback', w: 3, h: 2, draw: (d) => vehicle(d, false) },
  { name: 'Bus', w: 4, h: 2, draw: (d) => vehicle(d, true) },
  {
    name: 'Car park',
    w: 4,
    h: 3,
    draw({ a, b, c, stroke, box, line, random, shade }) {
      stroke(0, [
        [4, 12],
        [0, 12],
        [0, 0],
        [12, 0],
        [12, 12],
        [8, 12],
      ]);
      for (const x of [3, 9]) {
        line(a, x, 1, x, 11);
        for (let i = 0; i < 5; i++) {
          const y = 1 + 2 * i;
          line(a, x - 2.2, y, x + 2.2, y);
          if (random() < 0.38) continue;
          const left = x + (random() < 0.5 ? -2.3 : 0.3);
          box(random() < 0.5 ? b : c, left, y + 0.4, 2, 1.2);
          shade(0, left + 0.7, y + 0.6, 0.6, 0.8);
        }
      }
    },
  },
  {
    name: 'Ring road',
    w: 6,
    h: 4,
    draw({ line, stroke, box, a, b, c, random }) {
      for (const offset of [0, 1.4]) {
        stroke(
          0,
          sample(80, (t) => {
            const x = Math.cos(t * tau),
              y = Math.sin(t * tau);
            return [
              6 + Math.sign(x) * Math.abs(x) ** 0.4 * (6 - offset),
              6 + Math.sign(y) * Math.abs(y) ** 0.4 * (6 - offset * 1.45),
            ];
          }).slice(1),
          true
        );
      }
      for (const y of [1, 11]) for (let x = 2; x < 10; x += 1.2) line(0, x, y, x + 0.55, y);
      box(a, 3, 3.4, 6, 5.2);
      for (let i = 0; i < 4; i++) {
        const x = 3.6 + i * 1.4;
        line(b, x, 4.1, x, 7.9);
      }
      for (const y of [0.45, 10.4]) box(c, 3 + random() * 5, y, 1.6, 1.1);
    },
  },
  {
    name: 'Suspension bridge',
    w: 7,
    h: 3,
    draw({ a, b, c, line, stroke, wave, box }) {
      for (const x of [2.3, 9.1]) box(0, x, 0, 0.6, 11);
      const cable = (t: number) => 0.8 + 5.9 * 4 * t * (1 - t);
      stroke(
        a,
        sample(26, (t) => [2.9 + t * 6.2, cable(t)])
      );
      for (let j = 1; j < 9; j++) line(c, 2.9 + j * 0.62, cable(j / 10), 2.9 + j * 0.62, 8);
      line(a, 0, 8, 2.3, 0.8);
      line(a, 9.7, 0.8, 12, 8);
      line(0, 0, 8, 12, 8);
      line(b, 0, 9.1, 12, 9.1);
      wave(b, 0, 11.3, 12, 0.48, 5);
    },
  },
  {
    name: 'Metro train',
    w: 7,
    h: 2,
    draw({ a, b, c, line, box, shade, oval }) {
      line(0, 0, 8.9, 0, 1.8, 10.8, 1.8, 12, 7.3, 12, 8.9, 0, 8.9);
      for (let i = 0; i < 9; i++) {
        const x = 0.3 + 1.17 * i;
        if (i % 3 === 1) box(b, x, 3, 0.82, 5.9);
        else shade(a, x, 3.3, 0.82, 2.2);
      }
      line(c, 0, 6.9, 11.75, 6.9);
      for (const x of [0.9, 2.5, 8.8, 10.2]) oval(0, x, 10.1, 0.37, 1.16);
      line(0, 0, 11.6, 12, 11.6);
    },
  },
];

export const industry: Glyph[] = [
  city.find((g) => g.name === 'Factory')!,
  {
    name: 'Cooling towers',
    w: 4,
    h: 3,
    draw({ a, b, c, line, oval, stroke }) {
      for (const x of [3, 9]) {
        oval(0, x, 2.3, 2.1, 0.65);
        for (let i = -2; i <= 2; i++)
          stroke(
            i === 0 ? a : 0,
            sample(16, (t) => [x + i * (0.85 + 1.25 * (t - 0.36) ** 2), 2.5 + 9 * t])
          );
        line(b, x - 2.7, 11.6, x + 2.7, 11.6);
        line(c, x - 1, 1.1, x, 0.3, x + 1, 0.9);
      }
    },
  },
  {
    name: 'Crane',
    w: 5,
    h: 4,
    draw({ a, b, c, line, box, curve }) {
      box(0, 2.3, 2.7, 1.7, 9.3);
      line(a, 0, 2.7, 0, 1.7, 12, 1.7, 12, 2.7, 0, 2.7);
      line(0, 0, 1.7, 3, 0, 10.8, 1.7);
      for (let i = 0; i < 5; i++) line(b, 2.4, 3 + i * 1.8, 3.9, 3.9 + i * 1.8, 2.4, 4.8 + i * 1.8);
      box(c, 4, 3, 1.9, 1.9);
      line(0, 10, 2.7, 10, 7);
      curve(b, 9.4, 7, 0.6, 0.9, 0, 1);
      line(a, 9.4, 8, 7.2, 9.3, 11.6, 9.3, 9.4, 8);
      box(c, 7.2, 9.3, 4.4, 2.4);
    },
  },
  {
    name: 'Pressure gauge',
    w: 3,
    h: 3,
    draw({ oval, line, box, a, b, c }) {
      oval(0, 6, 5.2, 5);
      oval(a, 6, 5.2, 4.2);
      for (let i = 0; i < 9; i++) {
        const u = (0.38 + 0.092 * i) * tau;
        line(b, 6 + 3 * Math.cos(u), 5.2 + 3 * Math.sin(u), 6 + 3.8 * Math.cos(u), 5.2 + 3.8 * Math.sin(u));
      }
      line(0, 5.4, 5.5, 8.3, 3.1, 6.3, 5.9, 5.4, 5.5);
      box(c, 4.7, 10.2, 2.6, 1.6);
    },
  },
  {
    name: 'Sprocket',
    w: 3,
    h: 3,
    draw({ oval, stroke, a, b }) {
      stroke(
        0,
        Array.from({ length: 40 }, (_, i) => {
          const r = i % 4 < 2 ? 6 : 4.6;
          return [6 + r * Math.sin((tau * i) / 40), 6 + r * Math.cos((tau * i) / 40)];
        }),
        true
      );
      oval(a, 6, 6, 3.7);
      oval(b, 6, 6, 1.7);
    },
  },
  {
    name: 'Oscilloscope',
    w: 5,
    h: 3,
    draw({ box, line, oval, a, b, c, wave }) {
      box(0, 0, 0.5, 12, 10);
      box(a, 0.8, 1.4, 8, 8.2);
      wave(b, 1, 5.5, 7.6, 3.2, 2);
      wave(c, 1, 5.5, 7.6, 2, 3, Math.PI);
      for (const y of [3, 6, 8.7]) oval(0, 10.4, y, 0.8, 1.1);
      for (const x of [2, 9]) line(b, x, 10.5, x, 12, x + 1, 12, x + 1, 10.5);
    },
  },
  {
    name: 'Belt drive',
    w: 7,
    h: 3,
    draw({ oval, stroke, a, b, c, shade }) {
      for (let i = 0; i < 3; i++) {
        const r = 4.2 - i * 0.72;
        const angle = Math.atan2(-3, (8.2 * 7) / 3);
        const end = (x: number, y: number, phase: number) =>
          sample(16, (t) => {
            const u = angle + phase + Math.PI * t;
            return [x + (3 / 7) * r * Math.cos(u), y + r * Math.sin(u)] as [number, number];
          });
        stroke([a, b, c][i]!, [...end(10.1, 4.4, -Math.PI / 2), ...end(1.9, 7.4, Math.PI / 2)], true);
      }
      oval(0, 1.9, 7.4, 0.97, 2.25);
      shade(a, 4.4, 5.4, 2.7, 0.94);
      oval(b, 10.1, 4.4, 0.56, 1.3);
      oval(0, 10.1, 4.4, 0.95, 2.25);
    },
  },
  {
    name: 'Radio mast',
    w: 3,
    h: 5,
    draw({ line, a, b, curve, dot }) {
      line(0, 1, 12, 6, 2.3, 11, 12, 1, 12);
      line(a, 2.3, 9.5, 9.7, 9.5, 4.1, 6.2, 7.9, 6.2, 2.3, 9.5);
      dot(b, 6, 2, 0.65);
      for (const r of [2.6, 4.8]) {
        curve(a, 6, 2, r, r * 0.57, -0.25, 0.25);
        curve(b, 6, 2, r, r * 0.57, 0.75, 1.25);
      }
    },
  },
  {
    name: 'Steam engine',
    w: 5,
    h: 3,
    draw({ a, b, c, box, line, oval, shade }) {
      box(0, 0.4, 1.6, 3.2, 7.1);
      box(a, 1, 2.6, 2, 2.7);
      line(0, 3.6, 4.6, 10.7, 4.6, 10.7, 8.7, 3.6, 8.7);
      line(b, 8.8, 4.6, 8.8, 2.2, 8.1, 0.6, 10.6, 0.6, 10, 2.2, 10, 4.6);
      for (let i = 0; i < 4; i++) line(c, 4.5 + i, 4.6, 4.5 + i, 8.7);
      shade(b, 0, 0.6, 4, 0.8);
      for (const x of [1.8, 4.4, 7, 9.6]) oval(0, x, 10.3, 0.97, 1.6);
      line(a, 1.8, 10.3, 7, 10.3);
      line(0, 10.7, 8.7, 12, 11.6, 10.8, 11.6);
    },
  },
];
