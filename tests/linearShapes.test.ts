import { describe, expect, it } from 'vitest';
import { algorithmDefaults, buildLinearMosaic, buildLinearShapes, generateLinearBlocks, hitLinearMosaicTile, linearMosaicOverrides } from '@plotter/algorithms';
import type { Point } from '@plotter/core';
import { generateGCode } from '@plotter/gcode';
import { pathLength } from '@plotter/geometry';

const bounds = { minX: 5, minY: 7, maxX: 65, maxY: 67 };
const defaults = { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', shapeSize: 20, style: 'waves', frequency: 10 };
const area = (polygon: Point[]) => Math.abs(polygon.reduce((sum, a, index) => { const b = polygon[(index + 1) % polygon.length]!; return sum + a.x * b.y - a.y * b.x; }, 0)) / 2;
const inside = (point: Point, polygon: Point[]) => polygon.every((a, index) => {
  const b = polygon[(index + 1) % polygon.length]!;
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) >= -1e-7;
});

describe('shaped linear sections', () => {
  it('packs equal circles in aligned or closer staggered rows without overlaps', () => {
    const aligned = buildLinearShapes(bounds, { ...defaults, shapePacking: 'aligned', shapeGap: 0 });
    const staggered = buildLinearShapes(bounds, { ...defaults, shapePacking: 'staggered', shapeGap: 0 });
    expect(aligned).toHaveLength(9);
    expect(staggered.length).toBeGreaterThan(aligned.length);
    const alignedRows = [...new Set(aligned.map(tile => tile.site.y))];
    const staggeredRows = [...new Set(staggered.map(tile => tile.site.y))];
    expect(alignedRows[1]! - alignedRows[0]!).toBeCloseTo(20);
    expect(staggeredRows[1]! - staggeredRows[0]!).toBeCloseTo(20 * Math.sqrt(3) / 2);
    for (const tiles of [aligned, staggered]) {
      expect(tiles.every(tile => tile.polygon.every(point => Math.hypot(point.x - tile.site.x, point.y - tile.site.y) <= 10 + 1e-7))).toBe(true);
      expect(tiles.every((tile, index) => tiles.slice(index + 1).every(other => Math.hypot(tile.site.x - other.site.x, tile.site.y - other.site.y) >= 20 - 1e-7))).toBe(true);
    }
  });

  it('interlocks triangles to cover the sheet while aligned triangles leave spaces', () => {
    const config = { ...defaults, sectionShape: 'triangle', shapeGap: 0 };
    const aligned = buildLinearShapes(bounds, { ...config, shapePacking: 'aligned' });
    const staggered = buildLinearShapes(bounds, { ...config, shapePacking: 'staggered' });
    expect(staggered.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeCloseTo(60 * 60, 6);
    expect(aligned.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeLessThan(60 * 60 * 0.65);
    expect(staggered.length).toBeGreaterThan(aligned.length);
  });

  it('tiles regular hexagons in a honeycomb, including partial cells at every image edge', () => {
    const config = { ...defaults, sectionShape: 'hexagon', shapeGap: 0 };
    const aligned = buildLinearShapes(bounds, { ...config, shapePacking: 'aligned' });
    const staggered = buildLinearShapes(bounds, { ...config, shapePacking: 'staggered' });
    expect(staggered.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeCloseTo(60 * 60, 6);
    expect(aligned.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeLessThan(60 * 60 * 0.85);
    const radius = 20 / Math.sqrt(3);
    const full = staggered.find(tile => tile.site.x > bounds.minX + 10 && tile.site.x < bounds.maxX - 10 && tile.site.y > bounds.minY + radius && tile.site.y < bounds.maxY - radius)!;
    expect(full.polygon).toHaveLength(6);
    expect(full.polygon.every((point, index) => Math.abs(Math.hypot(point.x - full.polygon[(index + 1) % 6]!.x, point.y - full.polygon[(index + 1) % 6]!.y) - radius) < 1e-7)).toBe(true);
    expect(Math.max(...full.polygon.map(point => point.x)) - Math.min(...full.polygon.map(point => point.x))).toBeCloseTo(20);
  });

  it.each(['aligned', 'staggered'])('covers the image with equal squares using %s rows', shapePacking => {
    const tiles = buildLinearShapes(bounds, { ...defaults, sectionShape: 'square', shapePacking, shapeGap: 0 });
    expect(tiles.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeCloseTo(60 * 60, 6);
    const firstRow = tiles.filter(tile => tile.site.y === bounds.minY + 10);
    const secondRow = tiles.filter(tile => tile.site.y === bounds.minY + 30);
    expect(firstRow[0]!.site.x).toBeCloseTo(bounds.minX + 10);
    expect(secondRow[0]!.site.x).toBeCloseTo(bounds.minX + (shapePacking === 'staggered' ? 0 : 10));
    const full = tiles.find(tile => area(tile.polygon) > 399)!;
    expect(full.polygon).toHaveLength(4);
    expect(full.polygon.every((point, index) => Math.abs(Math.hypot(point.x - full.polygon[(index + 1) % 4]!.x, point.y - full.polygon[(index + 1) % 4]!.y) - 20) < 1e-7)).toBe(true);
  });

  it('uses the shape gap to shrink sections and remains repeatable', () => {
    for (const sectionShape of ['circle', 'triangle', 'hexagon', 'square']) {
      const config = { ...defaults, sectionShape };
      const zeroGap = buildLinearShapes(bounds, { ...config, shapeGap: 0 });
      const gap = buildLinearShapes(bounds, { ...config, shapeGap: 2 });
      expect(gap.reduce((sum, tile) => sum + area(tile.polygon), 0)).toBeLessThan(zeroGap.reduce((sum, tile) => sum + area(tile.polygon), 0));
      expect(gap).toEqual(buildLinearShapes(bounds, { ...config, shapeGap: 2 }));
      expect(gap.every(tile => tile.polygon.every(point => point.x >= bounds.minX - 1e-7 && point.x <= bounds.maxX + 1e-7 && point.y >= bounds.minY - 1e-7 && point.y <= bounds.maxY + 1e-7))).toBe(true);
    }
    const clipped = { minX: 0, minY: 0, maxX: 61, maxY: 62 };
    for (const sectionShape of ['circle', 'triangle', 'hexagon', 'square']) {
      const unshrunk = buildLinearShapes(clipped, { ...defaults, sectionShape, shapeGap: 0 });
      const widerGap = buildLinearShapes(clipped, { ...defaults, sectionShape, shapeGap: 5 });
      expect(widerGap.map(({ id, site }) => ({ id, site }))).toEqual(unshrunk.map(({ id, site }) => ({ id, site })));
    }
  });

  it.each(['circle', 'triangle', 'hexagon', 'square'])('renders tone-driven waves inside every %s section', sectionShape => {
    const config = { ...defaults, sectionShape };
    const tiles = buildLinearMosaic(bounds, config);
    const dark = generateLinearBlocks(bounds, config, () => 0);
    const white = generateLinearBlocks(bounds, config, () => 255);
    expect(dark.paths.reduce((sum, path) => sum + pathLength(path), 0)).toBeGreaterThan(white.paths.reduce((sum, path) => sum + pathLength(path), 0));
    expect(dark.paths.every(path => path.preserveGaps && path.points.every(point => inside(point, tiles[Number(path.channel!.slice(7))]!.polygon)))).toBe(true);
    expect(generateLinearBlocks(bounds, { ...config, skipWhiteAreas: true }, () => 255).paths).toEqual([]);
  });

  it.each(['hexagon', 'square'])('selects a %s section for right-click overrides and ignores its gap', sectionShape => {
    const config = { ...defaults, sectionShape, shapeGap: 1 };
    const tiles = buildLinearShapes(bounds, config);
    const left = tiles.find(tile => tile.site.x > bounds.minX + 10 && tile.site.x < bounds.maxX - 30 && tile.site.y > bounds.minY + 12 && tile.site.y < bounds.maxY - 12)!;
    const right = tiles.find(tile => Math.abs(tile.site.y - left.site.y) < 1e-7 && Math.abs(tile.site.x - left.site.x - 20) < 1e-7)!;
    expect(right).toBeDefined();
    expect(hitLinearMosaicTile(tiles, left.site)).toBe(left.id);
    expect(hitLinearMosaicTile(tiles, { x: (left.site.x + right.site.x) / 2, y: left.site.y })).toBeUndefined();
  });

  it('retains blank-section hit areas and ignores the spaces between circles or mosaic tiles', () => {
    const config = { ...defaults, shapePacking: 'aligned', skipWhiteAreas: true };
    const blank = generateLinearBlocks(bounds, config, () => 255);
    expect(blank.paths).toHaveLength(0);
    const tiles = blank.linearMosaic!.tiles;
    expect(hitLinearMosaicTile(tiles, { x: 15, y: 17 })).toBe(0);
    expect(hitLinearMosaicTile(tiles, { x: 25, y: 27 })).toBeUndefined();
    expect(hitLinearMosaicTile(tiles, { x: -1, y: -1 })).toBeUndefined();
    expect(hitLinearMosaicTile(tiles, { x: NaN, y: 17 })).toBeUndefined();
    expect(hitLinearMosaicTile([{ id: 0, polygon: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }] }], { x: 15, y: 17 })).toBeUndefined();
    expect(blank.linearMosaic!.settingsKey).toBe(JSON.stringify(config));
    const mosaic = buildLinearMosaic({ minX: 0, minY: 0, maxX: 40, maxY: 40 }, { sectionAxis: 'mosaic', mosaicCount: 4, mosaicIrregularity: 0, mosaicGap: 1 });
    expect(hitLinearMosaicTile(mosaic, { x: 20, y: 10 })).toBeUndefined();
    expect(hitLinearMosaicTile(mosaic, { x: 10, y: 10 })).toBe(0);
  });

  it.each(['mosaic', 'shapes'])('assigns %s sections to pens without changing their points, and persists the assignment', sectionAxis => {
    const config = { ...defaults, sectionAxis, mosaicCount: 6, mosaicOverrides: JSON.stringify({ 0: { angle: 60, passId: 'red' }, 1: { passId: 'deleted' } }) };
    const coloured = generateLinearBlocks(bounds, config, () => 0, ['black', 'red']);
    const black = generateLinearBlocks(bounds, { ...config, mosaicOverrides: JSON.stringify({ 0: { angle: 60 } }) }, () => 0, ['black', 'red']);
    expect(coloured.paths.map(path => path.points)).toEqual(black.paths.map(path => path.points));
    expect(coloured.paths.filter(path => path.channel === 'mosaic-0').every(path => path.passId === 'red')).toBe(true);
    expect(coloured.paths.filter(path => path.channel === 'mosaic-1').every(path => path.passId === 'black')).toBe(true);
    expect(linearMosaicOverrides(JSON.parse(JSON.stringify(config)))[0]).toEqual({ angle: 60, passId: 'red' });
    expect(new Set(coloured.paths.map(path => path.passId))).toEqual(new Set(['black', 'red']));
    const fallback = generateLinearBlocks(bounds, config, () => 0, []);
    expect(fallback.paths.every(path => path.passId === 'pass-1')).toBe(true);
  });

  it('exports each assigned pen independently and omits disabled passes', () => {
    const config = { ...defaults, mosaicOverrides: JSON.stringify({ 0: { passId: 'red' }, 1: { passId: 'blue' } }) };
    const geometry = generateLinearBlocks(bounds, config, () => 0, ['black', 'red', 'blue']);
    const passes = [{ id: 'black', name: 'Black', penId: 'black', enabled: true }, { id: 'red', name: 'Red', penId: 'red', enabled: true }, { id: 'blue', name: 'Blue', penId: 'blue', enabled: false }];
    const pens = passes.map(pass => ({ id: pass.id, name: pass.name, color: '#000', widthMm: 0.3, zUp: 0, zDown: -2, xyFeed: 2000, zFeed: 600 }));
    const documents = generateGCode('Shaped pens', geometry, passes, pens, { origin: 'top-left', travelFeed: 5000, parkX: 0, parkY: 0, pauseBetweenPasses: true, pauseCommand: 'M0', includeComments: true, pathJoinTolerance: 100 }, 80, true);
    expect(documents.map(doc => doc.passId)).toEqual(['black', 'red']);
    for (const doc of documents) {
      expect(doc.content.match(/G1 Z-2 /g)).toHaveLength(geometry.paths.filter(path => path.passId === doc.passId).length);
      expect(doc.content).not.toMatch(/NaN|Infinity/);
    }
    expect(geometry.paths.some(path => path.passId === 'blue')).toBe(true);
  });

  it('handles clipped images and rejects excessive shape counts before allocating paths', () => {
    expect(buildLinearShapes({ ...bounds, maxX: 0 }, defaults)).toEqual([]);
    expect(() => generateLinearBlocks({ minX: 0, minY: 0, maxX: 2000, maxY: 2000 }, { ...defaults, shapeSize: 5 }, () => 0)).toThrow('Increase Shape size');
  });
});
