import { describe, expect, it } from 'vitest';
import { ALGORITHMS, algorithmDefaults, generateLinearBlocks, linearBlockSections } from '@plotter/algorithms';
import { generateGCode, joinContinuousPaths } from '@plotter/gcode';
import { pathLength } from '@plotter/geometry';

const bounds = { minX: 5, minY: 7, maxX: 65, maxY: 47 };
const defaults = algorithmDefaults('raster.linear-blocks');

describe('linear blocks', () => {
  it('registers a raster worker with frequency, width and section controls', () => {
    expect(ALGORITHMS.find(item => item.id === 'raster.linear-blocks')).toMatchObject({ group: 'raster', worker: true });
    expect(defaults).toMatchObject({ sectionCount: 3, angleMode: 'alternating', frequency: 18, blockWidth: 1.1, style: 'blocks' });
  });

  it('uses ordered, movable breakpoints and individual angles', () => {
    expect(linearBlockSections({ sectionCount: 3, breakpoints: '25,70', angleMode: 'custom', sectionAngles: '-15,30,-8' }))
      .toEqual({ breaks: [0, 25, 70, 100], angles: [-15, 30, -8] });
    const invalid = linearBlockSections({ sectionCount: 4, breakpoints: '90,20,Infinity', angleMode: 'custom', sectionAngles: '100,,NaN,-100' });
    expect(invalid.breaks.every((value, index, list) => index === 0 || value > list[index - 1]!)).toBe(true);
    expect(invalid.angles).toEqual([75, 18, -18, -75]);
  });

  it('makes repeatable random angles, with variation controlling their departure from regular folds', () => {
    const settings = { sectionCount: 6, angleMode: 'random', seed: 12, angleVariation: 30 };
    expect(linearBlockSections(settings)).toEqual(linearBlockSections(settings));
    expect(linearBlockSections(settings).angles).not.toEqual(linearBlockSections({ ...settings, seed: 13 }).angles);
    expect(linearBlockSections({ ...settings, angleVariation: 0 }).angles).toEqual([-18, 18, -18, 18, -18, 18]);
    const a = generateLinearBlocks(bounds, settings, () => 90);
    const b = generateLinearBlocks(bounds, settings, () => 90);
    expect(a.paths).toEqual(b.paths);
  });

  it('joins each fold exactly and changes slope at custom breakpoints', () => {
    const result = generateLinearBlocks(bounds, { sectionCount: 3, breakpoints: '25,70', angleMode: 'custom', sectionAngles: '-15,20,-8', blockWidth: 0 }, () => 255);
    const line = result.paths.find(item => item.points[0]!.x === bounds.minX && item.points.at(-1)!.x === bounds.maxX)!;
    expect(line).toBeDefined();
    const folds = [bounds.minX, 20, 47, bounds.maxX].map(x => line.points.find(point => Math.abs(point.x - x) < 1e-8)!);
    expect(folds.every(Boolean)).toBe(true);
    for (let index = 0; index < 3; index++) {
      const slope = (folds[index + 1]!.y - folds[index]!.y) / (folds[index + 1]!.x - folds[index]!.x);
      expect(slope).toBeCloseTo(Math.tan([-15, 20, -8][index]! * Math.PI / 180), 6);
    }
  });

  it.each(['blocks', 'waves'])('modulates %s by tone and clips steep folds without tracing the border', style => {
    const settings = { ...defaults, style, angleMode: 'custom', sectionAngles: '-65,70,-55', smoothing: 0 };
    const dark = generateLinearBlocks(bounds, settings, () => 0, 'ink');
    const light = generateLinearBlocks(bounds, settings, () => 255, 'ink');
    expect(dark.paths.reduce((sum, item) => sum + pathLength(item), 0)).toBeGreaterThan(light.paths.reduce((sum, item) => sum + pathLength(item), 0));
    expect(dark.paths.every(item => item.passId === 'ink')).toBe(true);
    let allInside = true;
    let tracesBorder = false;
    for (const line of dark.paths) {
      for (let index = 0; index < line.points.length; index++) {
        const point = line.points[index]!;
        allInside &&= point.x >= bounds.minX && point.x <= bounds.maxX && point.y >= bounds.minY && point.y <= bounds.maxY;
        const previous = line.points[index - 1];
        if (previous && (point.y === bounds.minY || point.y === bounds.maxY) && previous.y === point.y) {
          tracesBorder ||= Math.abs(point.x - previous.x) >= 1e-7;
        }
      }
    }
    expect(allInside).toBe(true);
    expect(tracesBorder).toBe(false);
  });

  it('supports rows by transposing the entire geometry', () => {
    const vertical = generateLinearBlocks(bounds, defaults, (x, y) => x * 2 + y);
    const transposedBounds = { minX: bounds.minY, minY: bounds.minX, maxX: bounds.maxY, maxY: bounds.maxX };
    const horizontal = generateLinearBlocks(transposedBounds, { ...defaults, sectionAxis: 'horizontal' }, (x, y) => y * 2 + x);
    expect(horizontal.paths.map(item => item.points)).toEqual(vertical.paths.map(item => item.points.map(point => ({ x: point.y, y: point.x }))));
  });

  it('increases detail with frequency and caps width to preserve the perpendicular gap', () => {
    const settings = { sectionCount: 1, angle: 0, style: 'blocks', lineSpacing: 3, minimumGap: 1, blockWidth: 7, smoothing: 0 };
    const slow = generateLinearBlocks(bounds, { ...settings, frequency: 5 }, () => 0);
    const fast = generateLinearBlocks(bounds, { ...settings, frequency: 20 }, () => 0);
    expect(fast.paths.reduce((sum, item) => sum + item.points.length, 0)).toBeGreaterThan(slow.paths.reduce((sum, item) => sum + item.points.length, 0) * 3);
    const interior = fast.paths.find(item => item.points.every(point => point.y > bounds.minY && point.y < bounds.maxY))!;
    const baseline = interior.points[0]!.y;
    expect(Math.max(...interior.points.map(point => Math.abs(point.y - baseline)))).toBeCloseTo(1);
    const narrow = generateLinearBlocks(bounds, { ...settings, frequency: 20, blockWidth: 0.4 }, () => 0);
    const narrowLine = narrow.paths.find(item => item.points.every(point => point.y > bounds.minY && point.y < bounds.maxY))!;
    expect(Math.max(...narrowLine.points.map(point => Math.abs(point.y - narrowLine.points[0]!.y)))).toBeCloseTo(0.2);
    const steep = generateLinearBlocks(bounds, { ...settings, angle: 60, minimumGap: 2 }, () => 0);
    const steepWhite = generateLinearBlocks(bounds, { ...settings, angle: 60, minimumGap: 2 }, () => 255);
    expect(steep.paths).toEqual(steepWhite.paths);
  });

  it('lifts across white areas and preserves those lifts in G-code even with a large join tolerance', () => {
    const settings = { sectionCount: 1, angle: 0, frequency: 10, smoothing: 0, skipWhiteAreas: true };
    expect(generateLinearBlocks(bounds, settings, () => 255).paths).toHaveLength(0);
    const result = generateLinearBlocks(bounds, settings, x => x >= 25 && x <= 40 ? 255 : 0);
    expect(result.paths.length).toBeGreaterThan(20);
    expect(result.paths.every(item => item.points.every(point => point.x < 25) || item.points.every(point => point.x > 40))).toBe(true);
    expect(joinContinuousPaths(result.paths, 100)).toHaveLength(result.paths.length);
    const [document] = generateGCode('Linear', result, [{ id: 'pass-1', name: 'Ink', penId: 'ink', enabled: true }],
      [{ id: 'ink', name: 'Ink', color: '#000000', widthMm: 0.3, zUp: 0, zDown: -2, xyFeed: 2000, zFeed: 600 }],
      { origin: 'top-left', travelFeed: 5000, parkX: 0, parkY: 0, pauseBetweenPasses: false, pauseCommand: 'M0', includeComments: false, pathJoinTolerance: 100 }, 60);
    expect(document!.content.match(/G1 Z-2 /g)).toHaveLength(result.paths.length);
    expect(document!.content).not.toMatch(/NaN|Infinity/);
  });

  it('returns empty geometry for a fully off-sheet image and rejects excessive detail', () => {
    expect(generateLinearBlocks({ ...bounds, maxX: 0 }, defaults, () => 0).paths).toEqual([]);
    expect(() => generateLinearBlocks({ minX: 0, minY: 0, maxX: 2000, maxY: 2000 }, { frequency: 60, lineSpacing: 0.5 }, () => 0)).toThrow('too dense');
  });
});
