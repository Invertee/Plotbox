import type { PlotPath, Point } from '@plotter/core';

// Join only coincident endpoints within one drawing channel. Never bridge
// the clipped gap at a crossing or behind a foreground object.
export function stitchPaths(sections: PlotPath[], prefix: string): PlotPath[] {
  const endpoints = new Map<string, number[]>();
  const key = (p: Point, pass: string) => pass + ':' + p.x.toFixed(6) + ':' + p.y.toFixed(6);
  const end = (i: number) => {
    const s = sections[i >> 1]!;
    return key(i % 2 ? s.points.at(-1)! : s.points[0]!, s.passId + ':' + (s.channel ?? ''));
  };
  for (let i = 0; i < sections.length * 2; i++) {
    const k = end(i);
    const list = endpoints.get(k);
    if (list) list.push(i);
    else endpoints.set(k, [i]);
  }
  const used = new Uint8Array(sections.length);
  const result: PlotPath[] = [];
  // Start with open ends so a line is drawn in a single trip. Then close loops.
  for (const open of [true, false])
    for (let start = 0; start < 2 * sections.length; start++) {
      if (used[start >> 1] || (open && endpoints.get(end(start))!.length !== 1)) continue;
      const points: Point[] = [];
      let edge: number | undefined = start;
      while (edge !== undefined && !used[edge >> 1]) {
        const piece = sections[edge >> 1]!;
        used[edge >> 1] = 1;
        const forward = !(edge % 2);
        for (let j = points.length ? 1 : 0; j < piece.points.length; j++)
          points.push(piece.points[forward ? j : piece.points.length - 1 - j]!);
        const neighbours: number[] = endpoints.get(end(edge ^ 1))!;
        edge = neighbours.find((i) => !used[i >> 1]);
      }
      const first = points[0]!,
        last = points.at(-1)!;
      const closed = Math.hypot(first.x - last.x, first.y - last.y) < 1e-6;
      if (closed) points.pop();
      result.push({ ...sections[start >> 1]!, id: prefix + result.length, points, closed });
    }
  return result;
}
