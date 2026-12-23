import { describe, expect, it } from 'vitest';
import { createDefaultState, type CanvasSettings, type IsometricSettings, type IsometricGlyph } from '@plotter/core';
import { generateIsometric, buildIsometricScene, isometricSettings } from '@plotter/algorithms';
import {
  CITYSCAPE_CATEGORY,
  CITYSCAPE_PALETTE,
  ISOMETRIC_STARTER_ASSETS,
} from '../apps/web/src/components/isometricStarterGlyphs';
import { geometryPenKey } from '../apps/web/src/renderKeys';
import { solidInk, sketchStroke } from '../packages/algorithms/src/isometricInk';
import { beachTurn } from '../packages/algorithms/src/isometricHarbour';
import { StreetArt } from '../packages/algorithms/src/isometricStreet';
import { moveIsometricTile } from '@plotter/algorithms';

const page: CanvasSettings = { preset: 'A4', orientation: 'landscape', widthMm: 297, heightMm: 210, marginMm: 10 };
const glyphs: IsometricGlyph[] = ISOMETRIC_STARTER_ASSETS.filter((g) => g.collectionId === CITYSCAPE_CATEGORY).map((g) => ({
  ...g,
  role: g.isometricRole!,
  paths: g.plotPaths!,
}));
const pens = CITYSCAPE_PALETTE.map((c) => c.colour);
const settings = isometricSettings({
  illustratedCity: true,
  cells: 9,
  density: 74,
  landscape: 'coast',
  fillMode: 'solid',
  sketchAmount: 70,
  colourPasses: Object.fromEntries(pens.map((c) => [c, c])),
});
function details(overrides: Partial<IsometricSettings> = {}) {
  const s = { ...settings, ...overrides };
  const scene = buildIsometricScene(page, s, glyphs);
  return { ...scene, plazas: scene.tiles.filter((t) => t.glyphId.startsWith('@')) };
}
describe('Illustrated Cityscape', () => {
  it('joins the sand and foam around both kinds of bend in every orientation', () => {
    const coast = details();
    expect(coast.corners.size).toBeGreaterThan(0);
    expect(details({ waterFeatures: false }).corners).toEqual(coast.corners);
    for (const id of coast.corners.keys()) expect(coast.extras.has(id)).toBe(false);
    for (const inside of [false, true])
      for (let rotation = 0; rotation < 4; rotation++) {
        const d = new StreetArt((u, v) => ({ x: (u - v) * 50, y: (u + v) * 50 }), 0, 0);
        beachTurn(d, rotation, inside);
        const ground = (x: number, y: number) => {
          for (let i = 0; i < rotation; i++) [x, y] = [-y, x];
          return { x: x - y, y: x + y };
        };
        const edge = inside ? 25 : -25;
        for (const [i, shore] of [-7, -4.8].entries()) {
          const points = d.paths[i + 1]!.points;
          expect(points[0]!.x).toBeCloseTo(ground(shore, edge).x);
          expect(points[0]!.y).toBeCloseTo(ground(shore, edge).y);
          expect(points.at(-1)!.x).toBeCloseTo(ground(edge, shore).x);
          expect(points.at(-1)!.y).toBeCloseTo(ground(edge, shore).y);
        }
      }
  });
  it('draws the six physical gel passes with no paths outside the safe area', () => {
    const { paths } = generateIsometric(page, settings, glyphs, pens, [0.3, 0.4, 0.4, 0.5, 0.5, 0.6]);
    expect(new Set(paths.map((path) => path.passId))).toEqual(new Set(pens));
    expect(
      paths.every(
        (p) => p.preserveGaps && p.points.every((q) => q.x >= 9.999 && q.y >= 9.999 && q.x <= 287.001 && q.y <= 200.001)
      )
    ).toBe(true);
    for (const label of ['street', 'vendor', 'lighthouse', 'kayak', 'tug', 'ferry', 'runabout', 'catboat'])
      expect(
        paths.some((p) => p.id.startsWith(label + '-')),
        label
      ).toBe(true);
    expect(paths.some((p) => p.id.includes('-solid-'))).toBe(true);
    expect(paths.some((p) => p.id.includes('-fill-'))).toBe(false);
  });

  it('keeps traffic off intersections, vendors off occupied lots, and the lighthouse by the shore', () => {
    const { tiles, byId, extras, plazas } = details({ traffic: 100, pedestrians: 0 });
    for (const tile of tiles) {
      const glyph = byId.get(tile.glyphId);
      const name = extras.get(tile.id)?.name;
      if (name === 'street') expect(glyph?.role).toBe('road-straight');
      if (name === 'lighthouse') expect(glyph?.terrain).toBe('shore');
      if (['catboat', 'tug', 'runabout', 'kayak', 'ferry'].includes(name ?? '')) expect(glyph?.terrain).toBe('water');
    }
    expect(plazas.length).toBeGreaterThan(0);
    expect(plazas.every((t) => !tiles.some((other) => other !== t && other.u === t.u && other.v === t.v))).toBe(true);
    const cart = plazas.find((t) => t.glyphId.startsWith('@vendor/'))!;
    const moved = moveIsometricTile(tiles, cart.id, 0, 0);
    const edited = details({ tiles: JSON.parse(JSON.stringify(moved)) });
    const stall = edited.plazas.find((t) => t.id === cart.id)!;
    expect(stall).toMatchObject({ u: 0, v: 0 });
    expect(edited.tilePaths(stall).length).toBeGreaterThan(10);
    expect(details({ tiles: tiles.filter((t) => t.id !== cart.id) }).plazas.length).toBe(plazas.length - 1);
    expect(details({ waterFeatures: false, traffic: 0, pedestrians: 0, vendors: false }).extras.size).toBe(0);
  });

  it('shuffles details independently of buildings, respects small lakes and restores from saved settings', () => {
    const original = details(),
      changed = details({ detailSeed: 211 });
    expect(changed.tiles.filter((t) => !t.glyphId.startsWith('@'))).toEqual(
      original.tiles.filter((t) => !t.glyphId.startsWith('@'))
    );
    expect([...changed.extras.keys()]).not.toEqual([...original.extras.keys()]);
    expect(details(JSON.parse(JSON.stringify(settings))).extras).toEqual(original.extras);
    const lake = details({ landscape: 'lake', harbourActivity: 100, waterCoverage: 65 });
    const names = [...lake.extras.values()].map((extra) => extra.name);
    expect(names).toContain('kayak');
    expect(names).not.toContain('tug');
    expect(names).not.toContain('ferry');
    expect(details({ illustratedCity: false }).extras.size).toBe(0);
  });

  it('grows the meadow on exposed land without adding ink on roads or in the sea', () => {
    const s = { ...settings, groundSurface: 'meadow' as const, cells: 7 };
    const { tiles, byId } = buildIsometricScene(page, s, glyphs);
    const blocked = new Set(
      tiles
        .filter((t) => t.roadMask || ['shore', 'water', 'feature'].includes(byId.get(t.glyphId)?.terrain ?? ''))
        .map((t) => t.u + ':' + t.v)
    );
    const sprigs = (grassCoverage: number) =>
      generateIsometric(page, { ...s, grassCoverage }, glyphs, pens).paths.filter((p) => p.id.startsWith('sprig-'));
    expect(sprigs(0)).toHaveLength(0);
    const scattered = sprigs(35),
      lush = sprigs(100);
    expect(scattered.length).toBeGreaterThan(0);
    expect(lush.length).toBeGreaterThan(scattered.length);
    expect(
      lush.every((p) => p.passId === '#7d9e86' && p.layerId === 'iso-terrain' && !blocked.has(p.id.split('-')[1]!))
    ).toBe(true);
    const existing = new Set(lush.map((p) => JSON.stringify(p.points)));
    expect(scattered.every((p) => existing.has(JSON.stringify(p.points)))).toBe(true);
  });

  it.each(['antiquity', 'medieval', 'cyberpunk', 'cyberpunk-gel'])(
    'uses only the six native inks for %s details',
    (pack) => {
      const library = ISOMETRIC_STARTER_ASSETS.filter((g) => g.collectionId === 'iso-' + pack).map((g) => ({
        ...g,
        role: g.isometricRole!,
        paths: g.plotPaths!,
      }));
      const ids = [
        ...new Set(
          library
            .flatMap((g) => g.paths.flatMap((p) => [p.stroke, ...(p.paper ? [] : [p.fill])]))
            .filter((v): v is string => !!v?.startsWith('#'))
        ),
      ];
      const { paths } = generateIsometric(
        page,
        {
          ...settings,
          traffic: 100,
          groundSurface: 'meadow',
          grassCoverage: 90,
          colourPasses: Object.fromEntries(ids.map((id) => [id, id])),
          fillMode: pack === 'cyberpunk-gel' ? 'outline' : 'solid',
        },
        library,
        ['fallback', ...ids]
      );
      expect(new Set(paths.map((p) => p.passId))).toEqual(new Set(ids));
      for (const label of ['street', 'sprig', 'vendor'])
        expect(
          paths.some((p) => p.id.startsWith(label + '-')),
          label
        ).toBe(true);
    }
  );

  it('sketches coincident joins identically and bows long straight edges', () => {
    const draw = sketchStroke(80, 172);
    const p = { x: 40, y: 40 },
      q = { x: 80, y: 40 };
    const edge = draw([p, q], false);
    expect(edge.length).toBeGreaterThan(5);
    expect(draw([q, p], false)[0]).toEqual(edge.at(-1));
    expect(Math.max(...edge.map((v) => v.y)) - Math.min(...edge.map((v) => v.y))).toBeGreaterThan(0.1);
  });

  it('uses the assigned nib, leaves cutouts unpainted and keeps concave runs apart', () => {
    const state = createDefaultState('isometric', page);
    state.isometric!.fillMode = 'solid';
    const key = geometryPenKey(state);
    state.pens[0]!.widthMm = 0.6;
    expect(geometryPenKey(state)).not.toEqual(key);
    const face = {
      id: 'wall',
      fill: '#112233',
      stroke: 'none',
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 12, y: 0 },
        { x: 12, y: 6 },
        { x: 0, y: 6 },
      ],
    };
    const fine = solidInk(face, 0.3),
      broad = solidInk(face, 0.6);
    expect(broad).toHaveLength(1);
    expect(fine[0]!.length).toBeGreaterThan(broad[0]!.length);
    const concave = {
      ...face,
      points: [...face.points.slice(0, 3), { x: 7, y: 6 }, { x: 7, y: 3 }, { x: 4, y: 3 }, { x: 4, y: 6 }, { x: 0, y: 6 }],
    };
    expect(solidInk(concave, 0.5).every(([a, b]) => a!.y <= 3 || a!.x >= 7 || b!.x <= 4)).toBe(true);
    const wall: IsometricGlyph = {
      name: 'wall',
      id: 'wall',
      role: 'building',
      paths: [face, { ...face, id: 'cutout', paper: true }],
    };
    const hidden = generateIsometric(page, { algorithm: 'ordered', cells: 4, fillMode: 'solid' }, [wall]);
    expect(hidden.paths).toEqual([]);
  });
});
