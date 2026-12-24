import type { Point, PassTransform } from '@plotter/core';
import type { Bounds } from './index';

// Coordinates are in paper mm, so positive angles turn clockwise in the preview.
// Translate last to keep offsets independent of the pass angle and scale.
export function passTransform(cx: number, cy: number, transform: Partial<PassTransform>) {
  const angle = Number.isFinite(transform.rotationDegrees) ? (transform.rotationDegrees! * Math.PI) / 180 : 0;
  const scale = Math.max(0.01, (transform.scalePercent ?? 100) / 100);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  return (x: number, y: number) => ({
    x: cx + (x * cos - y * sin) * scale + (transform.offsetXmm ?? 0),
    y: cy + (x * sin + y * cos) * scale + (transform.offsetYmm ?? 0),
  });
}

export function clipLine(start: Point, end: Point, bounds: Bounds): [Point, Point] | undefined {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const p = [-dx, dx, -dy, dy];
  const q = [start.x - bounds.minX, bounds.maxX - start.x, start.y - bounds.minY, bounds.maxY - start.y];
  let from = 0;
  let to = 1;
  for (let index = 0; index < 4; index += 1) {
    const direction = p[index]!;
    const distance = q[index]!;
    if (direction === 0 && distance < 0) return undefined;
    if (direction === 0) continue;
    const ratio = distance / direction;
    if (direction < 0) from = Math.max(from, ratio);
    else to = Math.min(to, ratio);
    if (from > to) return undefined;
  }
  return [
    { x: start.x + from * dx, y: start.y + from * dy },
    { x: start.x + to * dx, y: start.y + to * dy },
  ];
}
