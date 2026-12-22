import { describe, expect, it } from 'vitest';
import {
  ALGORITHMS,
  GLYPHSCAPE,
  algorithmDefaults,
  generateAlgorithm,
  generateGlyphscape,
  glyphPins,
  glyphPreview,
  glyphThemeNames,
  glyphThemes,
} from '@plotter/algorithms';
import { createDefaultState, type CanvasSettings } from '@plotter/core';
import { generateGCode } from '@plotter/gcode';
import { ensureGlyphscapePens, stampGlyph } from '../apps/web/src/components/GlyphscapePanel';
import { geometryPenKey } from '../apps/web/src/renderKeys';
import { Grid, routes } from '../packages/algorithms/src/glyphscape/layout';
import { stream } from '../packages/algorithms/src/glyphscape/drawing';

const paper: CanvasSettings = { preset: 'A5', orientation: 'portrait', widthMm: 148, heightMm: 210, marginMm: 10 };
const settings = algorithmDefaults(GLYPHSCAPE.id);
const passes = Array.from({ length: 8 }, (_, i) => `pass-${i + 1}`);
const noThemes = Object.fromEntries(glyphThemeNames.map((key) => [key, false]));

describe('Glyphscape', () => {
  it('registers the generative entry and reproduces a saved scene', () => {
    expect(ALGORITHMS).toContain(GLYPHSCAPE);
    expect(settings).toMatchObject({ city: true, industry: true, abstract: true, colourCount: 5 });
    const first = generateAlgorithm(GLYPHSCAPE.id, paper, settings, passes);
    const again = generateGlyphscape(paper, JSON.parse(JSON.stringify(settings)), passes);
    expect(first.paths).toEqual(again.paths);
    expect(first.paths.length).toBeGreaterThan(400);
    expect(new Set(first.paths.map((p) => p.passId))).toEqual(new Set(passes.slice(0, 5)));
    expect(first.paths.every((p) => p.preserveGaps && p.layerId === 'layer-1')).toBe(true);
    expect(first.paths.some((p) => p.channel === 'connector')).toBe(true);
    expect(first.paths.some((p) => p.channel === 'filler')).toBe(true);
    expect(new Set(first.paths.map((p) => p.id)).size).toBe(first.paths.length);
  });

  it('routes through each free grid cell once, including narrow corridors and turns', () => {
    const grid = new Grid(76, 51);
    grid.place(glyphThemes.city[0]!, 30, 17, 2, -1);
    const used = grid.filled;
    const visited = new Set<string>();
    for (const route of routes(grid, stream(104, 4), 52, 0.48)) {
      route.cells.forEach(([x, y], i) => {
        expect(grid.cell(x, y)).toBe(2);
        if (i) {
          const [px, py] = route.cells[i - 1]!;
          expect(Math.abs(px - x) + Math.abs(py - y)).toBe(1);
        }
        visited.add(x + ',' + y);
      });
    }
    expect(visited.size).toBe(grid.rows * grid.cols - used);
    expect(grid.filled).toBe(grid.rows * grid.cols);
  });

  it.each(glyphThemeNames)('renders the %s library as independent, pen-sized paths', (theme) => {
    const choices = glyphThemes[theme];
    for (const { name } of choices) {
      const paths = glyphPreview(name);
      expect(paths.length).toBeGreaterThan(1);
      expect(paths.every((p) => p.points.length >= 2 && p.points.every((pt) => Number.isFinite(pt.x + pt.y)))).toBe(true);
    }
    const single = generateGlyphscape(paper, { ...noThemes, [theme]: true, fill: 0, specks: 0 }, passes);
    expect(single.paths.length).toBeGreaterThan(20);
    expect(single.paths.every((p) => choices.some((g) => p.channel === 'glyph:' + g.name))).toBe(true);
  });

  it.each(['mixed', 'ribbon', 'pipes', 'wire', 'springs'])('keeps %s inside the safe area with broad pens', (style) => {
    const { paths } = generateGlyphscape(
      paper,
      { style, spacing: 3, tracks: 5, turns: 80, colourCount: 8 },
      passes,
      undefined,
      [0.4, 0.6]
    );
    expect(new Set(paths.map((p) => p.passId)).size).toBe(8);
    expect(paths.every((p) => p.points.every(({ x, y }) => x >= 10.3 && y >= 10.3 && x <= 137.7 && y <= 199.7))).toBe(true);
  });

  it('keeps glyphs fixed while rerouting and honours pins outside the active themes', () => {
    const state = createDefaultState('generative', paper);
    state.algorithmSettings = settings;
    const pinned = stampGlyph(state, { name: 'Clown', scale: 1.5 }, { x: 74, y: 105 });
    expect(glyphPins(pinned)).toEqual([{ name: 'Clown', x: 0.5, y: 0.5, scale: 1.5 }]);
    const a = generateGlyphscape(paper, pinned, passes);
    const b = generateGlyphscape(paper, { ...pinned, routeSeed: 335 }, passes);
    expect(a.paths.filter((p) => p.channel?.startsWith('glyph:'))).toEqual(
      b.paths.filter((p) => p.channel?.startsWith('glyph:'))
    );
    expect(a.paths.find((p) => p.channel === 'connector')?.points).not.toEqual(
      b.paths.find((p) => p.channel === 'connector')?.points
    );
    const only = generateGlyphscape(paper, { ...pinned, ...noThemes, fill: 0, specks: 0 }, passes);
    expect(only.paths.length).toBeGreaterThan(0);
    expect(only.paths.every((p) => p.channel === 'glyph:Clown')).toBe(true);
    const pts = only.paths.flatMap((p) => p.points);
    expect(pts.every((p) => Math.abs(p.x - 74) < 14 && Math.abs(p.y - 105) < 14)).toBe(true);
    expect(glyphPins({ pins: '{' })).toEqual([]);
  });

  it('uses the requested pens and retains machine calibration through split exports', () => {
    const state = createDefaultState('generative', paper);
    state.algorithmId = GLYPHSCAPE.id;
    state.pens[0]!.zDown = -2.5;
    const tools = ensureGlyphscapePens(state, 6);
    expect(state.passes).toHaveLength(2);
    expect(tools.pens[0]).toBe(state.pens[0]);
    expect(tools.pens[5]?.zDown).toBe(-2.5);
    const ids = tools.passes.map((p) => p.id);
    for (const colourCount of [1, 4, 6]) {
      const geometry = generateGlyphscape(paper, { colourCount }, ids);
      const docs = generateGCode('Glyphscape', geometry, tools.passes, tools.pens, state.gcode, paper, true);
      expect(docs.map((d) => d.passId)).toEqual(ids.slice(0, colourCount));
      expect(docs.every((d) => d.content.includes('G1 X') && !/NaN|Infinity/.test(d.content))).toBe(true);
    }
    const key = geometryPenKey(state);
    state.pens[0]!.widthMm = 0.6;
    expect(geometryPenKey(state)).not.toBe(key);
    expect(generateGlyphscape(paper, settings, []).paths).toEqual([]);
    expect(generateGlyphscape({ ...paper, marginMm: 90 }, settings, ids).paths).toEqual([]);
  });
});
