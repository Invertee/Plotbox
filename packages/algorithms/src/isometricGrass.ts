import type { Point } from '@plotter/core';
import { detailHash, type Project } from './isometricStreet';

// Spread the clumps irregularly while keeping them stable as coverage
// changes. Density is independent of the shape of each blade.
export function grassSprigs(project: Project, u: number, v: number, unit: number, coverage: number, seed: number) {
  const marks: Point[][] = [];
  const rows = Math.max(2, Math.min(7, Math.round(unit / 3.7)));
  const blade = Math.min(1.65, (unit / rows) * 0.38);
  const patch = detailHash(u, v, seed);
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < rows; j++) {
      const variant = detailHash(patch, i, j);
      const field = detailHash(Math.floor((u + i / rows) * 2), Math.floor((v + j / rows) * 2), seed);
      if ((variant % 100) * 0.67 + (field % 100) * 0.33 >= coverage) continue;
      const x = u - 0.5 + (i + 0.5 + (((variant >>> 8) % 7) - 3) * 0.095) / rows;
      const y = v - 0.5 + (j + 0.5 + (((variant >>> 12) % 7) - 3) * 0.095) / rows;
      const base = project(x, y);
      const size = blade * (0.62 + ((variant >>> 16) % 10) * 0.058);
      const lean = (((variant >>> 21) % 9) - 4) * 0.08;
      const p = (a: number, b: number) => ({ x: base.x + (a + b * lean) * size, y: base.y - b * size });
      marks.push([p(-0.66, 0.56), p(-0.26, 0.34), p(0, 0), p(0.28, 0.65), p(0.54, 0.91)]);
      if (variant % 3) marks.push([p(-0.05, 0.12), p(-0.12, 0.72), p(-0.25, 1.13)]);
      if (variant % 5 === 0) marks.push([p(0.24, 0.02), p(0.55, 0.25), p(0.92, 0.27)]);
    }
  return marks;
}
