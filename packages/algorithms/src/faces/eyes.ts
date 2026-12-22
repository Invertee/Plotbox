import type { Features, Pen } from './ink';

export const brows: Features = {
  'Clouds': p => {
    p.path(-11, 4).q(-13, -9, -3, -3).q(0, -9, 5, -4).q(14, -6, 12, 3);
    if (p.fine) p.path(-4, 4).l(5, 4);
  },
  'Pincers': p => p.path(-11, -5).l(-8, 4).l(11, 0),
  'Lopsided': p => p.path(-10, 4).q(-7, -5, -1, -3).q(7, 1, 12, -4),
  'Plumes': p => {
    const b = p.path(-12, 4).q(5, -13, 14, -4);
    if (!p.compact) b.q(5, -3, 4, 2).l(1, 0).q(-7, 8, -12, 4).close();
  },
  'Suspended': p => p.path(-9, -2).q(-3, 2, 0, 0).q(6, -4, 11, -1),
  'Swoosh': p => p.path(-10, -6).c(-11, 5, 1, 7, 12, -2),
  'Commas': p => {
    const b = p.path(-8, 4).q(-7, -7, 10, -4);
    if (!p.compact) b.c(16, -3, 12, 3, 8, 3).q(0, 0, -8, 4).close();
  },
  'Broken': p => {
    p.path(-11, 1).l(-2, -1);
    p.path(5, -3).l(11, -4);
  },
  'Raised': p => {
    const brow = p.path(-12, 1).q(-4, -9, 11, -3);
    if (!p.compact) brow.q(16, 1, 11, 2).q(-2, 0, -9, 5).q(-14, 6, -12, 1).close();
  },
  'Worried': p => p.path(-11, -5).q(-5, 4, 11, 3),
  'Stormy': p => {
    const brow = p.path(-11, 4).l(11, -6);
    if (!p.compact) brow.q(14, -3, 12, 0).l(-8, 9).q(-12, 8, -11, 4).close();
  },
  'Peaks': p => p.path(-10, 2).q(-3, -4, 3, -5).q(7, -5, 11, 1),
  'Tufts': p => {
    const n = p.compact ? 2 : 3;
    for (let i = -n; i <= n; i++) {
      const x = i * 10 / n;
      p.path(x - 1, -5 + Math.abs(i)).l(x + 1, 1 + Math.abs(i));
    }
  },
  'Dots': p => p.dot(1, 1, 3),
  'Bushy': p => {
    if (p.compact) p.path(-10, 1).l(-4, -4).l(2, 1).l(9, -3);
    else p.path(-11, 4).q(-15, -4, -7, -4).q(-2, -11, 4, -5)
      .q(12, -7, 14, 1).q(14, 7, 6, 4).q(2, 9, -4, 4).q(-8, 7, -11, 4).close();
  },
  'Bars': p => {
    const stroke = p.path(-8, -3).l(9, -3);
    if (!p.compact) stroke.q(14, 0, 10, 4).l(-8, 3).q(-12, 1, -8, -3).close();
  },
};

// The local x axis points towards the ear. Gaze is shared in page coordinates.
type Eye = (pen: Pen, gaze: number, left: boolean) => void;

function shut(p: Pen) {
  p.path(-9, -3).c(-8, 5, 7, 7, 10, -3);
  if (!p.compact) {
    p.path(7, 1).l(11, 5);
    p.path(2, 3).l(4, 8);
  }
}

function startled(p: Pen, gaze: number) {
  p.oval(0, 0, 10, 11);
  p.dot(gaze * 4, 1, 2.2);
}

export const eyes: Record<string, Eye> = {
  'Gumdrop': (p, gaze) => {
    p.path(-10, 6).c(-13, -19, 11, -15, 10, 6).q(0, 10, -10, 6).close();
    if (!p.compact) p.dot(gaze * 3, 1, 2.6);
  },
  'Cat nap': p => {
    p.path(-9, -4).q(2, 11, 10, -4);
    p.path(8, -1).l(13, -2);
    if (p.fine) {
      p.path(6, 1).l(11, 4);
      p.path(3, 3).l(6, 8);
      p.path(-1, 3).l(-1, 8);
    }
  },
  'Swivels': (p, gaze, left) => {
    p.oval(0, 0, 10, 11);
    p.path(4 * gaze, left ? 8 : -7).l(4 * gaze, left ? 1 : 0);
    if (p.fine) p.path(12, -6).q(16, -1, 12, 5);
  },
  'Fish eyes': (p, gaze) => {
    p.path(-14, 1).q(9, -18, 11, 1).q(10, 15, -14, 1).close();
    if (!p.compact) p.dot(3 + gaze * 3, 0);
  },
  'Enchanted': p => {
    p.path(0, -13).q(-2, -5, -11, 0).q(-3, 2, 0, 13)
      .q(3, 5, 11, 0).q(4, -4, 0, -13).close();
    if (p.fine) p.path(10, -7).l(12, -11);
  },
  'Studious': (p, gaze) => {
    p.path(-10, -9).q(2, -13, 9, -6);
    p.path(-7, -4).q(-10, 10, 0, 10).q(9, 11, 7, -2);
    if (!p.compact) p.dot(gaze*2, 2, 1.8);
  },
  'Boggle': (p, gaze) => {
    p.oval(0, 0, 13, 14);
    if (!p.compact) p.oval(gaze * 3, -2, 6.2, 6.8);
    if (p.fine || p.compact) p.dot(gaze * 3.5, -2, 1.8);
  },
  'Dewdrops': (p, gaze) => {
    p.path(-8, 5).c(-13, -5, -1, -10, 2, -14).c(4, -12, 12, 0, 8, 8)
      .q(-2, 18, -8, 5).close();
    if (!p.compact) p.dot(gaze * 3, 4, 2.3);
  },
  'Starry': p => p.path(0, -13).l(4, -4).l(13, -3).l(6, 3).l(8, 12)
    .l(0, 7).l(-8, 12).l(-6, 3).l(-13, -3).l(-4, -4).close(),
  'Moonlit': p => {
    p.path(6, -12).c(-15, -13, -14, 13, 8, 12)
      .q(-3, 1, 6, -12).close();
  },
  'Grumpy': (p, gaze) => {
    p.path(-12, 5).q(6, 1, 13, -7);
    p.path(-10, 5).q(4, 22, 11, -5);
    if (p.fine) p.dot(gaze * 2 + 2, 6);
  },
  'Waterworks': p => {
    p.path(-11, 2).c(-9, -9, 4, -13, 10, -2);
    p.path(8, 3).c(13, 10, 10, 13, 6, 13).q(-2, 13, 8, 3).close();
  },
  'Lemon': (p, gaze) => {
    p.path(-13, 2).q(1, -16, 13, -1).q(3, 15, -13, 2).close();
    if (!p.compact) p.path(gaze * 4, -2).l(gaze * 4, 3);
  },
  'Glance up': (p, gaze) => {
    p.oval(0, 0, 10, 12);
    p.dot(4 * gaze, -6, 2.6);
    if (p.fine) p.path(-9, 15).q(5, 20, 10, 13);
  },
  'Sawtooth': p => p.path(-12, 2).l(-6, -5).l(1, 5).l(7, -4).l(13, 2),
  'Buttons': p => {
    p.oval(0, 0, 12);
    p.path(-4, -4).l(4, 4);
    if (!p.compact) p.path(-4, 4).l(4, -4);
  },
  'Stunned': (p, gaze, left) => {
    if (left) p.dot(gaze * 4, 0, 3.5);
    else {
      p.oval(0, 0, 12, 14);
      p.dot(gaze * 5, 3, 2.7);
      if (p.fine) p.path(9, 15).l(13, 9);
    }
  },
  'Unimpressed': (p, gaze) => {
    p.path(-10, -2).q(-1, -5, 12, -1);
    p.path(-11, 4).q(-1, 10, 11, 4);
    if (p.fine) p.dot(gaze * 5, 1, 1.5);
  },
  'Wide awake': startled,
  'Wink': (p, gaze, left) => left ? shut(p) : startled(p, gaze),
  'Daydream': p => shut(p),
  'In stitches': p => p.path(-10, 3).c(-5, -8, 5, -9, 11, 3),
  'Peepers': (p, gaze) => {
    p.oval(0, 0, 7, 14);
    if (!p.compact) p.dot(gaze * 2.5, 6, 2.1);
    if (p.fine) p.path(5, -10).l(10, -13);
  },
  'Side eye': (p, gaze) => {
    p.path(-11, -2).q(-9, 10, 4, 7).q(10, 6, 11, -4);
    p.path(-12, -3).q(2, -1, 13, -5);
    if (!p.compact) p.dot(gaze * 5, 2);
    if (p.fine) p.path(6, 12).q(1, 15, -5, 12);
  },
  'Pinpricks': (p, gaze) => {
    p.dot(gaze * 3, 0, 3.5);
    if (!p.compact) p.path(4, 9).q(9, 7, 9, 1);
  },
  'Googly': (p, gaze, left) => {
    p.oval(0, 0, left ? 13 : 9, left ? 13 : 8);
    p.dot(gaze * 4, left ? -4 : 3, 2.4);
  },
  'Giddy': p => {
    const stroke = p.path(12, 0);
    const turns = p.compact ? 1.1 : 1.8;
    for (let i = 1; i <= 36; i++) {
      const a = i * turns * Math.PI / 18, r = 12 - 11 * i / 36;
      stroke.l(r * Math.cos(a), r * Math.sin(a));
    }
  },
  'Butterflies': p => {
    p.path(-5, -9).q(9, -15, 7, 4).q(6, 14, -4, 12).q(-9, 2, -5, -9).close();
    p.path(5, -6).l(11, -10);
    if (!p.compact) {
      p.path(7, 0).l(13, -1);
      p.path(6, 6).l(11, 8);
    }
  },
  'Sleepy': p => {
    p.path(-10, 0).q(0, 6, 11, 0);
    p.path(-8, 7).q(-4, 12, 5, 10);
  },
  'Cross eyed': p => {
    p.oval(-3, 0, 10, 12);
    p.dot(-8, 3, 2.5);
  },
  'Squint': p => p.path(9, -8).l(-6, 1).l(11, 7),
  'Dizzy': p => {
    p.path(-7, -7).l(8, 8);
    p.path(7, -8).l(-8, 8);
  },
  'Lovestruck': p => {
    p.path(0, 11).c(-1, 9, -16, 1, -10, -8)
      .q(-4, -14, 0, -6).q(6, -14, 11, -7).q(16, 0, 0, 11).close();
  },
  'Boxy': (p, gaze) => {
    p.path(-10, -8).l(8, -10).q(13, -8, 10, 5).q(8, 12, -8, 9).q(-12, 9, -10, -8).close();
    p.dot(gaze * 4, 3);
    if (p.fine) p.path(7, -10).l(9, -14);
  },
  'Suspicious': (p, gaze, left) => {
    if (left) p.path(-10, -1).q(0, 3, 10, -2);
    else {
      p.oval(0, 1, 9, 8);
      p.dot(gaze * 3, -1, 2);
      if (!p.compact) p.path(-7, -11).q(-1, -15, 6, -11);
    }
  },
  'Hourglass': p => {
    p.path(-9, -11).l(9, -11).q(2, 0, -9, 11).l(9, 11).q(-2, 0, -9, -11).close();
  },
  'Windswept': (p, gaze) => {
    p.path(-9, 4).q(-5, -11, 13, -9).q(7, 12, -9, 4).close();
    p.dot(1 + gaze * 3, -1, 2);
    if (!p.compact) p.path(5, 8).l(12, 3);
  },
  'Keyholes': p => {
    p.path(-4, 2).c(-16, -14, 16, -14, 4, 2).l(8, 12).l(-7, 12).close();
    if (!p.compact) p.dot(0, -5);
  },
  'Sunrise': (p, gaze) => {
    p.path(-11, 5).l(11, 5);
    p.path(-8, 5).c(-9, -11, 8, -12, 8, 5);
    p.dot(gaze * 3, 0);
    if (p.fine) p.path(1, -10).l(2, -15);
  },
  'Sideways eight': p => p.path(0, 0).c(-15, -22, -14, 21, 0, 0)
    .c(14, -21, 15, 20, 0, 0).close(),
  'Sleepwalker': p => {
    p.path(-11, -8).l(8, -8).l(-7, 8).l(10, 8);
    if (!p.compact) p.path(6, 8).l(10, 13);
  },
  'Searchlights': (p, gaze, left) => {
    p.oval(0, 0, 10, 12);
    if (p.compact) p.dot(3 * gaze, left ? 5 : -5);
    else p.oval(3 * gaze, left ? 5 : -5, 4);
  },
  'Droopy lashes': p => {
    p.path(-10, -9).q(2, 11, 11, -2);
    for (const x of p.compact ? [2] : [-4, 2, 8]) p.path(x, x < 0 ? -1 : 1).l(x + 2, 11);
  },
  'Dropped': p => {
    p.path(-5, -10).c(2, -17, 9, -8, 7, 1).q(7, 10, -2, 10)
      .q(-7, 10, -5, -10).close();
    if (!p.compact) p.path(3, 9).l(9, 14);
  },
};

export const frames: Features = {
  'Octagons': p => p.path(-17, -7).l(-9, -16).l(8, -16).l(17, -7)
    .l(17, 7).l(9, 16).l(-8, 16).l(-17, 7).close(),
  'Aviators': p => p.path(-17, -7).q(-16, -17, -6, -16).l(12, -15)
    .q(21, -14, 18, 1).c(15, 24, -17, 24, -17, -7).close(),
  'Wing tips': p => {
    p.path(-17, -11).l(19, -17).l(17, 6).q(16, 17, 3, 16).l(-9, 15)
      .q(-17, 14, -17, 5).close();
    if (p.fine) p.path(-17, -11).l(-15, -17).l(19, -22).l(19, -17);
  },
  'Saucers': p => p.path(-17, -1).c(-16, -21, 17, -20, 19, -4)
    .c(23, 22, -19, 23, -17, -1).close(),
  'Round': p => p.oval(0, 0, 17, 17),
  'Readers': p => p.path(-17, -13).q(-2, -15, 17, -12).l(16, 7)
    .q(14, 14, 7, 14).l(-10, 14).q(-17, 14, -17, 6).close(),
  'Cat eye': p => p.path(-17, -8).q(0, -16, 19, -16)
    .q(17, 18, -1, 16).q(-17, 16, -17, -8).close(),
};
