import { describe, expect, it } from 'vitest';
import { ALGORITHMS, FACE_GENERATOR, FACE_PIECES, algorithmDefaults, faceEdits, faceLayout, facePiecePreview, faceTiles, generateAlgorithm, generateFaces } from '@plotter/algorithms';
import { createDefaultState, type CanvasSettings } from '@plotter/core';
import { generateGCode, joinContinuousPaths } from '@plotter/gcode';
import { geometryPenKey } from '../apps/web/src/renderKeys';
import { facePens } from '../apps/web/src/components/facePens';

const canvas: CanvasSettings = { preset: 'A4', orientation: 'portrait', widthMm: 210, heightMm: 297, marginMm: 10 };
const landscape: CanvasSettings = { ...canvas, orientation: 'landscape', widthMm: 297, heightMm: 210 };
const grid = { seed: 1234, columns: 3, rows: 2, autoRows: false };
const ink = ['pen', 'blue'];

describe('Face generator', () => {
  it('puts colour below unchanged outlines and exports the black pen last', () => {
    const state = createDefaultState('generative', landscape);
    const parts = { ...grid, hatChance: 100, glassesChance: 100, cheekChance: 100 };
    const settings = { ...parts, colourHats: true, colourEyes: true, colourAccessories: true };
    const tools = facePens(state, settings);
    const ids = tools.passes.map(p => p.id);
    const geometry = generateFaces(landscape, settings, ids);
    const black = generateFaces(landscape, parts, ['face-outline']).paths;
    expect(geometry.paths.slice(-black.length)).toEqual(black);
    expect(geometry.paths.slice(0, -black.length).every(p => p.passId !== 'face-outline' && p.preserveGaps)).toBe(true);
    expect(new Set(geometry.paths.map(p => p.id)).size).toBe(geometry.paths.length);
    const docs = generateGCode('Faces', geometry, tools.passes, tools.pens, state.gcode, landscape, true);
    expect(docs.map(doc => doc.passId)).toEqual(['face-red', 'face-blue', 'face-yellow', 'face-outline']);
    expect(facePens(tools, {})).toEqual({ passes: state.passes, pens: state.pens });
    for (const [key, pattern] of [['colourEyes', /-eye-/], ['colourAccessories', /-frame-|-accessory-/], ['colourHats', /-hat-/]] as const) {
      const fills = generateFaces(landscape, { ...parts, [key]: true }, ids).paths.filter(p => p.passId !== 'face-outline');
      expect(fills.length).toBeGreaterThan(0);
      expect(fills.every(p => pattern.test(p.id))).toBe(true);
    }
  });
  it('registers a seeded generative algorithm with automatic tiling and a single pen by default', () => {
    expect(ALGORITHMS.find(a => a.id === 'generative.face-generator')).toMatchObject({
      name: 'Face generator', group: 'generative', worker: true,
    });
    const settings = algorithmDefaults(FACE_GENERATOR.id);
    expect(settings).toMatchObject({ columns: 7, autoRows: true, colourMode: 'single', mouth: 'mix' });
    const output = generateAlgorithm(FACE_GENERATOR.id, canvas, settings, ink);
    expect(output.generator).toBe(FACE_GENERATOR.id);
    expect(new Set(output.paths.map(p => p.channel)).size).toBe(49);
    expect(output.paths.every(p => p.layerId === 'layer-1' && p.passId === 'pen')).toBe(true);
    expect(faceLayout(landscape, settings).rows).toBeLessThan(7);
  });

  it('draws every selectable piece as finite vector strokes and mixes every style before repeating', () => {
    for (const { key, options } of FACE_PIECES) {
      const styles = options.slice(1).map(option => option.value);
      const tiles = faceTiles(canvas, {
        columns: 6, rows: Math.ceil(styles.length / 6), hatChance: key === 'hair' ? 0 : 100, glassesChance: 100, cheekChance: 100,
      });
      const names = tiles.slice(0, styles.length).map(tile => tile.pieces[key]);
      expect(new Set(names)).toEqual(new Set(styles));
      for (const name of styles) {
        const paths = facePiecePreview(key, name);
        expect(paths.length).toBeGreaterThan(0);
        expect(paths.every(path => path.points.length >= (path.closed ? 3 : 2)
          && path.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)))).toBe(true);
      }
    }
  });

  it('reproduces the page and can lock features independently', () => {
    const paths = generateFaces(canvas, grid, ink).paths;
    expect(generateFaces(canvas, JSON.parse(JSON.stringify(grid)), ink).paths).toEqual(paths);
    expect(generateFaces(canvas, { ...grid, seed: 444 }, ink).paths).not.toEqual(paths);
    const fixed = faceTiles(canvas, { ...grid, nose: 'Acorn', hat: 'Rocket', hatChance: 100, glassesChance: 0 });
    expect(fixed.every(tile => tile.pieces.nose === 'Acorn' && tile.pieces.hat === 'Rocket'
      && tile.pieces.hair === 'none' && tile.pieces.glasses === 'none')).toBe(true);
    expect(fixed.map(tile => tile.pieces.mouth)).toEqual(faceTiles(canvas, grid).map(tile => tile.pieces.mouth));
  });

  it('varies heights without changing head width and aligns the ends of adjacent columns', () => {
    const settings = { columns: 10, rows: 4, heightVariation: 100 };
    const tiles = faceTiles(landscape, settings);
    expect(tiles).toHaveLength(40);
    expect(new Set(tiles.map(t => t.width)).size).toBe(1);
    expect(new Set(tiles.map(t => t.height)).size).toBeGreaterThan(30);
    expect(new Set(faceTiles(landscape, { ...settings, heightVariation: 0 }).map(t => t.height)).size).toBe(1);
    const end = tiles.at(-1)!;
    for (const t of tiles.filter(t => t.row === 3)) expect(t.top + t.height).toBeCloseTo(end.top + end.height);
    expect(new Set(faceTiles(landscape, { ...settings, rows: 1 }).map(t => t.height)).size).toBe(10);
  });

  it.each([0.2, 0.3, 0.5])('keeps complete faces inside separate tiles and safe margins for a %s mm pen', penWidthMm => {
    for (const hatChance of [0, 100]) {
      const settings = { seed: 991, columns: 11, rows: 10, heightVariation: 100, exaggeration: 100, hatChance, cheekChance: 100, glassesChance: 50, spacing: 0, penWidthMm };
      const tiles = faceTiles(canvas, settings);
      const { paths } = generateFaces(canvas, settings, []);
      const boxes = new Map(tiles.map(t => [t.id, t]));
      expect(new Set(paths.map(p => p.id)).size).toBe(paths.length);
      expect(paths.every(p => {
        const t = boxes.get(p.channel!)!;
        return p.passId === 'pass-1' && p.points.length >= 2 && p.preserveGaps && p.points.every(({ x, y }) =>
          x >= canvas.marginMm && x <= canvas.widthMm - canvas.marginMm && Math.abs(x - t.centre) <= 0.69 * t.width
          && y >= t.top - 1e-7 && y <= t.top + t.height + 1e-7);
      })).toBe(true);
      expect(paths.filter(path => path.closed && path.id === path.channel + '-0')).toHaveLength(tiles.length);
      for (const tile of tiles) {
        const next = boxes.get(`face-${tile.column}-${tile.row + 1}`);
        expect(tile.top).toBeGreaterThanOrEqual(canvas.marginMm);
        expect(tile.top + tile.height).toBeLessThanOrEqual(next ? next.top - penWidthMm : canvas.heightMm - canvas.marginMm);
      }
    }
  });

  it('respects single-face changes without moving or rerolling any neighbouring paths', () => {
    const options = { ...grid, hatChance: 100, cheekChance: 100, colourMode: 'random' };
    const before = generateFaces(canvas, options, ink).paths;
    const settings = { ...options, faceEdits: JSON.stringify({ 'face-1-0': { seed: 829, hair: 'Ribbon', eyes: 'Giddy', cheeks: 'none' } }) };
    const after = generateFaces(canvas, settings, ink).paths;
    expect(faceTiles(canvas, settings)[1]!.pieces).toMatchObject({ eyes: 'Giddy', hair: 'Ribbon', hat: 'none', cheeks: 'none' });
    expect(after.filter(p => p.channel !== 'face-1-0')).toEqual(before.filter(p => p.channel !== 'face-1-0'));
    expect(after.filter(p => p.channel === 'face-1-0')).not.toEqual(before.filter(p => p.channel === 'face-1-0'));
    expect(faceEdits({ faceEdits: '{' })).toEqual({});
    expect(faceEdits({ faceEdits: '{"face-0-1":{"eyes":"constructor","seed":-4},"nonsense":{"hair":"Ribbon"}}' })).toEqual({});
  });

  it('reduces detail for wider pens, refreshes the worker and assigns all strokes of a face to one pass', () => {
    const settings = { ...grid, columns: 10, rows: 9, colourMode: 'faces', hair: 'Close crop', hatChance: 0 };
    const thin = generateFaces(canvas, settings, ink, undefined, [0.2, 0.2]).paths;
    const mixed = generateFaces(canvas, settings, ink, undefined, [0.2, 0.5]).paths;
    expect(mixed.length).toBeLessThan(thin.length);
    expect(mixed.filter(p => p.passId === 'pen')).toEqual(thin.filter(p => p.passId === 'pen'));
    expect(mixed.every(p => p.passId === ink[Number(p.channel!.split('-')[1]) % 2])).toBe(true);
    const state = { ...createDefaultState('generative', canvas), algorithmId: FACE_GENERATOR.id };
    const key = geometryPenKey(state);
    state.pens[1]!.widthMm = 0.5;
    expect(geometryPenKey(state)).not.toBe(key);
  });

  it('keeps intentional pen lifts through G-code generation', () => {
    const state = createDefaultState('generative', canvas);
    const geometry = generateFaces(canvas, { ...grid, colourMode: 'columns' }, state.passes.map(p => p.id));
    expect(joinContinuousPaths(geometry.paths, 2)).toHaveLength(geometry.paths.length);
    const docs = generateGCode('Faces', geometry, state.passes, state.pens, state.gcode, canvas, true);
    expect(docs).toHaveLength(2);
    expect(docs.every(doc => doc.content.includes('G21') && doc.content.includes('G1 X')
      && doc.content.endsWith('M2\n') && !/NaN|Infinity/.test(doc.content))).toBe(true);
  });

  it('bounds bad numeric input and handles empty drawable areas', () => {
    expect(faceLayout(canvas, { columns: 1e6, rows: -1 })).toMatchObject({ columns: 36, rows: 1 });
    expect(faceLayout(canvas, { columns: NaN, rows: Infinity })).toMatchObject({ columns: 7, rows: 7 });
    expect(generateFaces({ ...canvas, marginMm: 110 }, grid, ink).paths).toEqual([]);
  });

  it('renders the maximum grid with predictable path counts and progress', () => {
    const progress: number[] = [];
    const { paths } = generateFaces({ ...landscape, widthMm: 1000, heightMm: 1400 },
      { columns: 36, rows: 36, seed: 999999 }, ink, value => progress.push(value));
    expect(new Set(paths.map(p => p.channel)).size).toBe(1296);
    expect(paths.every(p => p.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)))).toBe(true);
    expect(progress.at(-1)).toBe(1);
    expect(progress.every((n, i) => !i || n >= progress[i - 1]!)).toBe(true);
  });
});
