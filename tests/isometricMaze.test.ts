import { describe, expect, it } from 'vitest';
import { ALGORITHMS, COURTYARD_CITY, algorithmDefaults, buildIsometricMaze, generateAlgorithm, generateIsometricMaze } from '@plotter/algorithms';
import { visibleMazeStrokes } from '../packages/algorithms/src/mazeProjection';
import { createDefaultState } from '@plotter/core';
import { generateGCode, joinContinuousPaths } from '@plotter/gcode';

const canvas = { preset: 'A4' as const, orientation: 'portrait' as const, widthMm: 210, heightMm: 297, marginMm: 10 };

describe('isometric maze maps', () => {
  it('registers a worker generator with persisted defaults', () => {
    expect(ALGORITHMS.find(a => a.id === 'generative.isometric-maze')).toMatchObject({ group: 'generative', worker: true });
    expect(algorithmDefaults('generative.isometric-maze')).toMatchObject({ columns: 10, rows: 10, towers: true, monuments: true, showSolution: false });
    expect(generateAlgorithm('generative.isometric-maze', canvas, { columns: 4, rows: 4 }, ['ink']).paths.length).toBeGreaterThan(100);
  });

  it.each([1, 42, 41872, 999999])('makes a connected, reciprocal spanning tree for seed %s', seed => {
    const map = buildIsometricMaze({ seed, columns: 12, rows: 9, loops: 0 });
    const seen = new Set([map.start]), queue = [map.start];
    for (let i = 0; i < queue.length; i++) {
      const cell = map.cells[queue[i]!]!;
      for (const next of cell.neighbours) {
        const neighbour = map.cells[next]!;
        expect(neighbour.neighbours).toContain(cell.id);
        expect(Math.abs(cell.column - neighbour.column) + Math.abs(cell.row - neighbour.row)).toBe(1);
        if (!seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    expect(seen.size).toBe(map.cells.length);
    expect(map.cells.reduce((n, c) => n + c.neighbours.length, 0) / 2).toBe(map.cells.length - 1);
    expect(map.solution[0]).toBe(map.start);
    expect(map.solution.at(-1)).toBe(map.exit);
    expect(new Set(map.solution).size).toBe(map.solution.length);
    for (let i = 1; i < map.solution.length; i++) expect(map.cells[map.solution[i - 1]!]!.neighbours).toContain(map.solution[i]);
  });

  it('adds alternate routes while preserving the existing maze', () => {
    const tree = buildIsometricMaze({ loops: 0 }), loops = buildIsometricMaze({ loops: 40 });
    for (const cell of tree.cells) for (const n of cell.neighbours) expect(loops.cells[cell.id]!.neighbours).toContain(n);
    expect(loops.cells.reduce((n, c) => n + c.neighbours.length, 0)).toBeGreaterThan(tree.cells.length * 2);
  });

  it('puts monuments only at non-terminal dead ends and permits independent feature toggles', () => {
    const map = buildIsometricMaze({ monumentDensity: 100, towerDensity: 30 });
    expect(map.cells.some(c => c.tower)).toBe(true);
    expect(map.cells.some(c => c.monument)).toBe(true);
    for (const cell of map.cells.filter(c => c.monument)) {
      expect(cell.neighbours).toHaveLength(1);
      expect([map.start, map.exit]).not.toContain(cell.id);
    }
    const plain = buildIsometricMaze({ towers: false, monuments: false, levels: 0 });
    expect(plain.cells.every(c => c.level === 0 && !c.tower && !c.monument)).toBe(true);
    expect(plain.cells.map(c => c.neighbours)).toEqual(map.cells.map(c => c.neighbours));
  });

  it('keeps topology and landmarks unchanged when the camera or display settings change', () => {
    expect(buildIsometricMaze({ rotation: 210, elevation: 90, showSolution: true, shading: true })).toEqual(buildIsometricMaze());
    expect(buildIsometricMaze({ seed: 123 })).not.toEqual(buildIsometricMaze({ seed: 124 }));
  });

  it.each([[45, 35], [0, 90], [90, 15], [180, 60], [270, 35], [360, 75]])('fits finite, repeatable paths within margins at rotation %s / elevation %s', (rotation, elevation) => {
    const settings = { columns: 5, rows: 4, rotation, elevation, showSolution: true, towerDensity: 30, monumentDensity: 100 };
    const a = generateIsometricMaze(canvas, settings, ['ink', 'gold', 'route']);
    const b = generateIsometricMaze(canvas, settings, ['ink', 'gold', 'route']);
    expect(a.paths).toEqual(b.paths);
    expect(a.paths.length).toBeGreaterThan(50);
    expect(new Set(a.paths.map(p => p.id)).size).toBe(a.paths.length);
    for (const path of a.paths) {
      expect(path.preserveGaps).toBe(true);
      expect(['ink', 'gold', 'route']).toContain(path.passId);
      for (const p of path.points) {
        expect(p.x).toBeGreaterThanOrEqual(10); expect(p.x).toBeLessThanOrEqual(200);
        expect(p.y).toBeGreaterThanOrEqual(10); expect(p.y).toBeLessThanOrEqual(287);
      }
    }
  });

  it('assigns landmarks and optional solution to separate pens, with a one-pen fallback', () => {
    const settings = { columns: 5, rows: 5, elevation: 90, monumentDensity: 100, showSolution: true };
    const paths = generateIsometricMaze(canvas, settings, ['ink', 'gold', 'red']).paths;
    for (const channel of ['monuments', 'endpoints', 'solution']) expect(paths.some(p => p.channel === channel)).toBe(true);
    expect(paths.filter(p => p.channel === 'solution').every(p => p.passId === 'red')).toBe(true);
    expect(paths.filter(p => p.channel === 'monuments').every(p => p.passId === 'gold')).toBe(true);
    const plain = generateIsometricMaze(canvas, { ...settings, showSolution: false, showEndpoints: false, monuments: false }, ['ink']);
    expect(plain.paths.every(p => !['solution', 'endpoints', 'monuments'].includes(p.channel!))).toBe(true);
    expect(generateIsometricMaze(canvas, settings, ['ink']).paths.every(p => p.passId === 'ink')).toBe(true);
  });

  it('bounds malformed settings and handles a paper with no drawable area', () => {
    const map = buildIsometricMaze({ columns: Infinity, rows: -100, levels: NaN, seed: NaN });
    expect(map.columns).toBe(10); expect(map.rows).toBe(4);
    expect(map.cells.every(c => Number.isFinite(c.level))).toBe(true);
    expect(generateIsometricMaze({ ...canvas, marginMm: 200 }, { columns: 4, rows: 4 }).paths).toEqual([]);
  });

  it('renders the largest supported city with tall towers and hatching', () => {
    const result = generateIsometricMaze(canvas, { columns: 24, rows: 24, levels: 8, towerDensity: 30, towerHeight: 6, heightScale: 2, shading: true, showSolution: true }, ['ink']);
    expect(result.paths.length).toBeGreaterThan(1000);
    expect(result.paths.length).toBeLessThan(100000);
    expect(result.paths.every(p => p.points.every(v => Number.isFinite(v.x) && Number.isFinite(v.y)))).toBe(true);
  });

  it('exports plotted paths without bridging hidden lines or dashed route gaps', () => {
    const state = createDefaultState('generative', canvas);
    const geometry = generateIsometricMaze(canvas, { columns: 4, rows: 4, showSolution: true }, state.passes.map(p => p.id));
    expect(joinContinuousPaths(geometry.paths, 10)).toHaveLength(geometry.paths.length);
    const documents = generateGCode('Maze', geometry, state.passes, state.pens, state.gcode, canvas.heightMm, true);
    expect(documents.length).toBeGreaterThan(0);
    expect(documents.every(d => d.content.includes('G21') && d.content.endsWith('M2\n') && !/NaN|Infinity/.test(d.content))).toBe(true);
  });
});

describe('modular maze pieces', () => {
  it('keeps classic drawings and the seeded solution independent of block choice', () => {
    const settings = { rows: 5, columns: 6, seed: 481, showSolution: true };
    const original = generateIsometricMaze(canvas, settings);
    expect(generateIsometricMaze(canvas, { ...settings, blockStyle: 'classic' }).paths).toEqual(original.paths);
    const layout = buildIsometricMaze(settings);
    const counts = new Set([original.paths.length]);
    for (const blockStyle of ['arcade', 'citadel', 'slabs']) {
      const scene = { ...settings, blockStyle, blockWidth: 80 };
      expect(buildIsometricMaze(scene)).toEqual(layout);
      const { paths } = generateIsometricMaze(canvas, scene, ['ink', 'gold', 'route']);
      expect(paths.some(p => p.channel === 'solution' && p.passId === 'route')).toBe(true);
      expect(paths.some(p => p.channel === 'detail' && p.points.length > 2)).toBe(true);
      expect(paths.every(p => p.points.length >= 2 && p.preserveGaps)).toBe(true);
      expect(generateIsometricMaze(canvas, scene, ['ink', 'gold', 'route']).paths).toEqual(paths);
      counts.add(paths.length);
    }
    expect(counts.size).toBe(4);
  });

  it.each([[4, 4, 60], [11, 8, 35], [6, 13, 50]])('carves a connected %s × %s maze around a %s%% courtyard', (columns, rows, courtyard) => {
    const map = buildIsometricMaze({ columns, rows, courtyard, loops: 0 });
    const w = Math.round(columns * courtyard / 100), h = Math.round(rows * courtyard / 100);
    const x = Math.floor((columns - w) / 2), y = Math.floor((rows - h) / 2);
    expect(map.cells).toHaveLength(columns * rows - w * h);
    const seen = new Set([map.start]);
    for (const id of seen) {
      const cell = map.cells[id]!;
      expect(cell.column < x || cell.column >= x + w || cell.row < y || cell.row >= y + h).toBe(true);
      for (const next of cell.neighbours) {
        const to = map.cells[next]!;
        expect(Math.abs(to.column - cell.column) + Math.abs(to.row - cell.row)).toBe(1);
        seen.add(next);
      }
    }
    expect(seen.size).toBe(map.cells.length);
    expect(map.cells[map.start]).toMatchObject({ column: 0, row: rows - 1 });
    expect(map.cells[map.exit]).toMatchObject({ column: columns - 1, row: 0 });
    expect(map.solution.slice(1).every((id, i) => map.cells[map.solution[i]!]!.neighbours.includes(id))).toBe(true);
  });

  it('plots the city preset with bell towers, shaded galleries and connected outlines', () => {
    const map = buildIsometricMaze(COURTYARD_CITY);
    expect(map.cells.some(c => c.monument === 'belfry')).toBe(true);
    const { paths } = generateIsometricMaze(canvas, COURTYARD_CITY, ['ink', 'gold']);
    expect(paths.some(p => p.channel === 'monuments' && p.passId === 'gold')).toBe(true);
    expect(paths.some(p => p.channel === 'shading')).toBe(true);
    expect(paths.some(p => p.closed && p.points.length >= 8)).toBe(true);
    expect(new Set(paths.map(p => p.id)).size).toBe(paths.length);
    expect(paths.every(p => p.points.every(v => v.x >= 10 && v.x <= 200 && v.y >= 10 && v.y <= 287))).toBe(true);
  });

  it.each(['arcade', 'citadel', 'slabs', 'mixed'])('fits the %s pieces at narrow, wide and plan angles', blockStyle => {
    for (const [blockWidth, elevation, rotation] of [[75, 15, 175], [125, 50, 313], [100, 90, 0]] as const) {
      const settings = { columns: 5, rows: 4, blockStyle, blockWidth, elevation, rotation, courtyard: 40, shading: true,
        towerDensity: 30, towerHeight: 6, levels: 8, heightScale: 2, showSolution: true };
      const { paths } = generateIsometricMaze(canvas, settings);
      expect(paths.length).toBeGreaterThan(50);
      expect(paths.every(p => p.points.every(v => v.x >= 10 && v.x <= 200 && v.y >= 10 && v.y <= 287))).toBe(true);
    }
  });
});

describe('full-page maze framing', () => {
  it('keeps existing projects in fit mode and leaves the seeded maze unchanged', () => {
    const settings = { seed: 582, columns: 5, rows: 6, courtyard: 20 };
    expect(algorithmDefaults('generative.isometric-maze')).toMatchObject({ fillPage: false, fillZoom: 100 });
    expect(generateIsometricMaze(canvas, { ...settings, fillPage: false, fillZoom: 160 }).paths)
      .toEqual(generateIsometricMaze(canvas, settings).paths);
    expect(buildIsometricMaze({ ...settings, fillPage: true })).toEqual(buildIsometricMaze(settings));
    expect(generateIsometricMaze({ ...canvas, marginMm: 105 }, { fillPage: true }).paths).toEqual([]);
  });

  it.each([
    { blockStyle: 'classic', rotation: 45, elevation: 35, landscape: false },
    { blockStyle: 'arcade', rotation: 45, elevation: 30, landscape: true },
    { blockStyle: 'citadel', rotation: 118, elevation: 15, landscape: false },
    { blockStyle: 'slabs', rotation: 0, elevation: 90, landscape: true },
    { blockStyle: 'mixed', rotation: 291, elevation: 50, landscape: true },
  ])('extends $blockStyle to all four margins at $rotation° without drawing a frame', ({ landscape, ...view }) => {
    const paper = { ...canvas, ...(landscape ? { orientation: 'landscape' as const, widthMm: 297, heightMm: 210 } : {}), marginMm: 12.5 };
    const settings = { ...view, fillPage: true, rows: 8, columns: 9, shading: true, courtyard: 25, showSolution: true };
    const { paths } = generateIsometricMaze(paper, settings, ['ink', 'gold', 'route']);
    const left = paper.marginMm, right = paper.widthMm - left, top = left, bottom = paper.heightMm - top;
    const points = paths.flatMap(p => p.points);
    expect(points.every(p => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom)).toBe(true);
    for (const x of [left, right]) for (const y of [top, bottom]) {
      expect(points.some(p => Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 60)).toBe(true);
      expect(points.some(p => Math.abs(p.x - x) < 60 && Math.abs(p.y - y) < 1e-6)).toBe(true);
    }
    expect(paths.every(p => p.preserveGaps && p.points.length >= 2)).toBe(true);
    expect(paths.some(p => p.channel === 'solution' && p.passId === 'route')).toBe(true);
    expect(paths.every(path => path.points.every((a, i, vertices) => {
      const b = vertices[i + 1] ?? (path.closed ? vertices[0] : undefined);
      return !b || !((a.x === b.x && (a.x === left || a.x === right)) ||
        (a.y === b.y && (a.y === top || a.y === bottom)));
    }))).toBe(true);
  });

  it('zooms a stable scene and emits cropped G-code within the drawable rectangle', () => {
    const settings = { fillPage: true, columns: 5, rows: 5, blockStyle: 'arcade', showSolution: true, fillZoom: 125 };
    const state = createDefaultState('generative', canvas);
    const ids = state.passes.map(p => p.id);
    const plot = generateIsometricMaze(canvas, settings, ids);
    expect(generateIsometricMaze(canvas, settings, ids).paths).toEqual(plot.paths);
    expect(generateIsometricMaze(canvas, { ...settings, fillZoom: 80 }, ids).paths.length).toBeGreaterThan(plot.paths.length);
    const [file] = generateGCode('Crop', plot, state.passes, state.pens, state.gcode, canvas);
    const moves = [...file!.content.matchAll(/^G1 X([\d.-]+) Y([\d.-]+)/gm)];
    expect(moves.length).toBeGreaterThan(100);
    expect(moves.every(([, x, y]) => Number(x) >= 10 && Number(x) <= 200 && Number(y) >= 10 && Number(y) <= 287)).toBe(true);
  });
});

describe('maze hidden-line removal', () => {
  const face = [{ x: 0, y: 0, z: 2 }, { x: 2, y: 0, z: 2 }, { x: 2, y: 2, z: 2 }, { x: 0, y: 2, z: 2 }];
  const stroke = (z: number) => ({ a: { x: -1, y: 1, z }, b: { x: 3, y: 1, z }, channel: 'architecture' });
  it('splits a background stroke exactly at the foreground silhouette', () => {
    const result = visibleMazeStrokes([face], [stroke(1)]);
    expect(result).toHaveLength(2);
    expect(result[0]!.b.x).toBeCloseTo(0, 5); expect(result[1]!.a.x).toBeCloseTo(2, 5);
    expect(visibleMazeStrokes([[...face].reverse()], [stroke(1)])).toEqual(result);
  });
  it('retains foreground and coplanar strokes, including surface detail', () => {
    expect(visibleMazeStrokes([face], [stroke(2), stroke(3)])).toEqual([stroke(2), stroke(3)]);
  });
  it('clips where a sloping line crosses a face depth plane', () => {
    const result = visibleMazeStrokes([face], [{ a: { x: 0.5, y: 1, z: 1 }, b: { x: 1.5, y: 1, z: 3 }, channel: 'solution' }]);
    expect(result).toHaveLength(1); expect(result[0]!.a.x).toBeCloseTo(1, 5);
  });
});
