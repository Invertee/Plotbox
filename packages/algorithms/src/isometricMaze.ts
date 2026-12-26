import type { CanvasSettings, PlotGeometry, PlotPath } from '@plotter/core';
import { clipLine, drawableBounds } from '@plotter/geometry';
import type { AlgorithmDefinition } from './index';
import { mixMazeVertex, visibleMazeStrokes, type MazeStroke, type MazeVertex } from './mazeProjection';
import { drawMazeBlocks } from './mazeBlocks';
import { stitchPaths } from './stitchPaths';
import { drawVictorianLondon } from './victorianLondon';

type Settings = Record<string, number | string | boolean>;
export const COURTYARD_CITY = {
  blockStyle: 'arcade', columns: 18, rows: 18, blockWidth: 80, courtyard: 30, levels: 4, loops: 5,
  towerDensity: 5, monuments: true, monumentStyle: 'belfry', monumentDensity: 25, shading: true, elevation: 30,
};

export const VICTORIAN_LONDON = {
  blockStyle: 'victorian', columns: 8, rows: 8, elevation: 42, rotation: 41,
  branching: 45, loops: 10, showEndpoints: false, industry: 22, gasLamps: 70, night: 90,
};

const london = { key: 'blockStyle', value: 'victorian' };

export const ISOMETRIC_MAZE: AlgorithmDefinition = {
  id: 'generative.isometric-maze', name: 'Isometric 3D maze', group: 'generative', worker: true,
  controls: [
    { key: 'seed', label: 'Map seed', type: 'number', min: 1, max: 999999, step: 1, default: 41872 },
    { key: 'fillPage', label: 'Fill page to safe margins', type: 'boolean', default: false },
    { key: 'fillZoom', label: 'Page zoom', type: 'range', min: 80, max: 160, step: 5, unit: '%', default: 100,
      visibleWhen: { key: 'fillPage', value: true } },
    { key: 'blockStyle', label: 'Block style', type: 'select', default: 'classic', options: [
      { value: 'classic', label: 'Classic terraces' }, { value: 'arcade', label: 'Arched galleries' },
      { value: 'citadel', label: 'Citadel walls' }, { value: 'slabs', label: 'Stacked slabs' },
      { value: 'mixed', label: 'Mixed districts' },
      { value: 'victorian', label: 'Victorian London' },
    ] },
    { key: 'buildingInks', label: 'Building colours', type: 'select', default: 'mono', visibleWhen: london, options: [
      { value: 'mono', label: 'Monochrome' }, { value: 'brick', label: 'Brick accents' },
      { value: 'both', label: 'Brick and lamplight' },
    ] },
    { key: 'industry', label: 'Factories', type: 'range', min: 0, max: 75, step: 1, unit: '%', default: 22, visibleWhen: london },
    { key: 'gasLamps', label: 'Street lamps', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 70, visibleWhen: london },
    { key: 'night', label: 'Night shadows', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 80, visibleWhen: london },
    { key: 'walkers', label: 'Night walkers', type: 'boolean', default: true, visibleWhen: london },
    { key: 'railway', label: 'Railway', type: 'select', default: 'station', visibleWhen: london, options: [
      { value: 'station', label: 'Viaduct and passenger train' }, { value: 'arches', label: 'Viaduct only' },
      { value: 'none', label: 'No railway' },
    ] },
    { key: 'columns', label: 'Columns', type: 'range', min: 4, max: 24, step: 1, default: 10 },
    { key: 'rows', label: 'Rows', type: 'range', min: 4, max: 24, step: 1, default: 10 },
    { key: 'courtyard', label: 'Central courtyard', type: 'range', min: 0, max: 60, step: 5, unit: '%', default: 0 },
    { key: 'blockWidth', label: 'Block width', type: 'range', min: 75, max: 125, step: 5, unit: '%', default: 100 },
    { key: 'branching', label: 'Branching', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 35 },
    { key: 'loops', label: 'Extra connections', type: 'range', min: 0, max: 40, step: 5, unit: '%', default: 0 },
    { key: 'levels', label: 'Terrace levels', type: 'range', min: 0, max: 8, step: 1, default: 4 },
    { key: 'heightScale', label: 'Height exaggeration', type: 'range', min: 0.3, max: 2, step: 0.1, default: 1 },
    { key: 'towers', label: 'Add towers', type: 'boolean', default: true },
    { key: 'towerDensity', label: 'Tower frequency', type: 'range', min: 0, max: 30, step: 1, unit: '%', default: 9, visibleWhen: { key: 'towers', value: true } },
    { key: 'towerHeight', label: 'Tower extra levels', type: 'range', min: 1, max: 6, step: 1, default: 3, visibleWhen: { key: 'towers', value: true } },
    { key: 'monuments', label: 'Dead-end monuments', type: 'boolean', default: true },
    { key: 'monumentDensity', label: 'Monument frequency', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 75, visibleWhen: { key: 'monuments', value: true } },
    { key: 'monumentStyle', label: 'Monument style', type: 'select', default: 'mixed', options: [
      { value: 'mixed', label: 'Mixed landmarks' }, { value: 'obelisk', label: 'Obelisks' }, { value: 'pyramid', label: 'Stepped pyramids' },
      { value: 'belfry', label: 'Bell towers' },
    ], visibleWhen: { key: 'monuments', value: true } },
    { key: 'rotation', label: 'View rotation', type: 'range', min: 0, max: 360, step: 1, unit: '°', default: 45 },
    { key: 'elevation', label: 'Viewing elevation', type: 'range', min: 15, max: 90, step: 1, unit: '°', default: 35 },
    { key: 'shading', label: 'Hatch building sides', type: 'boolean', default: false },
    { key: 'showEndpoints', label: 'Mark start and exit', type: 'boolean', default: true },
    { key: 'showSolution', label: 'Show solution route', type: 'boolean', default: false },
  ],
};

function number(s: Settings, key: string): number {
  const control = ISOMETRIC_MAZE.controls.find(c => c.key === key)!;
  const value = Number(s[key] ?? control.default);
  return Math.max(control.min!, Math.min(control.max!, Number.isFinite(value) ? value : Number(control.default)));
}
const enabled = (s: Settings, key: string) => (s[key] ?? ISOMETRIC_MAZE.controls.find(c => c.key === key)!.default) === true;
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let v = Math.imul(state ^ (state >>> 15), state | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

export interface MazeCell {
  id: number; column: number; row: number; level: number; tower: boolean;
  monument?: 'obelisk' | 'pyramid' | 'belfry'; neighbours: number[];
}
export interface IsometricMazeLayout {
  columns: number; rows: number; cells: MazeCell[]; start: number; exit: number; solution: number[];
}

/** A spanning tree gives every terrace a route; optional extra edges create loops. */
export function buildIsometricMaze(settings: Settings = {}): IsometricMazeLayout {
  return mazeLayout(settings, 0);
}

function mazeLayout(settings: Settings, padding: number): IsometricMazeLayout {
  const columns = Math.round(number(settings, 'columns')), rows = Math.round(number(settings, 'rows'));
  const seed = Math.round(number(settings, 'seed')), rng = random(seed);
  // Remove the courtyard before carving passages, so no route is cut in half.
  // Dense cell IDs still index the solution and neighbours on a hollow map.
  const courtyard = number(settings, 'courtyard') / 100;
  const opening = (size: number) => courtyard ? Math.max(1, Math.min(size - 2, Math.round(size * courtyard))) : 0;
  const w = opening(columns), h = opening(rows);
  const left = Math.floor((columns - w) / 2), top = Math.floor((rows - h) / 2);
  const cells: MazeCell[] = [], grid = new Map<number, number>();
  const key = (x: number, y: number) => y * (columns + padding * 2) + x;
  const add = (column: number, row: number) => {
    const id = cells.length;
    grid.set(key(column, row), id);
    cells.push({ id, column, row, level: 0, tower: false, neighbours: [] });
  };
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    if (column >= left && column < left + w && row >= top && row < top + h) continue;
    add(column, row);
  }
  const start = grid.get(key(0, rows - 1))!, exit = columns - 1;
  const adjacent = (cell: MazeCell) => [[1, 0], [0, 1], [-1, 0], [0, -1]].flatMap(([dx, dy]) => {
    const x = cell.column + dx!, y = cell.row + dy!;
    const id = x >= -padding && x < columns + padding ? grid.get(key(x, y)) : undefined;
    return id === undefined ? [] : [id];
  });
  const connect = (a: number, b: number) => { cells[a]!.neighbours.push(b); cells[b]!.neighbours.push(a); };
  const visited = new Set([start]), active = [start], branching = number(settings, 'branching') / 100;
  const loops = number(settings, 'loops') / 100;
  const grow = (first: number) => {
    while (active.length) {
      const index = rng() < branching ? Math.floor(rng() * active.length) : active.length - 1;
      const id = active[index]!, neighbours = adjacent(cells[id]!).filter(n => !visited.has(n));
      if (!neighbours.length) { active.splice(index, 1); continue; }
      const next = neighbours[Math.floor(rng() * neighbours.length)]!;
      connect(id, next); visited.add(next); active.push(next);
    }
    // Consume one random draw per potential edge so raising the loop control only adds links.
    for (let i = first; i < cells.length; i++) {
      const cell = cells[i]!;
      for (const next of adjacent(cell).filter(n => n > cell.id && !cell.neighbours.includes(n))) {
        if (rng() < loops) connect(cell.id, next);
      }
    }
  };
  grow(0);
  const coreSize = cells.length;
  if (padding) {
    // Keep the original graph and IDs. Grow out from the perimeter once so
    // changing the crop or camera never reshuffles the streets in view.
    for (let y = -padding; y < rows + padding; y++) for (let x = -padding; x < columns + padding; x++) {
      if (x < 0 || y < 0 || x >= columns || y >= rows) add(x, y);
    }
    // Seed several outward links before carving, even at zero branching.
    for (let i = 0; i < coreSize; i++) {
      if (cells[i]!.neighbours.length === 1) continue; // Keep dead ends and their landmarks.
      for (const next of adjacent(cells[i]!)) if (next >= coreSize && (!active.length || rng() < 0.55)) {
        connect(i, next); visited.add(next); active.push(next);
      }
    }
    grow(coreSize);
  }
  const heightRng = random(seed ^ 0x7a4c913b), phaseX = heightRng() * 6.28, phaseY = heightRng() * 6.28;
  const levels = Math.round(number(settings, 'levels'));
  for (const cell of cells) {
    const height = 0.5 + 0.26 * Math.sin(cell.column * 0.73 + phaseX) + 0.24 * Math.cos(cell.row * 0.67 + phaseY);
    cell.level = Math.round(height * levels);
  }
  const detailRng = random(seed ^ 0x39ce7221);
  for (const cell of cells) {
    const towerRoll = detailRng(), monumentRoll = detailRng(), styleRoll = detailRng();
    if (cell.id === start || cell.id === exit) continue;
    cell.tower = enabled(settings, 'towers') && towerRoll < number(settings, 'towerDensity') / 100
      && !adjacent(cell).some(n => cells[n]!.tower);
    if (cell.tower) cell.level += Math.round(number(settings, 'towerHeight'));
    if (enabled(settings, 'monuments') && cell.neighbours.length === 1 && monumentRoll < number(settings, 'monumentDensity') / 100) {
      const style = settings.monumentStyle;
      cell.monument = style === 'belfry' || style === 'obelisk' || style === 'pyramid' ? style : styleRoll < 0.5 ? 'obelisk' : 'pyramid';
    }
  }
  const parent = new Map<number, number>([[start, -1]]), queue = [start];
  for (let i = 0; i < queue.length && !parent.has(exit); i++) {
    for (const next of cells[queue[i]!]!.neighbours) if (next < coreSize && !parent.has(next)) { parent.set(next, queue[i]!); queue.push(next); }
  }
  const solution = [exit];
  while (solution[solution.length - 1] !== start) solution.push(parent.get(solution[solution.length - 1]!)!);
  solution.reverse();
  return { columns, rows, cells, start, exit, solution };
}

const point = (x: number, y: number, z: number): MazeVertex => ({ x, y, z });
const PITCH = 1.65;

export function generateIsometricMaze(canvas: CanvasSettings, settings: Settings = {}, passIds: string[] = []): PlotGeometry {
  const bounds = drawableBounds(canvas.widthMm, canvas.heightMm, canvas.marginMm);
  const availableX = bounds.maxX - bounds.minX, availableY = bounds.maxY - bounds.minY;
  if (!(availableX > 0 && availableY > 0)) return { generator: ISOMETRIC_MAZE.id, generatedAt: new Date().toISOString(), paths: [] };
  const fill = enabled(settings, 'fillPage');
  const padding = fill ? Math.ceil(1.5 * Math.max(number(settings, 'columns'), number(settings, 'rows'))) + 8 : 0;
  const layout = mazeLayout(settings, padding), heightScale = number(settings, 'heightScale');
  const style = settings.blockStyle;
  const victorian = style === 'victorian';
  const modular = style === 'arcade' || style === 'citadel' || style === 'slabs' || style === 'mixed' ? style : undefined;
  const classic = !victorian && !modular;
  const width = number(settings, 'blockWidth') / 100;
  const HALF = victorian ? PITCH / 2 - 0.1 : (classic ? 0.57 : 0.49) * width, BRIDGE_HALF = 0.24 * width;
  const faces: MazeVertex[][] = [], strokes: MazeStroke[] = [], edges = new Set<string>();
  const line = (a: MazeVertex, b: MazeVertex, channel = 'architecture') => {
    const key = [a, b].map(p => `${p.x.toFixed(6)},${p.y.toFixed(6)},${p.z.toFixed(6)}`).sort().join('|') + (victorian ? '' : channel);
    if (edges.has(key)) return;
    edges.add(key); strokes.push({ a, b, channel });
  };
  const face = (vertices: MazeVertex[], channel = 'architecture', outline = true) => {
    faces.push(vertices);
    if (outline) vertices.forEach((p, i) => line(p, vertices[(i + 1) % vertices.length]!, channel));
  };
  const box = (x0: number, y0: number, x1: number, y1: number, bottom: number, top: number, channel = 'architecture', hatch = false, stair = false) => {
    const a = point(x0, y0, top), b = point(x1, y0, top), c = point(x1, y1, top), d = point(x0, y1, top);
    const e = point(x0, y0, bottom), f = point(x1, y0, bottom), g = point(x1, y1, bottom), h = point(x0, y1, bottom);
    face([a, b, c, d], channel); face([e, f, b, a], channel, !stair); face([f, g, c, b], channel, !stair);
    face([g, h, d, c], channel, !stair); face([h, e, a, d], channel, !stair);
    if (hatch) {
      for (let x = x0 + 0.13; x < x1 - 0.03; x += 0.13) line(point(x, y1, bottom), point(x, y1, top), 'shading');
      for (let y = y0 + 0.13; y < y1 - 0.03; y += 0.13) line(point(x0, y, bottom), point(x0, y, top), 'shading');
    }
  };
  const roof = (level: number) => classic ? 0.48 + level * 0.32 * heightScale : 0.88 + level * 0.26 * heightScale;
  const centre = (cell: MazeCell) => point(cell.column * PITCH, cell.row * PITCH, victorian ? 0.005 : roof(cell.level));
  const yaw = number(settings, 'rotation') * Math.PI / 180, tilt = number(settings, 'elevation') * Math.PI / 180;
  const project = (p: MazeVertex): MazeVertex => {
    const u = p.x * Math.cos(yaw) - p.y * Math.sin(yaw), v = p.x * Math.sin(yaw) + p.y * Math.cos(yaw);
    return point(u, v * Math.sin(tilt) - p.z * Math.cos(tilt), v * Math.cos(tilt) + p.z * Math.sin(tilt));
  };
  const focus = point((layout.columns - 1) * PITCH / 2, (layout.rows - 1) * PITCH / 2, victorian ? 0.6 : roof(number(settings, 'levels') / 2));
  const target = project(focus);
  let fillScale = 0;
  let cells = layout.cells;
  if (fill) {
    // One projected grid square occupies pitch² sin(tilt). Keep the same
    // density in either paper orientation and leave room for the courtyard.
    const density = Math.sqrt(availableX * availableY / (layout.columns * layout.rows * Math.sin(tilt))) / PITCH;
    // Inverse project the page diagonal to keep even long, narrow sheets
    // inside the extended ground plane at every rotation.
    const radius = (padding - 1) * PITCH - focus.z / Math.tan(tilt);
    const minScale = Math.hypot(availableX, availableY / Math.sin(tilt)) / (2 * radius);
    fillScale = Math.max(minScale, density * number(settings, 'fillZoom') / 100);
    // Cull whole cells before constructing facades. Include the full reach
    // of connecting stairs and elevated roofs that can obscure the crop.
    const reach = PITCH * Math.SQRT2 * (victorian ? 1.5 : 1);
    const halfX = availableX / (2 * fillScale) + reach;
    const halfY = availableY / (2 * fillScale) + reach * Math.sin(tilt);
    cells = cells.filter(cell => {
      const ground = project(point(cell.column * PITCH, cell.row * PITCH, 0));
      if (Math.abs(ground.x - target.x) > halfX || ground.y < target.y - halfY) return false;
      const top = victorian ? 4 * Math.max(heightScale, 1) : Math.max(roof(cell.level) + (cell.monument ? 1.8 * heightScale : 0.3),
        ...cell.neighbours.map(id => roof(layout.cells[id]!.level)));
      return ground.y - top * Math.cos(tilt) <= target.y + halfY;
    });
  }
  const shading = enabled(settings, 'shading');
  const routes = new Map<string, MazeVertex[]>();
  if (style === 'victorian') {
    drawVictorianLondon(layout, cells, {
      pitch: PITCH, seed: number(settings, 'seed'), yaw, tilt, heightScale, width, centre, line, face, routes,
      industry: number(settings, 'industry') / 100, lamps: number(settings, 'gasLamps') / 100,
      night: number(settings, 'night') / 100, railway: String(settings.railway ?? 'station'), walkers: enabled(settings, 'walkers'),
      showSolution: enabled(settings, 'showSolution'), showEndpoints: enabled(settings, 'showEndpoints'),
      scale: fill ? fillScale : Math.min(availableX / ((layout.columns + layout.rows) * PITCH * 0.71),
        availableY / ((layout.columns + layout.rows) * PITCH * 0.71 * Math.sin(tilt) + 2)),
    });
  } else if (modular) drawMazeBlocks(layout, modular, { half: HALF, heightScale, shading, centre, line, face, box, routes }, cells);
  if (!fill) box(-HALF - 0.1, -HALF - 0.1, (layout.columns - 1) * PITCH + HALF + 0.1, (layout.rows - 1) * PITCH + HALF + 0.1, -0.2, 0, 'architecture', shading && !victorian);
  for (const cell of victorian ? [] : cells) {
    const { x, y, z } = centre(cell);
    if (classic) box(x - HALF, y - HALF, x + HALF, y + HALF, 0, z, 'architecture', shading);
    if (classic && cell.tower && !cell.monument) {
      // Inlaid roof rings leave a walkable rooftop and distinguish towers in plan view.
      for (const r of [0.22, 0.32, 0.42]) {
        const ring = [point(x - r, y - r, z), point(x + r, y - r, z), point(x + r, y + r, z), point(x - r, y + r, z)];
        ring.forEach((p, i) => line(p, ring[(i + 1) % ring.length]!, 'detail'));
      }
    }
    if (cell.monument) {
      box(x - 0.25, y - 0.25, x + 0.25, y + 0.25, z, z + 0.12 * heightScale, 'monuments');
      if (cell.monument === 'pyramid') {
        for (let tier = 0; tier < 4; tier++) {
          const r = 0.21 - tier * 0.045;
          box(x - r, y - r, x + r, y + r, z + (0.12 + tier * 0.11) * heightScale, z + (0.23 + tier * 0.11) * heightScale, 'monuments');
        }
      } else if (cell.monument === 'belfry') {
        const tower = (r: number, bottom: number, top: number) =>
          box(x - r, y - r, x + r, y + r, z + bottom * heightScale, z + top * heightScale, 'monuments');
        tower(0.19, 0.12, 0.9);
        tower(0.24, 0.9, 1.0);
        tower(0.17, 1.0, 1.34);
        tower(0.22, 1.34, 1.42);
        const top = z + 1.42 * heightScale;
        for (const side of [-1, 1]) {
          const at = (u: number, r: number, level: number) => point(x + u, y + side * r, z + level * heightScale);
          const segment = (a: MazeVertex, b: MazeVertex) => {
            line(a, b, 'monuments');
            const swap = (p: MazeVertex) => point(x + p.y - y, y + p.x - x, p.z);
            line(swap(a), swap(b), 'monuments');
          };
          for (const u of [-0.085, 0.085]) {
            segment(at(u, 0.19, 0.23), at(u, 0.19, 0.8));
            segment(at(u, 0.17, 1), at(u, 0.17, 1.19));
            segment(at(u, 0.17, 1.19), at(0, 0.17, 1.27));
          }
          const apex = point(x, y, top + 0.38 * heightScale);
          face([at(-0.22, 0.22, 1.42), at(0.22, 0.22, 1.42), apex], 'monuments');
          face([point(x + side * 0.22, y - 0.22, top), point(x + side * 0.22, y + 0.22, top), apex], 'monuments');
        }
      } else {
        const top = z + 0.7 * heightScale, r = 0.1;
        box(x - r, y - r, x + r, y + r, z + 0.12 * heightScale, top, 'monuments');
        const rim = [point(x - r, y - r, top), point(x + r, y - r, top), point(x + r, y + r, top), point(x - r, y + r, top)];
        rim.forEach((p, i) => face([p, rim[(i + 1) % 4]!, point(x, y, top + 0.2 * heightScale)], 'monuments'));
      }
    }
  }
  if (classic) for (const cell of cells) for (const next of cell.neighbours.filter(n => n > cell.id)) {
    const a = centre(cell), b = centre(layout.cells[next]!), dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    const from = point(a.x + dx * HALF, a.y + dy * HALF, a.z), to = point(b.x - dx * HALF, b.y - dy * HALF, b.z);
    const steps = Math.max(1, Math.ceil(Math.abs(b.z - a.z) / (0.09 * heightScale)));
    const route = [a, from];
    for (let i = 0; i < steps; i++) {
      const p = mixMazeVertex(from, to, i / steps), q = mixMazeVertex(from, to, (i + 1) / steps);
      const z = a.z + (b.z - a.z) * (i + (b.z > a.z ? 1 : 0)) / steps;
      box(p.x - (dy ? BRIDGE_HALF : 0), p.y - (dx ? BRIDGE_HALF : 0), q.x + (dy ? BRIDGE_HALF : 0), q.y + (dx ? BRIDGE_HALF : 0), 0, z, 'architecture', false, true);
      const riser = b.z > a.z ? p : q;
      for (const side of [-1, 1]) line(point(riser.x + dy * side * BRIDGE_HALF, riser.y + dx * side * BRIDGE_HALF, p.z), point(riser.x + dy * side * BRIDGE_HALF, riser.y + dx * side * BRIDGE_HALF, q.z));
      route.push({ ...p, z }, { ...q, z });
    }
    route.push(to, b); routes.set(`${cell.id},${next}`, route);
  }
  const markerRadius = victorian ? Math.min(0.36, 0.32 / width) : 0.36;
  if (enabled(settings, 'showEndpoints')) {
    // Single-stroke S and E sit on their terraces, with a surrounding ring.
    for (const id of [layout.start, layout.exit]) {
      const c = centre(layout.cells[id]!);
      const glyph = id === layout.start ? [[0.12, -0.18], [-0.12, -0.18], [-0.12, 0], [0.12, 0], [0.12, 0.18], [-0.12, 0.18]]
        : [[0.12, -0.18], [-0.12, -0.18], [-0.12, 0.18], [0.12, 0.18]];
      const at = (v: number[]) => point(c.x + v[0]!, c.y + v[1]!, c.z + 0.001);
      for (let i = 1; i < glyph.length; i++) line(at(glyph[i - 1]!), at(glyph[i]!), 'endpoints');
      if (id === layout.exit) line(at([-0.12, 0]), at([0.1, 0]), 'endpoints');
      for (let i = 0; i < 32; i++) {
        const angle = i * Math.PI / 16, next = (i + 1) * Math.PI / 16;
        line(at([Math.cos(angle) * markerRadius, Math.sin(angle) * markerRadius]), at([Math.cos(next) * markerRadius, Math.sin(next) * markerRadius]), 'endpoints');
      }
    }
  }
  const solution: MazeStroke[] = [];
  if (enabled(settings, 'showSolution')) {
    const clearance = victorian ? (enabled(settings, 'showEndpoints') ? (markerRadius + 0.04) / PITCH : 0) : 0.75;
    for (let i = 1; i < layout.solution.length; i++) {
      const a = layout.solution[i - 1]!, b = layout.solution[i]!;
      const route = routes.get(`${Math.min(a, b)},${Math.max(a, b)}`);
      if (!route) continue; // The entire link is outside the crop.
      for (let j = 1; j < route.length; j++) {
        let p = route[j - 1]!, q = route[j]!;
        // Leave the endpoint labels clear.
        if (j === 1 && (Math.min(a, b) === layout.start || Math.min(a, b) === layout.exit)) p = mixMazeVertex(p, q, clearance);
        if (j === route.length - 1 && (Math.max(a, b) === layout.start || Math.max(a, b) === layout.exit)) q = mixMazeVertex(p, q, 1 - clearance);
        solution.push({ a: { ...p, z: p.z + 0.003 }, b: { ...q, z: q.z + 0.003 }, channel: 'solution' });
      }
    }
  }
  let projectedFaces = faces.map(f => f.map(project));
  let projectedStrokes = [...strokes, ...solution].map(s => ({ ...s, a: project(s.a), b: project(s.b) }));
  let scale = fillScale, ox: number, oy: number;
  if (fill) {
    ox = canvas.widthMm / 2 - target.x * scale;
    oy = canvas.heightMm / 2 - target.y * scale;
    // Discard off-page geometry before the more expensive hidden-line pass.
    // Keep whole intersecting faces, including those with all vertices outside.
    const left = target.x - availableX / (2 * scale), right = target.x + availableX / (2 * scale);
    const top = target.y - availableY / (2 * scale), bottom = target.y + availableY / (2 * scale);
    projectedFaces = projectedFaces.filter(f => !f.every(p => p.x < left) && !f.every(p => p.x > right)
      && !f.every(p => p.y < top) && !f.every(p => p.y > bottom));
    projectedStrokes = projectedStrokes.filter(({ a, b }) => Math.max(a.x, b.x) >= left && Math.min(a.x, b.x) <= right
      && Math.max(a.y, b.y) >= top && Math.min(a.y, b.y) <= bottom);
  } else {
    const vertices = projectedFaces.flat();
    const minX = vertices.reduce((v, p) => Math.min(v, p.x), Infinity), maxX = vertices.reduce((v, p) => Math.max(v, p.x), -Infinity);
    const minY = vertices.reduce((v, p) => Math.min(v, p.y), Infinity), maxY = vertices.reduce((v, p) => Math.max(v, p.y), -Infinity);
    scale = Math.min(availableX / (maxX - minX), availableY / (maxY - minY)) * 0.98;
    ox = (canvas.widthMm - (maxX - minX) * scale) / 2 - minX * scale;
    oy = (canvas.heightMm - (maxY - minY) * scale) / 2 - minY * scale;
  }
  if (!Number.isFinite(scale) || scale <= 0) return { generator: ISOMETRIC_MAZE.id, generatedAt: new Date().toISOString(), paths: [] };
  const page = (p: MazeVertex) => ({ x: p.x * scale + ox, y: p.y * scale + oy });
  const primary = passIds[0] ?? 'pass-1', accent = passIds[1] ?? primary, routePass = passIds[2] ?? accent;
  const brick = passIds.includes('london-brick') ? 'london-brick' : accent;
  const light = passIds.includes('london-lamp') ? 'london-lamp' : passIds[2] ?? primary;
  const ink = (channel: string) => {
    if (victorian) {
      if (channel === 'brick' && (settings.buildingInks === 'brick' || settings.buildingInks === 'both')) return brick;
      if (channel === 'lamplight' && settings.buildingInks === 'both') return light;
      return primary;
    }
    return channel === 'solution' ? routePass : channel === 'monuments' || channel === 'endpoints' ? accent : primary;
  };
  const paths: PlotPath[] = [];
  for (const stroke of visibleMazeStrokes(projectedFaces, projectedStrokes)) {
    const a = page(stroke.a), b = page(stroke.b), length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 0.035) continue;
    const emit = (from: number, to: number) => {
      const start = { x: a.x + (b.x - a.x) * from, y: a.y + (b.y - a.y) * from };
      const end = { x: a.x + (b.x - a.x) * to, y: a.y + (b.y - a.y) * to };
      // Clip individual visible segments (including dashes) before stitching.
      // This leaves pen lifts where a line exits and re-enters the paper.
      const points = fill ? clipLine(start, end, bounds) : [start, end] as const;
      if (!points) return;
      if (fill) {
        if (Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) < 0.035) return;
        for (const p of points) {
          p.x = Math.max(bounds.minX, Math.min(bounds.maxX, p.x));
          p.y = Math.max(bounds.minY, Math.min(bounds.maxY, p.y));
        }
      }
      paths.push({
        id: `maze-${paths.length}`, layerId: 'layer-1', channel: stroke.channel,
        passId: ink(stroke.channel),
        preserveGaps: true, points: [points[0], points[1]],
      });
    };
    if (stroke.channel === 'solution') {
      for (let d = 0; d < length; d += 1.15) if (Math.min(0.55, length - d) > 0.035) emit(d / length, Math.min(length, d + 0.55) / length);
    } else emit(0, 1);
  }
  return { generator: ISOMETRIC_MAZE.id, paths: classic ? paths : stitchPaths(paths, 'maze-'), generatedAt: new Date().toISOString() };
}
