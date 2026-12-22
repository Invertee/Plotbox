import { sample, tau, type Glyph, type Illustration } from './drawing';

function hut(d: Illustration, beach: boolean) {
  const { a, b, c, line, box, oval, shade } = d;
  if (!beach) box(b, 8.5, 0.5, 1.6, 3.5);
  line(0, 0, 4.5, 6, 0, 12, 4.5, 0, 4.5);
  line(a, 0.8, 4.4, 6, 1, 11.2, 4.4);
  oval(b, 6, 3.2, 0.8);
  box(0, 1, 4.5, 10, 6.6);
  box(c, 4.4, 6, 3.2, 5.1);
  line(0, 5.3, 8.5, 5.8, 8.5);
  for (const x of [1.7, 8.2]) {
    if (beach) {
      line(a, x, 5, x, 10.6);
      line(b, x + 1.3, 5, x + 1.3, 10.6);
      line(0, x, 11.1, x, 12);
    } else {
      box(a, x, 6, 2.1, 2.5);
      shade(b, x, 9.4, 2.1, 0.8);
    }
  }
  line(0, 3.5, 12, 8.5, 12);
}

function sunburst({ a, b, c, line, oval }: Illustration) {
  oval(0, 6, 6, 3.6);
  oval(a, 6, 6, 2.9);
  for (let i = 0; i < 16; i++) {
    const u = (tau * i) / 16,
      r = i % 2 ? 5.2 : 6;
    line(i % 2 ? b : c, 6 + 4.3 * Math.cos(u), 6 + 4.3 * Math.sin(u), 6 + r * Math.cos(u), 6 + r * Math.sin(u));
  }
}

export const beach: Glyph[] = [
  {
    name: 'Palm island',
    w: 4,
    h: 4,
    draw({ a, b, c, line, stroke, oval, wave, curve }) {
      curve(0, 6, 10, 5.8, 1.4, 1, 2);
      for (const x of [4.4, 5.3])
        stroke(
          0,
          sample(10, (t) => [x + 1.8 * t * t, 3.4 + t * 5.2])
        );
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const u = 1.9 + i * 1.18;
          stroke(
            i % 2 ? a : b,
            sample(14, (t) => [4.9 + s * u * t, 3.4 - (3 - i) * Math.sin(2.6 * t) + i * t])
          );
        }
      line(a, 4.4, 5, 5.4, 5.3);
      line(a, 5, 6.7, 6.1, 6.4);
      oval(c, 10.1, 6.8, 1.55);
      wave(b, 0, 11.4, 12, 0.5, 3.5);
    },
  },
  { name: 'Beach hut', w: 3, h: 3, draw: (d) => hut(d, true) },
  { name: 'Sun', w: 2, h: 2, draw: sunburst },
  {
    name: 'Beach ball',
    w: 3,
    h: 3,
    draw({ oval, stroke, a, b, c }) {
      oval(0, 6, 6, 5.8);
      oval(c, 4.5, 3.2, 1);
      for (let i = 0; i < 7; i++) {
        const angle = (i * tau) / 7;
        stroke(
          [a, b, c][i % 3]!,
          sample(16, (t) => {
            const u = angle + 1.25 * t,
              r = 1 + 4.8 * t;
            return [6 - 1.5 * (1 - t) ** 2 + r * Math.cos(u), 6 - 2.8 * (1 - t) ** 2 + r * Math.sin(u)];
          })
        );
      }
    },
  },
  {
    name: 'Sloop',
    w: 4,
    h: 4,
    draw({ a, b, c, line, wave }) {
      line(0, 0, 8.6, 12, 8.6, 9.9, 10.4, 2, 10.4, 0, 8.6);
      line(0, 5, 0, 5, 8.6);
      line(a, 5.8, 0.8, 5.8, 7.8, 11.1, 7.8, 5.8, 0.8);
      line(b, 4.25, 2.1, 0.5, 7.8, 4.25, 7.8, 4.25, 2.1);
      for (let i = 0; i < 3; i++) line(c, 6.6, 3.4 + i, 7.5 + 0.76 * i, 3.4 + i);
      wave(b, 0, 11.45, 12, 0.48, 3);
    },
  },
  {
    name: 'Crab',
    w: 3,
    h: 2,
    draw({ oval, line, curve, dot, a, b }) {
      oval(a, 6, 7, 3.6, 3.6);
      for (const s of [-1, 1]) {
        const x = 6 + s * 4.6;
        line(0, 6 + 3 * s, 6, x, 4);
        line(b, x - 1.3, 0, x, 2, x + 1.3, 0);
        curve(b, x, 1, 1.3, 2.6, 0, 1);
        for (let j = 0; j < 3; j++)
          line(a, 6 + s * (3.4 - j * 0.6), 7 + j * 1.55, x, 7 + j * 1.55, x + s * 0.95, 8.5 + j * 1.55);
        dot(0, 6 + s * 1.3, 6.1, 0.55);
      }
      curve(0, 6, 7.5, 1.15, 1, 0, 1);
    },
  },
  {
    name: 'Whale',
    w: 4,
    h: 3,
    draw({ a, b, c, line, curve, dot, wave }) {
      curve(0, 4.5, 7, 4.2, 3.8, 0.98, 2);
      line(0, 8.7, 7, 9.7, 6, 8.9, 3.4, 10.5, 4.2, 12, 2.7, 11.6, 6.9, 8.4, 9.8, 3, 9.8, 0.3, 7.2);
      dot(a, 2.65, 5.9, 0.6);
      line(b, 0.8, 8, 3, 8);
      curve(c, 5.5, 7, 1.35, 1.75, 0, 1);
      curve(a, 3, 2.7, 1.2, 1.8, 1, 2);
      curve(b, 5.6, 2.7, 1.4, 2.6, 1, 2);
      wave(a, 0, 11.25, 12, 0.55, 4);
    },
  },
  {
    name: 'Parasol',
    w: 3,
    h: 3,
    draw({ curve, line, stroke, a, b, c }) {
      curve(0, 6, 5.4, 6, 5.1, 1, 2);
      for (let i = 0; i < 4; i++) curve(i % 2 ? a : b, 1.5 + 3 * i, 5.4, 1.5, 1, 0, 1);
      for (const s of [-1, 1])
        stroke(
          c,
          sample(10, (t) => [6 + s * 3 * Math.sin((t * Math.PI) / 2), 0.3 + t * 5.1])
        );
      line(0, 6, 0.4, 6, 11.7);
      line(b, 1, 11.7, 11, 11.7);
      line(a, 0, 8, 1.5, 10, 4.8, 10);
      line(c, 10.9, 8.7, 9, 10.6, 7, 10.6);
    },
  },
  {
    name: 'Lighthouse',
    w: 2,
    h: 5,
    draw({ line, box, shade, a, b, c }) {
      line(0, 1, 12, 3.5, 3.5, 8.5, 3.5, 11, 12, 1, 12);
      for (let i = 0; i < 4; i++) {
        const y = 4.6 + 1.85 * i;
        line(a, 3.25 - i * 0.52, y + 0.9, 8.65 + i * 0.52, y);
        line(a, 3.25 - i * 0.52, y + 1.35, 8.65 + i * 0.52, y + 0.45);
      }
      box(b, 3.1, 1.3, 5.8, 2.1);
      shade(c, 4.9, 1.8, 2.2, 1.1);
      line(0, 1.6, 1.3, 6, 0, 10.4, 1.3, 1.6, 1.3);
      line(b, 1.4, 3.5, 10.6, 3.5);
    },
  },
  {
    name: 'Fish',
    w: 3,
    h: 2,
    draw({ a, b, c, oval, line, curve, dot }) {
      oval(0, 4.5, 6, 4.35, 4.2);
      line(a, 8.8, 6, 12, 1.7, 12, 10.3, 8.8, 6);
      dot(b, 1.95, 5, 0.6);
      for (let i = 0; i < 3; i++) curve(i % 2 ? a : c, 3 + i * 1.55, 6, 1, 3.5, -0.43, 0.43);
      line(0, 3, 2, 5, 0, 6, 2);
    },
  },
];

export const nature: Glyph[] = [
  {
    name: 'Dragonfly',
    w: 4,
    h: 3,
    draw({ a, b, c, oval, stroke, line }) {
      for (const side of [-1, 1]) {
        oval(0, 6 + side * 0.55, 1.3, 0.51, 0.78);
        for (const wing of [-1, 1]) {
          stroke(
            wing === 1 ? a : b,
            sample(24, (t) => {
              const d = 0.65 + 5.1 * Math.sin(t * Math.PI);
              return [6 + side * d, 4.2 + wing * (0.4 + 0.54 * d + Math.sin(t * tau))];
            }),
            true
          );
        }
      }
      oval(0, 6, 4.1, 0.66, 1.84);
      line(c, 6, 6, 6, 12);
      for (const y of [6.5, 8, 9.5, 11]) line(a, 5.55, y, 6.45, y);
    },
  },
  { name: 'Cabin', w: 3, h: 3, draw: (d) => hut(d, false) },
  {
    name: 'Fir',
    w: 2,
    h: 3,
    draw({ a, b, line }) {
      for (let i = 0; i < 3; i++) {
        const w = 3.5 + i * 1.2,
          y = 0.2 + i * 2.65;
        line(i % 2 ? a : b, 6 - w, y + 4.9, 6, y, 6 + w, y + 4.9, 6, y + 3.2, 6 - w, y + 4.9);
      }
      line(0, 6, 8.9, 6, 12);
      line(a, 3.5, 12, 8.5, 12);
    },
  },
  {
    name: 'Orchard',
    w: 3,
    h: 4,
    draw({ a, b, c, line, oval, dot, random }) {
      oval(a, 6, 4.4, 5.9, 4.25);
      line(0, 5.1, 11.9, 5.5, 7, 2.5, 4.8);
      line(0, 6.9, 11.9, 6.5, 6.6, 9.6, 3.9);
      line(b, 5.5, 7, 6, 3);
      for (let i = 0; i < 10; i++)
        dot(random() < 0.6 ? b : c, 6 + 4.6 * Math.cos((i * tau) / 10), 4.4 + 3.3 * Math.sin((i * tau) / 10), 0.53);
      line(a, 1, 12, 11, 12);
    },
  },
  {
    name: 'Rainbow',
    w: 5,
    h: 3,
    draw({ curve, a, b, c }) {
      for (let i = 0; i < 5; i++) curve([a, b, 0, c, b][i]!, 6, 10, 5.85 - i * 0.76, 9.45 - i * 1.25, 1, 2);
      for (const x of [1.8, 10.2]) curve(0, x, 10, 1.8, 1.8, 0, 1);
    },
  },
  {
    name: 'Glacier river',
    w: 4,
    h: 5,
    draw({ a, b, c, stroke, line }) {
      line(0, 0, 4.5, 3.8, 0.1, 7.4, 4.5, 12, 4.5, 9.2, 1, 6.5, 3.4);
      line(b, 1.8, 2.4, 3, 2.1, 4, 2.85, 5.5, 2.1);
      for (let i = 0; i < 4; i++)
        stroke(
          i % 2 ? a : c,
          sample(42, (t) => [5.1 + (1.8 + 2 * t) * Math.sin(2 * tau * t) + i * (0.56 + 0.6 * t), 4.5 + 7.5 * t])
        );
      for (const x of [1, 10.8]) line(0, x, 6, x - 0.9, 8, x + 0.9, 8, x, 6);
    },
  },
  {
    name: 'Sunflower',
    w: 3,
    h: 4,
    draw({ a, b, c, oval, line, stroke, dot }) {
      for (let i = 0; i < 10; i++) {
        const u = (tau * i) / 10;
        stroke(
          i % 2 ? a : c,
          sample(14, (t) => {
            const r = 3.6 + 1.8 * Math.cos(t * tau),
              v = u + 0.25 * Math.sin(t * tau);
            return [6 + r * Math.cos(v), 4.1 + 0.75 * r * Math.sin(v)];
          }),
          true
        );
      }
      oval(0, 6, 4.1, 1.7, 1.25);
      dot(b, 6, 4.1, 0.8);
      line(0, 6, 8.2, 6, 12);
      line(b, 6, 11, 9, 8.9, 11.8, 9, 9.6, 10.5, 6, 11, 1, 8.8, 2, 10.7, 6, 11.8);
    },
  },
  {
    name: 'Mushrooms',
    w: 3,
    h: 3,
    draw({ curve, line, oval, dot, a, b, c }) {
      curve(0, 5.1, 5, 4.9, 4.8, 1, 2);
      line(0, 0.2, 5, 10, 5);
      line(a, 4.1, 5, 3.1, 11.8, 6.2, 11.8, 6, 5);
      for (const x of [2.4, 5, 7.6]) oval(b, x, x === 5 ? 1.9 : 3.4, 0.82);
      curve(c, 9.4, 9, 2.6, 2.35, 1, 2);
      line(0, 6.8, 9, 12, 9);
      line(0, 9.4, 9, 9.4, 12);
      dot(a, 9.4, 8, 0.5);
    },
  },
  {
    name: 'Butterfly',
    w: 3,
    h: 3,
    draw({ a, b, c, oval, line, stroke }) {
      line(0, 4, 0, 6, 2.5, 8, 0);
      oval(0, 6, 6, 0.65, 3.5);
      for (const s of [-1, 1]) {
        stroke(
          a,
          sample(28, (t) => [
            6 + s * (0.6 + 5.3 * Math.sin(Math.PI * t)),
            4.2 + 2.8 * Math.sin(t * tau) - 0.8 * Math.sin(t * Math.PI),
          ])
        );
        oval(b, 6 + 3 * s, 9.2, 2.45, 2.65);
        oval(c, 6 + 3.5 * s, 3.5, 1.1);
      }
    },
  },
  {
    name: 'Rain cloud',
    w: 4,
    h: 2,
    draw({ a, b, c, line, curve }) {
      curve(0, 2.5, 4.8, 2.4, 2.5, 0.5, 1.5);
      curve(0, 5.5, 2.7, 3, 2.6, 1, 2);
      curve(0, 9, 5, 2.9, 2.3, 1.45, 2.5);
      line(0, 2.5, 7.3, 9, 7.3);
      for (let i = 0; i < 7; i++) line([a, b, c][i % 3]!, 2 + i * 1.55, 8.3, 1 + i * 1.55, i % 2 ? 10.5 : 12);
    },
  },
];
