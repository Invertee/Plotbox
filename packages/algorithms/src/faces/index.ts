import type { CanvasSettings, PlotGeometry, PlotPath } from '@plotter/core';
import { drawableBounds } from '@plotter/geometry';
import type { AlgorithmDefinition, ControlDefinition } from '../index';
import { tileRandom } from '../tileRandom';
import { drawFace } from './drawFace';
import { faceInk } from './accents';
import { Pen } from './ink';
import { hair } from './hair';
import { hats } from './hats';
import { ears, chins } from './profile';
import { brows, eyes, frames } from './eyes';
import { noses, mouths, cheeks } from './expressions';

type Settings = Record<string, number | string | boolean>;
const parts = { hair, hat: hats, brows, eyes, glasses: frames, nose: noses, mouth: mouths, ears, chin: chins, cheeks };
type Part = keyof typeof parts;
export type FaceParts = {
  top: typeof hair[string];
  glasses?: typeof frames[string];
  cheeks?: typeof cheeks[string];
} & { [K in Exclude<Part, 'hair' | 'hat' | 'glasses' | 'cheeks'>]: (typeof parts)[K][string] };
type Selection = Record<Part, string>;
export type FaceEdit = Partial<Selection> & { seed?: number };
export interface FaceTile {
  id: string;
  column: number;
  row: number;
  centre: number;
  top: number;
  height: number;
  width: number;
  seed: number;
  pieces: Selection;
}
const pieceNames = Object.keys(parts) as Part[];

function piece(key: Part, label: string) {
  const options = Object.keys(parts[key]).map(value => ({ value, label: value }));
  return { key, label, type: 'select' as const, default: 'mix', options: [{ value: 'mix', label: 'Mix' }, ...options] };
}

export const FACE_PIECES = [
  piece('hair', 'Hair'), piece('hat', 'Hat'), piece('brows', 'Brows'), piece('eyes', 'Eyes'),
  piece('glasses', 'Frames'), piece('nose', 'Nose'), piece('mouth', 'Mouth'), piece('ears', 'Ears'), piece('chin', 'Chin'),
  piece('cheeks', 'Cheeks'),
] satisfies ControlDefinition[];

export function facePiecePreview(key: Part, name: string) {
  const pen = new Pen(1.8, 0.2);
  const draw = parts[key][name];
  if (!Object.hasOwn(parts[key], name) || !draw) return [];
  if (key === 'eyes' || key === 'brows' || key === 'glasses') {
    draw(pen.at(-22, 0, -1, 1), -0.4, true);
    draw(pen.at(22, 0), 0.4, false);
    if (key === 'glasses') pen.path(-5, -2).q(0, -8, 5, -2);
  } else draw(pen, 0, false);
  return pen.strokes.map(({ points, closed }) => ({ points, closed }));
}

const maxCount = 36;
export const FACE_INKS = [
  { id: 'face-red', name: 'Vermilion', color: '#ef382b' },
  { id: 'face-blue', name: 'Cobalt', color: '#145fea' },
  { id: 'face-yellow', name: 'Marigold', color: '#ffba00' },
  { id: 'face-outline', name: 'Black outlines', color: '#121214' },
];
export function faceAccents(settings: Settings) {
  return !!(settings.colourHats || settings.colourEyes || settings.colourAccessories);
}

export const FACE_GENERATOR: AlgorithmDefinition = {
  id: 'generative.face-generator', name: 'Face generator', group: 'generative', worker: true,
  controls: [
    { key: 'seed', label: 'Seed', type: 'number', min: 1, max: 999999, step: 1, default: 57821 },
    { key: 'columns', label: 'Columns', type: 'range', min: 1, max: maxCount, step: 1, default: 7 },
    { key: 'autoRows', label: 'Fit rows to paper', type: 'boolean', default: true },
    { key: 'rows', label: 'Rows', type: 'range', min: 1, max: maxCount, step: 1, default: 7, visibleWhen: { key: 'autoRows', value: false } },
    { key: 'spacing', label: 'Tile spacing', type: 'range', min: 0, max: 40, step: 1, unit: '%', default: 7 },
    { key: 'heightVariation', label: 'Height variation', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 75 },
    { key: 'exaggeration', label: 'Exaggeration', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 70 },
    { key: 'hatChance', label: 'Hats', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 35 },
    { key: 'glassesChance', label: 'Glasses', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 20 },
    { key: 'cheekChance', label: 'Cheek details', type: 'range', min: 0, max: 100, step: 5, unit: '%', default: 25 },
    { key: 'colourHats', label: 'Colour hats', type: 'boolean', default: false },
    { key: 'colourEyes', label: 'Colour eyes', type: 'boolean', default: false },
    { key: 'colourAccessories', label: 'Colour accessories', type: 'boolean', default: false },
    { key: 'colourMode', label: 'Pen passes', type: 'select', default: 'single', options: [
      { value: 'single', label: 'First pen' }, { value: 'faces', label: 'Cycle by face' },
      { value: 'columns', label: 'Cycle by column' }, { value: 'random', label: 'Random by face' },
    ] },
    ...FACE_PIECES,
  ],
};

function numeric(settings: Settings, key: string) {
  const control = FACE_GENERATOR.controls.find(item => item.key === key)!;
  const n = Number(settings[key] ?? control.default);
  return Math.max(control.min!, Math.min(control.max!, Math.round(Number.isFinite(n) ? n : Number(control.default))));
}

export function faceLayout(canvas: CanvasSettings, settings: Settings) {
  const columns = numeric(settings, 'columns');
  const spacing = numeric(settings, 'spacing') / 100;
  const bounds = drawableBounds(canvas.widthMm, canvas.heightMm, canvas.marginMm);
  const width = Math.max(0, bounds.maxX - bounds.minX), height = Math.max(0, bounds.maxY - bounds.minY);
  const pitch = width / columns;
  // A 100-unit face has room for ears, hats and line weight in a 140-unit cell.
  const idealHeight = pitch * (spacing + (1 - spacing) * 1.5);
  const automatic = settings.autoRows ?? (settings.rows === undefined);
  const rows = !automatic ? numeric(settings, 'rows')
    : Math.min(maxCount, Math.max(1, Math.round(height / idealHeight) || 1));
  const shortest = Math.min(pitch, height / rows);
  // Leave pen clearance between neighbouring silhouettes even at zero spacing.
  const gap = Math.min(0.65, shortest * 0.1) + shortest * spacing;
  const scale = Math.min((pitch - gap) / 140, (height / rows - gap) / 186);
  const faceHeight = Math.min(scale * 248, height / rows - gap);
  const rowGap = height / rows - faceHeight;
  return { columns, rows, pitch, scale, headWidthMm: scale * 100, faceHeight, rowGap };
}

// Balance each column independently so it ends at the same margin as its
// neighbours, even when the intervening chins fall at very different heights.
function heightWeights(seed: number, column: number, rows: number, spread: number) {
  if (rows === 1) return [1 - spread * tileRandom(seed, column, 0, 0)];
  const weights = Array.from({ length: rows }, (_, row) => 2 * tileRandom(seed, column, row, 0) - 1);
  const mean = weights.reduce((sum, n) => sum + n, 0) / rows;
  const peak = Math.max(0.65, ...weights.map(n => Math.abs(n - mean)));
  return weights.map(n => 1 + (n - mean) * spread / peak);
}

export function faceEdits(settings: Settings): Record<string, FaceEdit> {
  if (typeof settings.faceEdits !== 'string') return {};
  let parsed: unknown;
  try { parsed = JSON.parse(settings.faceEdits); } catch { return {}; }
  if (!parsed || typeof parsed !== 'object') return {};
  const edits: Record<string, FaceEdit> = {};
  for (const [id, raw] of Object.entries(parsed)) {
    if (!/^face-\d{1,2}-\d{1,2}$/.test(id) || !raw || typeof raw !== 'object') continue;
    const edit: FaceEdit = {};
    if (Number.isInteger(raw.seed) && raw.seed >= 1 && raw.seed <= 999999) edit.seed = raw.seed;
    for (const key of pieceNames) {
      const value = raw[key];
      if (typeof value !== 'string') continue;
      if (Object.hasOwn(parts[key], value) || (value === 'none' && (key === 'glasses' || key === 'cheeks'))) edit[key] = value;
    }
    if (Object.keys(edit).length) edits[id] = edit;
  }
  return edits;
}

function chooseParts(seed: number, settings: Settings) {
  // Advance each category even for hidden and overridden pieces so an edit
  // never changes the generated features of the following faces.
  const decks = pieceNames.map((key, index) => {
    const options = Object.keys(parts[key]);
    const fixed = options.indexOf(String(settings[key]));
    let deck: string[] = [];
    const previous: string[] = [];
    return (column: number, row: number, edit: FaceEdit) => {
      if (!deck.length) deck = [...options];
      const start = Math.floor(tileRandom(seed, column, row, 20 + index) * deck.length);
      let pick = start;
      while (deck[pick] === previous[column] || deck[pick] === previous[column - 1]) {
        pick = (pick + 1) % deck.length;
        if (pick === start) break;
      }
      const dealt = deck.splice(pick, 1)[0]!;
      previous[column] = dealt;
      if (edit[key]) return edit[key];
      if (fixed >= 0) return options[fixed]!;
      if (edit.seed) return options[Math.floor(tileRandom(edit.seed, column, row, 20 + index) * options.length)]!;
      return dealt;
    };
  });
  const hats = numeric(settings, 'hatChance') / 100;
  const glasses = numeric(settings, 'glassesChance') / 100;
  const cheeks = numeric(settings, 'cheekChance') / 100;
  return (column: number, row: number, edit: FaceEdit) => {
    const selected = Object.fromEntries(pieceNames.map((key, i) => [key, decks[i]!(column, row, edit)])) as Selection;
    const random = (salt: number) => tileRandom(edit.seed ?? seed, column, row, salt);
    const hat = !!edit.hat || (!edit.hair && random(1) < hats);
    selected[hat ? 'hair' : 'hat'] = 'none';
    if (!edit.glasses && random(2) >= glasses) selected.glasses = 'none';
    if (!edit.cheeks && random(36) >= cheeks) selected.cheeks = 'none';
    return selected;
  };
}

export function faceTiles(canvas: CanvasSettings, settings: Settings): FaceTile[] {
  const { columns, rows, pitch, scale, faceHeight, rowGap, headWidthMm } = faceLayout(canvas, settings);
  if (!(scale > 0) || !Number.isFinite(scale)) return [];
  const seed = numeric(settings, 'seed');
  const amount = columns * rows === 1 ? 0 : numeric(settings, 'heightVariation') / 100;
  const pick = chooseParts(seed, settings);
  const spread = amount * Math.min(0.32, 1 - 154 * scale / faceHeight);
  const weights = Array.from({ length: columns }, (_, col) => heightWeights(seed, col, rows, spread));
  const tops = weights.map(() => canvas.marginMm + rowGap / 2);
  const edits = faceEdits(settings);
  const tiles: FaceTile[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const id = `face-${column}-${row}`;
      const edit = edits[id] ?? {};
      const height = faceHeight * weights[column]![row]!;
      const centre = canvas.marginMm + (column + 0.5) * pitch;
      const top = tops[column]! + (rows === 1 ? (faceHeight - height) / 2 : 0);
      tiles.push({
        id, column, row, centre, top, height, width: headWidthMm,
        seed: edit.seed ?? seed, pieces: pick(column, row, edit),
      });
      tops[column] = top + height + rowGap;
    }
  }
  return tiles;
}

export function generateFaces(
  canvas: CanvasSettings, settings: Settings, passIds: string[],
  onProgress?: (value: number, stage: string) => void,
  penWidths: number[] = [],
): PlotGeometry {
  const paths: PlotPath[] = [];
  const fills: PlotPath[] = [];
  const accents = faceAccents(settings) && passIds.length > 1;
  const outline = passIds.indexOf('face-outline');
  const palette = outline < 0 ? passIds.slice(0, -1) : passIds.filter(id => id !== 'face-outline' && FACE_INKS.some(p => p.id === id));
  const tiles = faceTiles(canvas, settings);
  const exaggeration = numeric(settings, 'exaggeration') / 100;
  const seed = numeric(settings, 'seed');
  tiles.forEach(({ id, column, row, centre, top, height, width, seed: faceSeed, pieces }, index) => {
    const scale = width / 100;
    const pass = settings.colourMode === 'columns' ? column : settings.colourMode === 'faces' ? index
      : settings.colourMode === 'random' ? Math.floor(tileRandom(seed, column, row, 3) * passIds.length) : 0;
    const passIndex = accents ? (outline < 0 ? passIds.length - 1 : outline) : pass % Math.max(1, passIds.length);
    const passId = passIds[passIndex] ?? 'pass-1';
    const penWidth = penWidths[passIndex] ?? Number(settings.penWidthMm);
    const nib = Number.isFinite(penWidth) && penWidth > 0 ? penWidth : 0.3;
    const strokes = drawFace({
      top: hats[pieces.hat] ?? hair[pieces.hair]!, ears: ears[pieces.ears]!, chin: chins[pieces.chin]!,
      eyes: eyes[pieces.eyes]!, brows: brows[pieces.brows]!, glasses: frames[pieces.glasses],
      nose: noses[pieces.nose]!, mouth: mouths[pieces.mouth]!, cheeks: cheeks[pieces.cheeks],
    }, salt => tileRandom(faceSeed, column, row, salt), {
      height: height / scale, scale, nib: nib / scale, exaggeration,
      colourHat: accents && !!settings.colourHats && pieces.hat !== 'none',
    });
    const colour = Math.floor(tileRandom(faceSeed, column, row, 100) * palette.length);
    let line = 0;
    strokes.forEach((stroke, strokeIndex) => {
      const points = stroke.points.map(({ x, y }) => ({ x: centre + x * scale, y: top + y * scale }));
      const common = { layerId: 'layer-1', channel: id, preserveGaps: true };
      if (!stroke.fillOnly) paths.push({ ...common, id: `${id}-${line++}`, passId, closed: stroke.closed, points });
      const part = stroke.accent;
      if (!accents || !part || !palette.length) return;
      const offset = part === 'hat' ? 0 : part === 'eye' ? 1 : 2;
      if (![settings.colourHats, settings.colourEyes, settings.colourAccessories][offset]) return;
      const ink = palette[(colour + offset) % palette.length]!;
      const fillWidth = penWidths[passIds.indexOf(ink)] ?? 0.45;
      faceInk(stroke, points, width, fillWidth, pieces.glasses !== 'none').forEach((run, i) => {
        fills.push({ ...common, id: `${id}-${part}-${strokeIndex}-${i}`, passId: ink, points: run, closed: false });
      });
    });
    if (column === 0) onProgress?.(index / tiles.length, 'Drawing faces');
  });
  onProgress?.(1, 'Drawing faces');
  return { generator: FACE_GENERATOR.id, generatedAt: new Date().toISOString(), paths: fills.concat(paths) };
}
