import type { Point } from '@plotter/core';

// Replace the positive part of the threshold field with distance inside
// the ink (in mm). Interpolate the zero crossing before propagating it,
// so even an antialiased edge between pixels contributes to the inset.
export function insideDistance(field: Float32Array, stride: number, dx: number, dy: number) {
  const diagonal = Math.hypot(dx, dy);
  const cost = (i: number, j: number, dist: number) =>
    field[j]! > 0 ? Infinity : (dist * field[i]!) / (field[i]! - field[j]!);
  for (let i = stride; i < field.length - stride; i++) {
    if (field[i]! <= 0) continue;
    const x = Math.min(cost(i, i - 1, dx), cost(i, i + 1, dx));
    const y = Math.min(cost(i, i - stride, dy), cost(i, i + stride, dy));
    // Distance to the line through the two axis intercepts.
    field[i] = Number.isFinite(x + y) ? (x * y) / Math.hypot(x, y) : Math.min(x, y);
  }
  for (let i = 0; i < field.length; i++) if (field[i]! <= 0) field[i] = 0;
  for (const sign of [1, -1]) {
    const v = stride * sign;
    for (let i = sign > 0 ? stride : field.length - stride - 1; i >= stride && i < field.length - stride; i += sign) {
      if (!field[i]) continue;
      field[i] = Math.min(
        field[i]!,
        field[i - sign]! + dx,
        field[i - v]! + dy,
        field[i - v - 1]! + diagonal,
        field[i - v + 1]! + diagonal
      );
    }
  }
}

// Marching squares. Each loop has at least one horizontal grid crossing.
// Bucket just those crossings by depth so filling wide black regions does
// not rescan the whole page for every turn of the pen.
export function inkContours(
  field: Float32Array,
  stride: number,
  first: number,
  step: number,
  emit: (ring: Point[], level: number) => void
) {
  const levels: number[][] = [];
  let count = 0;
  for (let i = stride; i < field.length - stride; i++) {
    const a = field[i]!,
      b = field[i + 1]!;
    if (a >= b || b < first) continue;
    const start = a < first ? 0 : Math.floor((a - first) / step) + 1;
    for (let k = start; k === 0 ? b >= first : b >= first + k * step; k++) {
      if (++count > 2000000) throw new Error('Too many ink contours. Increase the pen width or reduce the image scale.');
      (levels[k] ??= []).push(i);
    }
  }
  const visited = new Uint32Array(field.length);
  const across = [-stride, 1, stride, -1];
  for (let k = 0; k < levels.length; k++) {
    const cut = k === 0 ? first : first + k * step;
    for (const start of levels[k] ?? []) {
      if (visited[start] === k + 1) continue;
      let i = start,
        side = 0;
      const ring: Point[] = [];
      do {
        const a = field[i]!,
          b = field[i + 1]!,
          c = field[i + stride + 1]!,
          d = field[i + stride]!;
        const top = a >= cut,
          right = b >= cut,
          bottom = c >= cut,
          left = d >= cut;
        const x = i % stride,
          y = Math.floor(i / stride);
        if (side === 0 || side === 2) {
          const upper = side === 0;
          visited[upper ? i : i + stride] = k + 1;
          ring.push({ x: x + (upper ? (cut - a) / (b - a) : (cut - d) / (c - d)), y: y + Number(!upper) });
        } else {
          const east = side === 1;
          ring.push({ x: x + Number(east), y: y + (east ? (cut - b) / (c - b) : (cut - a) / (d - a)) });
        }
        let exit: number;
        if (top === bottom && right === left) {
          // In a saddle cell, join the pair on the same side of the
          // interpolated saddle. Keep the decision independent of entry.
          const main = (a - cut) * (c - cut) > (b - cut) * (d - cut);
          exit = side ^ (main ? 1 : 3);
        } else if (side !== 0 && top !== right) exit = 0;
        else if (side !== 1 && right !== bottom) exit = 1;
        else if (side !== 2 && left !== bottom) exit = 2;
        else exit = 3;
        i += across[exit]!;
        side = exit ^ 2;
        if (ring.length > 2000000) throw new Error('Ink contour too long. Increase the minimum ink area.');
      } while (i !== start || side !== 0);
      emit(ring, k);
    }
  }
}
