import type { CanvasSettings, IsometricGlyph, IsometricSettings, IsometricTile, SourcePath } from '@plotter/core';
import { beach, beachTurn, boats, gulls, lighthouse, ripples } from './isometricHarbour';
import { blue, detailHash, person, plaza, type Project, shade, StreetArt, streets } from './isometricStreet';
import { bazaar, drone, edition, nightMarket, oldStreet, portBeacon, themed } from './isometricCollections';

type Scene = { tiles: IsometricTile[]; byId: Map<string, IsometricGlyph>; project: Project };
type Decoration = { name: string; paths: SourcePath[] };

// Infer the outside bends from actual, rotated tile edges. This also works
// when a saved layout is edited by hand or the water features are disabled.
export function beachCorners({ tiles, byId }: Pick<Scene, 'tiles' | 'byId'>) {
  const shores = new Map<string, number>();
  const corners = new Map<string, number[]>();
  for (const t of tiles) {
    const g = byId.get(t.glyphId);
    if (g?.terrain !== 'shore' || edition(t.glyphId) !== 'city') continue;
    const m = g.shoreMask ?? 4;
    shores.set(t.u + ':' + t.v, ((m << t.rotation) | (m >> (4 - t.rotation))) & 15);
  }
  for (const t of tiles) {
    const terrain = byId.get(t.glyphId)?.terrain;
    if (edition(t.glyphId) !== 'city' || (terrain !== 'water' && terrain !== 'feature')) continue;
    const bends: number[] = [];
    let a = -1,
      b = -1;
    for (let i = 0; i < 4; i++) {
      const side = shores.get(t.u + a + ':' + t.v) ?? 0;
      const end = shores.get(t.u + ':' + (t.v + b)) ?? 0;
      if (side & (b < 0 ? 8 : 2) && end & (a < 0 ? 4 : 1)) bends.push(i);
      [a, b] = [-b, a];
    }
    if (bends.length) corners.set(t.id, bends);
  }
  return corners;
}

// A generated stall is an editable terrain tile. Its ID records the originating
// collection so moving or duplicating it never needs to change the glyph library.
export function plazaArt(s: IsometricSettings, project: Project, t: IsometricTile) {
  const [kind, source] = t.glyphId.split('/');
  if ((kind !== '@vendor' && kind !== '@plaza') || !source) return;
  const style = edition(source);
  if (!style) return;
  const vendor = kind === '@vendor';
  const variant = detailHash(t.u, t.v, s.detailSeed);
  const d = new StreetArt(project, t.u, t.v, t.rotation % 2 === 1);
  if (vendor && (style === 'antiquity' || style === 'medieval')) bazaar(d, style === 'antiquity');
  else if (vendor && style !== 'city') nightMarket(d);
  else plaza(d, s, variant, vendor);
  return themed(style, d.paths);
}

// Decorative items share their host tile's depth. Empty lots are used only in
// generated layouts, so deleting a tile never makes a vendor appear in its place.
export function cityDetails(s: IsometricSettings, canvas: CanvasSettings, scene: Scene) {
  const { tiles, byId, project } = scene;
  const extras = new Map<string, Decoration>();
  const plazas: IsometricTile[] = [];
  const corners = s.illustratedCity ? beachCorners(scene) : new Map<string, number[]>();
  if (!s.illustratedCity) return { extras, plazas, corners };
  const water: IsometricTile[] = [],
    banks: IsometricTile[] = [];
  const lots = new Map<string, IsometricTile>();
  const district = new Map<string, string>();
  const occupied = new Set(tiles.map((t) => t.u + ':' + t.v));
  const hash = (t: IsometricTile) => detailHash(t.u, t.v, s.detailSeed);
  const rank = (a: IsometricTile, b: IsometricTile) => hash(a) - hash(b);
  const visible = (u: number, v: number) => {
    if (s.fit === 'square') return u >= 0 && v >= 0 && u < s.cells && v < s.cells;
    const p = project(u, v);
    return (
      p.x >= canvas.marginMm &&
      p.y >= canvas.marginMm &&
      p.x <= canvas.widthMm - canvas.marginMm &&
      p.y <= canvas.heightMm - canvas.marginMm
    );
  };
  for (const t of tiles) {
    const glyph = byId.get(t.glyphId);
    const style = edition(t.glyphId);
    if (!style || !glyph) continue;
    const { u, v } = t;
    if (glyph.role.startsWith('road-')) {
      const straight = glyph.role === 'road-straight';
      const d = new StreetArt(project, u, v, t.rotation % 2 === 1);
      const variant = hash(t);
      const moving = straight && variant % 100 < s.traffic;
      const walking = (variant >>> 8) % 100 < s.pedestrians;
      if (straight || glyph.role === 'road-end') {
        if (style === 'city') streets(d, s, variant, straight, !!glyph.treeLined);
        else if (style === 'antiquity' || style === 'medieval')
          oldStreet(d, style === 'antiquity', moving, walking, variant);
        else {
          if (moving && variant % 3 === 0) drone(d);
          if (walking) person(d, 0, 18, variant);
        }
      }
      if (d.paths.length) extras.set(t.id, { name: 'street', paths: themed(style, d.paths) });
      if (!s.tiles && straight)
        for (const offset of [-1, 1]) {
          const x = u + (t.rotation % 2 ? offset : 0),
            y = v + (t.rotation % 2 ? 0 : offset);
          const id = x + ':' + y;
          if (!occupied.has(id) && visible(x, y)) {
            lots.set(id, { u: x, v: y, id, glyphId: '', rotation: 0 });
            district.set(id, t.glyphId);
          }
        }
    }
    if (!s.waterFeatures || !visible(u, v)) continue;
    if (style !== 'city') {
      if (glyph.terrain === 'shore' && (glyph.shoreMask === 4 || glyph.shoreMask === 1) && glyph.id.includes('-shore-'))
        banks.push(t);
      continue;
    }
    if (glyph.terrain === 'water' && !corners.has(t.id)) water.push(t);
    if (glyph.terrain === 'shore' && glyph.shoreMask === 4 && !glyph.id.endsWith('-dock')) banks.push(t);
  }
  const open = [...lots.values()].sort(rank);
  const stands = s.vendors ? Math.ceil(open.length / 4) : 0;
  for (const [i, t] of open.entries()) {
    const vendor = i < stands;
    if (!vendor && hash(t) % 100 >= s.pedestrians) continue;
    plazas.push({
      ...t,
      glyphId: (vendor ? '@vendor/' : '@plaza/') + district.get(t.id),
      rotation: hash(t) % 2 === 0 ? 1 : 0,
    });
  }

  // Keep a clear approach to the beacon. On small lakes prefer shallow craft.
  const lights: IsometricTile[] = [];
  for (const bank of banks.sort(rank)) {
    if (lights.some((t) => Math.hypot(t.u - bank.u, t.v - bank.v) < 9)) continue;
    const d = new StreetArt(project, bank.u, bank.v);
    const style = edition(bank.glyphId)!;
    if (style === 'city') lighthouse(d);
    else portBeacon(d, style);
    extras.set(bank.id, { name: 'lighthouse', paths: themed(style, d.paths) });
    lights.push(bank);
    if (lights.length >= Math.ceil(banks.length / 16)) break;
  }
  const fleet =
    s.landscape === 'lake'
      ? (['kayak', 'catboat', 'runabout'] as const)
      : (['catboat', 'ferry', 'tug', 'runabout', 'kayak'] as const);
  const count = Math.ceil((water.length * s.harbourActivity) / 100);
  let launched = 0;
  for (const t of water.sort(rank)) {
    const d = new StreetArt(project, t.u, t.v, hash(t) % 2 === 0);
    if (launched < count && (water.length === 1 || !lights.some((b) => Math.abs(b.u - t.u) + Math.abs(b.v - t.v) <= 1))) {
      const name = fleet[launched % fleet.length]!;
      boats[name](d);
      extras.set(t.id, { name, paths: d.paths });
      launched++;
    } else if (hash(t) % 9 === 0) {
      gulls(d);
      extras.set(t.id, { name: 'gulls', paths: d.paths });
    }
  }
  return { extras, plazas, corners };
}

export function illustrateTile(
  s: IsometricSettings,
  project: Project,
  tile: IsometricTile,
  glyph: IsometricGlyph,
  paths: SourcePath[],
  corners: number[] = []
) {
  const style = edition(glyph.id);
  if (!style) return paths;
  if (style !== 'city') {
    if (glyph.terrain && glyph.terrain !== 'park' && paths[0]?.closed) {
      const d = new StreetArt(project, tile.u, tile.v);
      ripples(d, detailHash(tile.u, tile.v, s.detailSeed), s.landscape === 'lake');
      const firstFace = paths.findIndex((p, i) => i > 0 && p.closed);
      return [
        { ...paths[0], paper: true, stroke: 'none' },
        ...themed(style, d.paths),
        ...(firstFace > 0 ? paths.slice(firstFace) : []),
      ];
    }
    if (glyph.role.startsWith('road-')) {
      // Keep the kerbs and individual cobblestones, leave the roadbed clear.
      return paths.map((p) => (p.closed && p.points.length >= 10 && p.points.length <= 16 ? { ...p, paper: true } : p));
    }
    return paths;
  }
  if (glyph.terrain && glyph.terrain !== 'park' && paths[0]?.fill === blue) {
    const d = new StreetArt(project, tile.u, tile.v);
    ripples(d, detailHash(tile.u, tile.v, s.detailSeed), s.landscape === 'lake');
    if (glyph.id === 'cityscape-water-corner') {
      beachTurn(d, tile.rotation, true);
      return [{ ...paths[0], paper: true }, ...d.paths];
    }
    for (const rotation of corners) beachTurn(d, rotation, false);
    if (glyph.id === 'cityscape-water-beach' || glyph.id === 'cityscape-water-lake-bank') {
      beach(d, tile.rotation, detailHash(tile.u, tile.v, 21), s.landscape === 'lake');
      return [{ ...paths[0], paper: true }, ...d.paths];
    }
    // Keep the water mask and replace the original knockouts with actual ink.
    let start = 1;
    while (paths[start]?.paper && paths[start]?.stroke === 'none') start++;
    return [{ ...paths[0], paper: true }, ...d.paths, ...paths.slice(start)];
  }
  if (glyph.role.startsWith('road-')) {
    // A pale paper road with inked zebra stripes and lane markings.
    return paths.flatMap((path) => {
      if (path.fill === shade && path.stroke === 'none') return [{ ...path, paper: true }];
      if (path.paper && path.stroke === 'none' && path.points.length === 4) {
        if (glyph.treeLined && path === paths[0]) return [path];
        return glyph.id.includes('crossing') ? [{ ...path, fill: shade, paper: false }] : [];
      }
      if (glyph.treeLined && path.stroke === shade && !path.closed) return [];
      return [path];
    });
  }
  return paths;
}
