import { describe, expect, it } from 'vitest';
import { generateLinearBlocks, linearMosaicAutomaticPassId } from '@plotter/algorithms';
import { generateGCode } from '@plotter/gcode';

const bounds = { minX: 5, minY: 7, maxX: 41, maxY: 37 };
const passes = ['black', 'red', 'blue'];
const base = { sectionAxis: 'mosaic', mosaicCount: 6, shapeSize: 15, lineSpacing: 2.5, frequency: 5, smoothing: 0 };

describe('automatic section pen assignment', () => {
  it('retains the default behaviour for existing projects', () => {
    expect(Array.from({ length: 8 }, (_, index) => linearMosaicAutomaticPassId({}, index, passes))).toEqual(Array(8).fill('black'));
    expect(linearMosaicAutomaticPassId({ mosaicPenMode: 'unknown' }, 2, passes)).toBe('black');
  });

  it('cycles enabled passes in order, including after passes are added or removed', () => {
    const config = { mosaicPenMode: 'alternating' };
    expect(Array.from({ length: 8 }, (_, index) => linearMosaicAutomaticPassId(config, index, passes))).toEqual(['black', 'red', 'blue', 'black', 'red', 'blue', 'black', 'red']);
    expect(Array.from({ length: 5 }, (_, index) => linearMosaicAutomaticPassId(config, index, passes, ['black', 'blue']))).toEqual(['black', 'blue', 'black', 'blue', 'black']);
    expect(linearMosaicAutomaticPassId(config, 2, [...passes, 'green'])).toBe('blue');
    expect(linearMosaicAutomaticPassId(config, 2, ['black', 'blue'])).toBe('black');
  });

  it('uses a repeatable pen seed independent of layout, wave and angle settings', () => {
    const config = { mosaicPenMode: 'random', mosaicPenSeed: 10 };
    const pattern = (settings: Record<string, string | number | boolean>) => Array.from({ length: 40 }, (_, index) => linearMosaicAutomaticPassId(settings, index, passes));
    expect(pattern(config)).toEqual(pattern(JSON.parse(JSON.stringify(config))));
    expect(pattern(config)).not.toEqual(pattern({ ...config, mosaicPenSeed: 11 }));
    expect(pattern(config)).toEqual(pattern({ ...config, seed: 234, mosaicSeed: 75, frequency: 24, mosaicVariation: 1 }));
    expect(new Set(pattern(config))).toEqual(new Set(passes));
    expect(pattern({ ...config, mosaicPenSeed: NaN })).toEqual(pattern({ ...config, mosaicPenSeed: 579331 }));
  });

  it('handles one pass, no passes and stale entries in the enabled pool', () => {
    for (const mosaicPenMode of ['alternating', 'random']) {
      expect(linearMosaicAutomaticPassId({ mosaicPenMode }, 30, ['red'])).toBe('red');
      expect(linearMosaicAutomaticPassId({ mosaicPenMode }, 30, [])).toBe('pass-1');
      expect(linearMosaicAutomaticPassId({ mosaicPenMode }, 30, passes, [])).toBe('black');
      expect(linearMosaicAutomaticPassId({ mosaicPenMode }, 30, passes, ['deleted', 'red'])).toBe('red');
    }
  });

  it.each([
    ['mosaic', 'circle', 'alternating'], ['mosaic', 'circle', 'random'],
    ['shapes', 'circle', 'alternating'], ['shapes', 'circle', 'random'],
    ['shapes', 'triangle', 'alternating'], ['shapes', 'triangle', 'random'],
    ['shapes', 'hexagon', 'alternating'], ['shapes', 'hexagon', 'random'],
    ['shapes', 'square', 'alternating'], ['shapes', 'square', 'random'],
  ])('applies %s / %s / %s without changing points, while keeping individual overrides pinned', (sectionAxis, sectionShape, mosaicPenMode) => {
    const config = { ...base, sectionAxis, sectionShape, mosaicPenMode, mosaicPenSeed: 10, mosaicOverrides: JSON.stringify({ 1: { angle: 32, passId: 'red' }, 2: { passId: 'deleted' } }) };
    const first = generateLinearBlocks(bounds, config, () => 0, passes, undefined, ['black', 'blue']);
    const shuffled = generateLinearBlocks(bounds, { ...config, mosaicPenSeed: 11 }, () => 0, passes, undefined, ['black', 'blue']);
    expect(first.paths.map(path => path.points)).toEqual(shuffled.paths.map(path => path.points));
    expect(first.paths.filter(path => path.channel === 'mosaic-1').length).toBeGreaterThan(0);
    expect(first.paths.filter(path => path.channel === 'mosaic-1').every(path => path.passId === 'red')).toBe(true);
    expect(shuffled.paths.filter(path => path.channel === 'mosaic-1').every(path => path.passId === 'red')).toBe(true);
    expect(first.paths.filter(path => path.channel !== 'mosaic-1').every(path => path.passId !== 'red')).toBe(true);
    for (const path of first.paths.filter(path => path.channel !== 'mosaic-1')) {
      const index = Number(path.channel!.slice(7));
      expect(path.passId).toBe(linearMosaicAutomaticPassId(config, index, passes, ['black', 'blue']));
    }
    const unpinned = generateLinearBlocks(bounds, { ...config, mosaicOverrides: JSON.stringify({ 1: { angle: 32 } }) }, () => 0, passes, undefined, ['black', 'blue']);
    expect(unpinned.paths.map(path => path.points)).toEqual(first.paths.map(path => path.points));
    expect(unpinned.paths.filter(path => path.channel === 'mosaic-1').every(path => path.passId === linearMosaicAutomaticPassId(config, 1, passes, ['black', 'blue']))).toBe(true);
  });

  it('exports automatically assigned sections to the matching passes and keeps section lifts', () => {
    const config = { ...base, mosaicPenMode: 'alternating' };
    const geometry = generateLinearBlocks(bounds, config, () => 0, passes);
    const plotPasses = passes.map(id => ({ id, name: id, penId: id, enabled: true }));
    const pens = passes.map(id => ({ id, name: id, color: '#000', widthMm: 0.3, zUp: 0, zDown: -2, xyFeed: 2000, zFeed: 600 }));
    const gcode = { origin: 'top-left' as const, travelFeed: 5000, parkX: 0, parkY: 0, pauseBetweenPasses: true, pauseCommand: 'M0', includeComments: true, pathJoinTolerance: 100 };
    const split = generateGCode('Automatic pens', geometry, plotPasses, pens, gcode, 50, true);
    expect(split.map(doc => doc.passId)).toEqual(passes);
    for (const doc of split) expect(doc.content.match(/G1 Z-2 /g)).toHaveLength(geometry.paths.filter(path => path.passId === doc.passId).length);
    const [combined] = generateGCode('Automatic pens', geometry, plotPasses, pens, gcode, 50);
    expect(combined!.content.match(/G1 Z-2 /g)).toHaveLength(geometry.paths.length);
    expect(combined!.content.match(/^M0$/gm)).toHaveLength(2);
  });
});
