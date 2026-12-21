import { describe, expect, it } from 'vitest';
import { algorithmDefaults, buildLinearMosaic, generateLinearBlocks, linearMosaicTileStyle } from '@plotter/algorithms';
import type { Point } from '@plotter/core';
import { pathLength } from '@plotter/geometry';
import { joinContinuousPaths, generateGCode } from '@plotter/gcode';

const bounds = { minX: 5, minY: 7, maxX: 65, maxY: 47 };
const settings = { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'mosaic', mosaicCount: 9 };
const area = (polygon: Point[]) => Math.abs(polygon.reduce((sum, a, index) => {
  const b = polygon[(index + 1) % polygon.length]!;
  return sum + a.x * b.y - a.y * b.x;
}, 0)) / 2;
const inside = (point: Point, polygon: Point[], tolerance = 1e-7) => polygon.every((a, index) => {
  const b = polygon[(index + 1) % polygon.length]!;
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) >= -tolerance;
});

describe('linear mosaic', () => {
  it('partitions the entire image into repeatable, non-overlapping convex tiles', () => {
    const tiles = buildLinearMosaic(bounds, { ...settings, mosaicGap: 0 });
    expect(tiles).toHaveLength(9);
    expect(tiles).toEqual(buildLinearMosaic(bounds, { ...settings, mosaicGap: 0 }));
    expect(tiles.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeCloseTo(60 * 40, 6);
    expect(tiles.every(tile => inside(tile.site, tile.polygon))).toBe(true);
    for (const tile of tiles) for (const vertex of tile.polygon) {
      const distance = Math.hypot(vertex.x - tile.site.x, vertex.y - tile.site.y);
      expect(tiles.every(other => Math.hypot(vertex.x - other.site.x, vertex.y - other.site.y) >= distance - 1e-7)).toBe(true);
    }
  });

  it('keeps tile positions independent from angle and setting variation', () => {
    const initial = buildLinearMosaic(bounds, settings);
    const changed = buildLinearMosaic(bounds, { ...settings, seed: 42, mosaicAngleSpread: 40, mosaicVariation: 1, mosaicMixStyles: true });
    expect(changed.map(tile => tile.polygon)).toEqual(initial.map(tile => tile.polygon));
    expect(changed.map(tile => tile.angle)).not.toEqual(initial.map(tile => tile.angle));
    expect(buildLinearMosaic(bounds, { ...settings, mosaicSeed: 42 }).map(tile => tile.polygon)).not.toEqual(initial.map(tile => tile.polygon));
  });

  it('reserves the requested gap along every tile edge', () => {
    const uncut = buildLinearMosaic(bounds, { ...settings, mosaicGap: 0 });
    const inset = buildLinearMosaic(bounds, { ...settings, mosaicGap: 1 });
    expect(inset.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeLessThan(60 * 40);
    for (const tile of inset) for (const vertex of tile.polygon) {
      const original = uncut[tile.id]!.polygon;
      expect(original.every((a, index) => {
        const b = original[(index + 1) % original.length]!;
        const distance = ((b.x - a.x) * (vertex.y - a.y) - (b.y - a.y) * (vertex.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
        return distance >= 0.5 - 1e-7;
      })).toBe(true);
    }
  });

  it('uses shared settings exactly at zero variation and supports mixed styles', () => {
    const tiles = buildLinearMosaic(bounds, { ...settings, mosaicAngleSpread: 0, mosaicVariation: 0 });
    expect(tiles.every(tile => tile.angle === 162 && tile.lineSpacing === 1.5 && tile.frequency === 18 && tile.blockWidth === 1.1)).toBe(true);
    expect(new Set(buildLinearMosaic(bounds, { ...settings, mosaicMixStyles: true, mosaicCount: 30 }).map(tile => tile.style))).toEqual(new Set(['waves', 'blocks']));
  });

  it('applies per-tile angle, style, spacing, frequency and width overrides independently', () => {
    const override = { angle: 90, style: 'waves', lineSpacing: 2, frequency: 30, blockWidth: 0.4 };
    const changed = { ...settings, mosaicOverrides: JSON.stringify({ 2: override }) };
    expect(linearMosaicTileStyle(changed, 2)).toEqual(override);
    for (const index of [0, 1, 3, 4]) expect(linearMosaicTileStyle(changed, index)).toEqual(linearMosaicTileStyle(settings, index));
    const saved = JSON.parse(JSON.stringify(changed));
    expect(buildLinearMosaic(bounds, saved)).toEqual(buildLinearMosaic(bounds, changed));
  });

  it.each(['blocks', 'waves'])('clips %s to its own tile and increases ink with darkness', style => {
    const config = { ...settings, style, mosaicVariation: 0 };
    const dark = generateLinearBlocks(bounds, config, () => 0, 'ink');
    const white = generateLinearBlocks(bounds, config, () => 255, 'ink');
    expect(dark.generator).toBe('raster.linear-blocks');
    expect(dark.paths.reduce((sum, path) => sum + pathLength(path), 0)).toBeGreaterThan(white.paths.reduce((sum, path) => sum + pathLength(path), 0));
    const tiles = buildLinearMosaic(bounds, config);
    expect(new Set(dark.paths.map(path => path.channel)).size).toBe(9);
    expect(dark.paths.every(path => path.passId === 'ink' && path.preserveGaps)).toBe(true);
    expect(dark.paths.every(path => path.points.every(point => inside(point, tiles[Number(path.channel!.slice(7))]!.polygon)))).toBe(true);
    expect(dark.paths).toEqual(generateLinearBlocks(bounds, config, () => 0, 'ink').paths);
  });

  it('keeps white areas blank and never joins strokes across tile edges during export', () => {
    const config = { ...settings, smoothing: 0, skipWhiteAreas: true, mosaicMixStyles: true };
    expect(generateLinearBlocks(bounds, config, () => 255).paths).toHaveLength(0);
    const result = generateLinearBlocks(bounds, { ...config, mosaicVariation: 0, mosaicAngleSpread: 0, angle: 0 }, x => x >= 25 && x <= 40 ? 255 : 0);
    expect(result.paths.length).toBeGreaterThan(20);
    expect(result.paths.every(path => path.points.every(point => point.x < 25 + 1e-8) || path.points.every(point => point.x > 40 - 1e-8))).toBe(true);
    expect(joinContinuousPaths(result.paths, 100)).toHaveLength(result.paths.length);
    const [document] = generateGCode('Mosaic', result, [{ id: 'pass-1', name: 'Ink', penId: 'ink', enabled: true }],
      [{ id: 'ink', name: 'Ink', color: '#000', widthMm: 0.3, zUp: 0, zDown: -2, xyFeed: 2000, zFeed: 600 }],
      { origin: 'top-left', travelFeed: 5000, parkX: 0, parkY: 0, pauseBetweenPasses: false, pauseCommand: 'M0', includeComments: false, pathJoinTolerance: 100 }, 60);
    expect(document!.content.match(/G1 Z-2 /g)).toHaveLength(result.paths.length);
    expect(document!.content).not.toMatch(/NaN|Infinity/);
  });

  it.each([9, 24, 40])('draws complete straight baselines through %i white tiles without stray interior endpoints', count => {
    const sampleBounds = { minX: 10, minY: 10, maxX: 150, maxY: 210 };
    const config = { ...settings, mosaicCount: count };
    const tiles = buildLinearMosaic(sampleBounds, config);
    const white = generateLinearBlocks(sampleBounds, config, () => 255);
    const distanceToBoundary = (point: Point, polygon: Point[]) => Math.min(...polygon.flatMap((a, index) => {
      const b = polygon[(index + 1) % polygon.length]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 1e-8) return [];
      return [Math.abs((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)) / length];
    }));
    expect(white.paths.every(path => {
      const polygon = tiles[Number(path.channel!.slice(7))]!.polygon;
      return distanceToBoundary(path.points[0]!, polygon) < 1e-6 && distanceToBoundary(path.points.at(-1)!, polygon) < 1e-6;
    })).toBe(true);
  });

  it('handles thin sheets, invalid overrides, disappearing tiles and off-sheet images', () => {
    expect(buildLinearMosaic({ minX: 0, minY: 0, maxX: 0.1, maxY: 100 }, { ...settings, mosaicGap: 0 })).toHaveLength(9);
    for (const mosaicOverrides of ['{', '[]', 'null', '{"0":null}', '{"0":{"frequency":"oops","angle":null}}']) {
      expect(linearMosaicTileStyle({ ...settings, mosaicOverrides }, 0)).toEqual(linearMosaicTileStyle(settings, 0));
    }
    expect(generateLinearBlocks({ ...bounds, maxX: 0 }, settings, () => 0).paths).toEqual([]);
    expect(generateLinearBlocks({ minX: 0, minY: 0, maxX: 1, maxY: 1 }, { ...settings, mosaicGap: 5 }, () => 0).paths).toEqual([]);
  });

  it('rejects excess detail and reports render progress', () => {
    const progress: number[] = [];
    generateLinearBlocks(bounds, settings, () => 0, 'ink', value => progress.push(value));
    expect(progress.at(-1)).toBe(1);
    expect(progress.every((value, index) => index === 0 || value >= progress[index - 1]!)).toBe(true);
    expect(() => generateLinearBlocks({ minX: 0, minY: 0, maxX: 2000, maxY: 2000 }, { ...settings, frequency: 60, lineSpacing: 0.5 }, () => 0)).toThrow('too dense');
  });
});
