import type { Outlines } from './ink';

// The cheek stops at the top of each ear and resumes at the lobe.
export const ears: Outlines = {
  'Hoops': p => {
    const edge = p.path(0, -10).c(19, -14, 11, 13, 0, 10);
    p.path(5, 5).c(23, 3, 14, 27, 7, 20).q(2, 15, 5, 5).close();
    return edge;
  },
  'Rolls': p => {
    const edge = p.path(0, -10).q(2, -15, 9, -15).c(20, -15, 20, 20, 0, 10);
    if (!p.compact) p.path(0, 2).q(8, 8, 10, 0).q(11, -9, 6, -7);
    return edge;
  },
  'Teardrops': p => {
    const edge = p.path(0, -10).q(15, -11, 9, 3).q(7, 9, 0, 10);
    p.path(5, 8).q(16, 21, 5, 22).q(-3, 21, 5, 8).close();
    return edge;
  },
  'Petals': p => {
    const edge = p.path(0, -10).c(9, -22, 18, -6, 10, -1)
      .c(23, 3, 10, 17, 0, 10);
    if (!p.compact) p.path(6, -5).q(0, -1, 6, 4);
    return edge;
  },
  'Dishes': p => {
    const edge = p.path(0, -10).c(19, -17, 22, 18, 0, 10);
    p.path(0, -10).q(-3, 1, 0, 10);
    if (!p.compact) p.path(5, -6).q(13, 0, 4, 5);
    return edge;
  },
  'Piercings': p => {
    const edge = p.path(0, -10).q(14, -16, 12, 2).q(10, 14, 0, 10);
    p.path(6, 7).q(9, 15, 14, 10);
    if (!p.compact) p.path(9, -1).q(15, 4, 17, -1);
    return edge;
  },
  'Fins': p => {
    const edge = p.path(0, -10).l(14, -16).l(12, -5).l(17, -2)
      .l(11, 5).l(11, 12).l(0, 10);
    if (!p.compact) p.path(2, 2).l(8, -5);
    return edge;
  },
  'Keys': p => {
    const edge = p.path(0, -10).l(11, -11).q(16, -3, 9, 2)
      .l(11, 12).l(0, 10);
    if (!p.compact) p.dot(6, -5, 2.3);
    return edge;
  },
  'Twists': p => {
    const edge = p.path(0, -10).c(11, -19, 25, 10, 0, 10);
    if (!p.compact) p.path(1, -1).c(2, -10, 14, 1, 6, 3);
    return edge;
  },
  'Flutter': p => {
    const edge = p.path(0, -10).q(4, -20, 15, -18)
      .q(21, -1, 10, 2).q(17, 14, 0, 10);
    if (!p.compact) {
      p.path(3, 1).l(10, -10);
      if (p.fine) p.path(4, 5).l(9, 6);
    }
    return edge;
  },
  'Shells': p => {
    const edge = p.path(0, -10).c(18, -19, 17, 16, 0, 10);
    if (!p.compact) p.path(2, -4).q(9, -7, 7, 1).q(6, 4, 3, 3);
    return edge;
  },
  'Loops': p => {
    const edge = p.path(0, -10).c(15, -15, 12, 4, 7, 7).q(5, 11, 0, 10);
    p.oval(6, 14, p.compact ? 7 : 5, 7);
    if (p.fine) p.path(2, -5).q(6, -6, 5, 0);
    return edge;
  },
  'Elf tips': p => {
    const edge = p.path(0, -10).l(16, -18).q(17, -9, 10, 0).q(8, 12, 0, 10);
    if (!p.compact) p.path(2, 3).q(1, -4, 8, -8);
    return edge;
  },
  'Squares': p => {
    const edge = p.path(0, -10).q(12, -12, 12, -7).l(12, 6).q(12, 12, 0, 10);
    if (!p.compact) p.path(6, -5).l(3, -5).l(3, 4).l(7, 4);
    return edge;
  },
  'Dumbo': p => {
    const edge = p.path(0, -10).c(7, -22, 22, -8, 15, 5).q(8, 18, 0, 10);
    if (!p.compact) p.path(2, -3).c(5, -11, 13, -4, 9, 2).q(6, 6, 4, 2);
    return edge;
  },
  'Tiny': p => p.path(0, -10).q(8, -9, 6, -2).q(11, 6, 0, 10),
  'Studs': p => {
    const edge = p.path(0, -10).q(14, -16, 11, -2).q(15, 13, 0, 10);
    p.dot(6, 5, 2.2);
    if (p.fine) p.path(2, -4).q(5, -8, 6, -4);
    return edge;
  },
  'Headphones': p => {
    const edge = p.path(0, -10).q(4, -21, 10, -12).q(20, 1, 10, 12).q(4, 19, 0, 10);
    p.path(0, -10).q(4, 0, 0, 10);
    if (!p.compact) p.path(8, -13).q(11, 0, 8, 13);
    return edge;
  },
};

export const chins: Outlines = {
  'Buckle': p => {
    const edge = p.path(-50, 0).q(-49, 16, -21, 16).l(-16, 22)
      .l(15, 23).l(21, 16).q(50, 14, 50, 0);
    p.path(-21, 16).l(-17, 4).l(17, 5).l(21, 16);
    if (!p.compact) {
      p.path(-6, 5).l(-8, 14);
      p.path(4, 12).l(6, 22);
    }
    return edge;
  },
  'Swoop': p => p.path(-50, 0).c(-54, 20, -22, 11, -5, 24)
    .q(11, 36, 21, 25).q(49, 18, 50, 0),
  'Scallops': p => {
    const edge = p.path(-50, 0).q(-57, 18, -36, 16).q(-35, 28, -19, 22)
      .q(-12, 37, 1, 26).q(13, 37, 22, 23).q(40, 30, 36, 15).q(58, 16, 50, 0);
    p.path(-50, 0).q(-28, 3, -24, 10).q(-2, 20, 20, 11).q(37, 1, 50, 0);
    if (p.fine) p.path(-19, 22).l(-18, 18);
    return edge;
  },
  'Imperial': p => {
    const edge = p.path(-50, 0).q(-51, 15, -15, 15).l(-18, 24)
      .l(-10, 21).l(-3, 35).l(3, 26).l(9, 30).l(15, 15).q(50, 15, 50, 0);
    p.path(-15, 15).l(-12, 4).l(14, 3).l(15, 15);
    if (!p.compact) {
      p.path(-5, 10).l(-3, 20);
      p.path(5, 9).l(5, 15);
    }
    return edge;
  },
  'Notch': p => p.path(-50, 0).q(-50, 15, -14, 16)
    .q(-6, 16, -5, 11).q(1, 2, 6, 13).q(8, 19, 21, 16)
    .q(50, 15, 50, 0),
  'Hammer': p => p.path(-50, 0).q(-50, 9, -34, 21).q(-35, 34, -24, 34)
    .l(26, 33).q(37, 33, 36, 19).q(49, 11, 50, 0),
  'Dimple': p => {
    const edge = p.path(-50, 0).c(-50, 31, 52, 36, 50, 0);
    p.path(-6, 6).q(-1, 11, 5, 6);
    return edge;
  },
  'Taper': p => p.path(-50, 0).c(-50, 13, -19, 6, -13, 23)
    .c(-7, 37, 10, 37, 15, 22).c(25, 7, 48, 13, 50, 0),
  'Brush': p => {
    const edge = p.path(-50, 0).l(-48, 13).l(-40, 11).l(-35, 22)
      .l(-31, 16).l(-24, 27).l(-19, 21).l(-9, 30).l(-4, 25)
      .l(5, 32).l(11, 23).l(21, 30).l(25, 20).l(34, 23).l(35, 15)
      .l(44, 17).l(45, 10).l(50, 9).l(50, 0);
    p.path(-50, 0).q(-1, 18, 50, 0);
    if (!p.compact) {
      p.path(-22, 13).l(-18, 17);
      p.path(0, 16).l(2, 21);
      p.path(28, 10).l(25, 14);
    }
    return edge;
  },
  'Soul patch': p => {
    const edge = p.path(-50, 0).q(-49, 22, -1, 23).q(49, 25, 50, 0);
    p.path(-11, 2).l(11, 1).l(0, 15).close();
    if (p.fine) p.path(0, 2).l(0, 9);
    return edge;
  },
  'Round': p => p.path(-50, 0).c(-50, 38, 49, 37, 50, 0),
  'Flat': p => p.path(-50, 0).q(-51, 13, -37, 13).q(9, 15, 42, 12).q(51, 11, 50, 0),
  'Pointed': p => p.path(-50, 0).c(-48, 15, -31, 9, -6, 29)
    .q(0, 35, 7, 29).c(27, 13, 48, 16, 50, 0),
  'Button': p => p.path(-50, 0).q(-51, 16, -11, 16)
    .c(-9, 31, 9, 29, 11, 16).q(52, 17, 50, 0),
  'Cleft': p => {
    const edge = p.path(-50, 0).q(-50, 17, -25, 15)
      .q(-21, 35, -1, 25).q(20, 34, 24, 15).q(50, 15, 50, 0);
    if (!p.compact) p.path(-1, 25).q(4, 22, 4, 19);
    return edge;
  },
  'Lantern': p => p.path(-50, 0).c(-50, 17, -35, 3, -34, 18)
    .q(-33, 27, -25, 28).q(0, 32, 23, 28).q(33, 27, 33, 18)
    .c(34, 5, 49, 17, 50, 0),
  'Wavy': p => p.path(-50, 0).c(-48, 29, -29, 9, -16, 18)
    .q(-2, 27, 12, 19).c(30, 9, 50, 32, 50, 0),
  'Double': p => {
    const edge = p.path(-50, 0).c(-50, 36, 50, 35, 50, 0);
    p.path(-20, 7).c(-17, 21, 16, 25, 24, 5);
    return edge;
  },
  'Stubble': p => {
    const edge = p.path(-50, 0).c(-49, 32, 48, 33, 50, 0);
    const count = p.compact ? 4 : 7;
    for (let i = -count; i <= count; i++) {
      const a = i * 1.18 / count, x = Math.sin(a), y = Math.cos(a);
      p.path(44*x, 19*y).l(47*x - (i % 2), 19*y + 4);
    }
    return edge;
  },
  'Goatee': p => {
    const edge = p.path(-50, 0).q(-50, 15, -20, 14).q(-18, 26, -9, 24)
      .q(-3, 37, 6, 27).q(18, 30, 21, 13).q(49, 14, 50, 0);
    p.path(-20, 14).q(-22, 0, -14, 2).q(-1, 5, 15, 1).q(23, 0, 21, 13);
    if (!p.compact) {
      p.path(-12, 9).l(-10, 18);
      p.path(-2, 12).l(0, 23);
      p.path(11, 9).l(9, 20);
    }
    return edge;
  },
};
