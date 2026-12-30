import { expect, it } from 'vitest';
import { createDefaultState, type PlotPath } from '@plotter/core';
import { mcpOutput } from '@plotter/geometry';
import { generateGCode } from '@plotter/gcode';
import { compose } from '../apps/server/src/mcpScene';

function fixture() {
  const state = createDefaultState('mcp', { preset: 'A4', orientation: 'portrait', widthMm: 210, heightMm: 297, marginMm: 10 });
  state.pens.forEach((pen, i) => {
    pen.widthMm = i ? 0.4 : 0.6;
    pen.color = i ? '#123456' : '#fedcba';
  });
  return state;
}

it('combines legacy parallel rows into one looping pen-down run without changing the source', () => {
  const state = fixture();
  state.geometry.paths = Array.from({ length: 10 }, (_, i) => ({
    layerId: 'layer-1', passId: state.passes[0]!.id, id: String(i), shapeId: String(i),
    points: (i % 2 ? [45, 15] : [15, 45]).map(x => ({ x, y: 20 + i * 0.51 })),
  }));
  state.passes[0]!.loopFill = true;
  const result = mcpOutput(state);
  expect(result.paths).toHaveLength(1);
  const points = result.paths[0]!.points;
  expect(points.length).toBeGreaterThan(1000);
  expect(points.every(p => p.x >= 15 && p.x <= 45 && p.y >= 20 && p.y <= 24.6)).toBe(true);
  expect(points.slice(1, 10).some((p, i) => p.x < points[i]!.x)).toBe(true);
  const doc = generateGCode('test', result, state.passes, state.pens, state.gcode, state.canvas)[0]!;
  expect(doc.content.match(/^G1 Z/gm)).toHaveLength(1);
  state.passes[0]!.loopFill = false;
  expect(mcpOutput(state).paths).toHaveLength(10);
});

it('keeps a scene cutout open and preserves authored linework', () => {
  const state = fixture();
  compose(state, { svg: '<svg viewBox="0 0 190 277"><path fill="#fedcba" d="M0 0H40V40H0Z M10 10H30V30H10Z"/><path fill="none" stroke="#fedcba" d="M60 0h20 M60 .51h20 M60 1.02h20"/></svg>', penWidthMm: 0.6 });
  state.passes.forEach(p => p.loopFill = true);
  const result = mcpOutput(state);
  expect(result.paths.filter(p => p.fillGroup === null)).toHaveLength(3);
  expect(result.paths.some(p => p.points.length > 100)).toBe(true);
  for (const path of result.paths) {
    expect(path.points.some(p => p.x > 20 && p.x < 40 && p.y > 20 && p.y < 40)).toBe(false);
  }
});

it('clips only earlier colours, using both widths, and respects visibility and position', () => {
  const state = fixture();
  const line = (i: number, coords: number[][]): PlotPath => ({
    layerId: 'layer-1', passId: state.passes[i]!.id, id: String(i),
    points: coords.map(([x,y]) => ({ x: x!, y: y! })),
  });
  const bottom = line(0, [[15,20],[25,20]]);
  const top = line(1, [[20,15],[20,25]]);
  state.geometry.paths = [bottom, top];
  state.avoidInkOverlap = true;
  const result = mcpOutput(state).paths;
  expect(result.map(p => p.points.map(q => q.x))).toEqual([[15,19.5],[20.5,25],[20,20]]);
  expect(result[0]!.preserveGaps).toBe(true);
  state.passes.reverse();
  expect(mcpOutput(state).paths[0]!.points[1]!.y).toBe(19.5);
  state.passes[1]!.enabled = false;
  expect(mcpOutput(state).paths[0]).toEqual(top);
  state.passes[1]!.enabled = true;
  state.pens[1]!.color = state.pens[0]!.color;
  expect(mcpOutput(state).paths).toEqual([top, bottom]);
});

it('cuts at round caps and includes the closing edge of the upper path', () => {
  const state = fixture();
  state.avoidInkOverlap = true;
  state.geometry.paths = [
    { id: 'a', passId: state.passes[0]!.id, layerId: 'layer-1', points: [{x:15,y:20},{x:35,y:20}] },
    { id: 'b', passId: state.passes[1]!.id, layerId: 'layer-1', closed: true, points: [{x:20,y:15},{x:30,y:20.3},{x:20,y:25}] },
  ];
  const result = mcpOutput(state).paths;
  expect(result[0]!.points[1]!.x).toBeCloseTo(19.5);
  expect(result.at(-2)!.points[0]!.x).toBeCloseTo(30.4);
});
