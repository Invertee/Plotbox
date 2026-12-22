import type { CanvasSettings, PlotGeometry, Point } from '@plotter/core';
import { drawableBounds } from '@plotter/geometry';
import type { AlgorithmDefinition } from './index';
import futural from './futural.json';

export const DRAWLAND_FONT = { value: 'Futural', label: 'Drawland Futural' };

export const FONT_GROUPS = [
  { label: 'Cartography', options: [DRAWLAND_FONT] },
  { label: 'Card messages', options: [
    { value: 'EMSReadability', label: 'EMS Readability' },
    { value: 'EMSReadabilityItalic', label: 'EMS Readability Italic' },
    { value: 'EMSCasualHand', label: 'EMS Casual Hand' },
    { value: 'EMSDelight', label: 'EMS Delight' },
    { value: 'EMSPancakes', label: 'EMS Pancakes' },
    { value: 'EMSNeato', label: 'EMS Neato' },
    { value: 'EMSCapitol', label: 'EMS Capitol' },
    { value: 'EMSAllure', label: 'EMS Allure' },
    { value: 'EMSBird', label: 'EMS Bird' },
    { value: 'EMSLeague', label: 'EMS League' },
    { value: 'EMSNixish', label: 'EMS Nixish' },
    { value: 'HersheySans1', label: 'Hershey Sans 1-stroke' },
    { value: 'HersheyScript1', label: 'Hershey Script 1-stroke' },
  ] },
  { label: 'Card headings', options: [
    { value: 'EMSBirdSwashCaps', label: 'EMS Bird Swash Caps' },
    { value: 'EMSBrush', label: 'EMS Brush' },
    { value: 'EMSDecorousScript', label: 'EMS Decorous Script' },
    { value: 'EMSDelightSwashCaps', label: 'EMS Delight Swash Caps' },
    { value: 'EMSElfin', label: 'EMS Elfin' },
    { value: 'EMSHerculean', label: 'EMS Herculean' },
    { value: 'EMSInvite', label: 'EMS Invite' },
    { value: 'EMSLittlePrincess', label: 'EMS Little Princess' },
    { value: 'EMSQwandry', label: 'EMS Qwandry' },
    { value: 'EMSSociety', label: 'EMS Society' },
    { value: 'HersheySerifBold', label: 'Hershey Serif Bold' },
    { value: 'HersheyGothEnglish', label: 'Hershey Gothic English' },
  ] },
];

const DEFAULT_TEXT = 'Happy Birthday!';
const DEFAULT_FONT = 'EMSReadability';
const DEFAULT_HEIGHT = 8;
const MAX_TEXT_LENGTH = 2000;

export const TEXT_DESIGN: AlgorithmDefinition = {
  id: 'generative.text', name: 'Text design', group: 'generative', worker: true,
  controls: [
    { key: 'text', label: 'Text', type: 'textarea', default: DEFAULT_TEXT, rows: 5, maxLength: MAX_TEXT_LENGTH, spellCheck: true },
    { key: 'typeface', label: 'Typeface', type: 'select', optionGroups: FONT_GROUPS, default: DEFAULT_FONT },
    { key: 'sizeMm', label: 'Capital height', type: 'number', min: 1, max: 120, step: 0.5, unit: ' mm', default: DEFAULT_HEIGHT },
    { key: 'alignment', label: 'Text alignment', type: 'select', default: 'centre', options: [
      { value: 'left', label: 'Left' }, { value: 'centre', label: 'Centre' }, { value: 'right', label: 'Right' },
    ] },
    { key: 'verticalAlignment', label: 'Position on page', type: 'select', default: 'middle', options: [
      { value: 'top', label: 'Top' }, { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' },
    ] },
  ],
};

type Font = { glyphs: Record<string, { advance: number; path: string }>; lineHeight: number };
type StrokeGlyph = { advance: number; strokes: Point[][]; minX: number; maxX: number; minY: number; maxY: number };
type TextLine = { glyphs: { x: number; glyph: StrokeGlyph }[]; advance: number; minX: number; maxX: number };

async function loadFont(typeface: string): Promise<Font> {
  if (typeface === DRAWLAND_FONT.value) return futural;
  const fontId = FONT_GROUPS.some((group) => group.options.some((option) => option.value === typeface)) ? typeface : DEFAULT_FONT;
  return (await import(`./strokeFonts/${fontId}.json`)).default;
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function flattenCubic(stroke: Point[], start: Point, a: Point, b: Point, end: Point, tolerance: number): void {
  const firstOffset = Math.hypot(a.x - (2 * start.x + end.x) / 3, a.y - (2 * start.y + end.y) / 3);
  const secondOffset = Math.hypot(b.x - (start.x + 2 * end.x) / 3, b.y - (start.y + 2 * end.y) / 3);
  if (Math.max(firstOffset, secondOffset) <= tolerance) {
    stroke.push(end);
    return;
  }
  const sa = midpoint(start, a), ab = midpoint(a, b), be = midpoint(b, end);
  const left = midpoint(sa, ab), right = midpoint(ab, be);
  const middle = midpoint(left, right);
  flattenCubic(stroke, start, sa, left, middle, tolerance);
  flattenCubic(stroke, middle, right, be, end, tolerance);
}

// The bundled SVG glyphs use absolute M, L, C and Z commands only.
function readGlyph({ advance, path }: Font['glyphs'][string], tolerance: number): StrokeGlyph {
  const strokes: Point[][] = [];
  let stroke: Point[] = [];
  for (const [, command, parameters] of path.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const numbers = (parameters!.match(/-?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?/gi) ?? []).map(Number);
    const pointAt = (index: number): Point => ({ x: numbers[index]!, y: -numbers[index + 1]! });
    if (command === 'M') {
      stroke = [pointAt(0)];
      strokes.push(stroke);
    } else if (command === 'Z') {
      stroke.push(stroke[0]!);
    }
    const step = command === 'C' ? 6 : 2;
    for (let index = command === 'M' ? 2 : 0; index < numbers.length; index += step) {
      if (command === 'C') flattenCubic(stroke, stroke[stroke.length - 1]!, pointAt(index), pointAt(index + 2), pointAt(index + 4), tolerance);
      else stroke.push(pointAt(index));
    }
  }
  const points = strokes.flat();
  return {
    advance, strokes,
    minX: Math.min(...points.map((point) => point.x)), maxX: Math.max(...points.map((point) => point.x)),
    minY: Math.min(...points.map((point) => point.y)), maxY: Math.max(...points.map((point) => point.y)),
  };
}

// Map pins need synchronous geometry for their background masks.
export function futuralLabel(text: string, origin: Point, height: number): Point[][] {
  const font: Font = futural;
  const scale = height / 21;
  let cursor = origin.x;
  return [...text.normalize('NFC')].flatMap(character => {
    const glyph = readGlyph(font.glyphs[character] ?? font.glyphs['?']!, 0.25);
    const paths = glyph.strokes.map(stroke => stroke.map(p => ({
      x: cursor + p.x * scale, y: origin.y + height + p.y * scale,
    })));
    cursor += glyph.advance * scale;
    return paths;
  });
}

const emptyLine = (): TextLine => ({ glyphs: [], advance: 0, minX: Infinity, maxX: -Infinity });

function layoutLines(text: string, getGlyph: (character: string) => StrokeGlyph, space: number, maxWidth: number): TextLine[] {
  const lines: TextLine[] = [];
  for (const paragraph of text.split('\n')) {
    let line = emptyLine();
    for (const word of paragraph.match(/\S+/gu) ?? []) {
      const run = emptyLine();
      for (const character of word) {
        const glyph = getGlyph(character);
        run.glyphs.push({ x: run.advance, glyph });
        run.minX = Math.min(run.minX, run.advance + glyph.minX);
        run.maxX = Math.max(run.maxX, run.advance + glyph.maxX);
        run.advance += glyph.advance;
      }
      let offset = line.glyphs.length ? line.advance + space : 0;
      const width = Math.max(line.maxX, offset + run.maxX) - Math.min(line.minX, offset + run.minX);
      if (line.glyphs.length && width > maxWidth) {
        lines.push(line);
        line = emptyLine();
        offset = 0;
      }
      for (const { x, glyph } of run.glyphs) line.glyphs.push({ x: x + offset, glyph });
      line.minX = Math.min(line.minX, offset + run.minX);
      line.maxX = Math.max(line.maxX, offset + run.maxX);
      line.advance = offset + run.advance;
    }
    lines.push(line);
  }
  return lines;
}

export async function generateTextDesign(canvas: CanvasSettings, settings: Record<string, number | string | boolean>, passIds: string[]): Promise<PlotGeometry> {
  const geometry: PlotGeometry = { generator: TEXT_DESIGN.id, generatedAt: new Date().toISOString(), paths: [] };
  const text = String(settings.text ?? DEFAULT_TEXT).slice(0, MAX_TEXT_LENGTH).normalize('NFC').replace(/\r\n?/g, '\n').trim();
  const { minX, minY, maxX, maxY } = drawableBounds(canvas.widthMm, canvas.heightMm, Math.max(0, canvas.marginMm));
  const width = maxX - minX, height = maxY - minY;
  if (!text || !(width > 0 && height > 0)) return geometry;

  const font = await loadFont(String(settings.typeface ?? DEFAULT_FONT));
  const requestedHeight = Number(settings.sizeMm ?? DEFAULT_HEIGHT);
  const size = Number.isFinite(requestedHeight) ? Math.max(1, Math.min(120, requestedHeight)) : DEFAULT_HEIGHT;
  const capital = readGlyph(font.glyphs.H!, 0.25);
  const requestedScale = size / (capital.maxY - capital.minY);
  const cache = new Map<string, StrokeGlyph>();
  const getGlyph = (character: string): StrokeGlyph => {
    const key = font.glyphs[character]?.path ? character : '?';
    let glyph = cache.get(key);
    if (!glyph) {
      glyph = readGlyph(font.glyphs[key]!, 0.035 / requestedScale);
      cache.set(key, glyph);
    }
    return glyph;
  };

  const lines = layoutLines(text, getGlyph, font.glyphs[' ']!.advance, settings.singleLine ? Infinity : width / requestedScale);
  let widestLine = 0, top = Infinity, bottom = -Infinity;
  for (const [index, line] of lines.entries()) {
    widestLine = Math.max(widestLine, line.maxX - line.minX);
    for (const { glyph } of line.glyphs) {
      top = Math.min(top, index * font.lineHeight + glyph.minY);
      bottom = Math.max(bottom, index * font.lineHeight + glyph.maxY);
    }
  }
  const scale = Math.min(requestedScale, width / widestLine, height / (bottom - top));
  const horizontal = settings.alignment === 'left' ? 0 : settings.alignment === 'right' ? 1 : 0.5;
  const vertical = settings.verticalAlignment === 'top' ? 0 : settings.verticalAlignment === 'bottom' ? 1 : 0.5;
  const startY = minY + (height - (bottom - top) * scale) * vertical - top * scale;

  for (const [index, line] of lines.entries()) {
    if (!line.glyphs.length) continue;
    const startX = minX + (width - (line.maxX - line.minX) * scale) * horizontal - line.minX * scale;
    const baseline = startY + index * font.lineHeight * scale;
    for (const { x, glyph } of line.glyphs) {
      for (const stroke of glyph.strokes) {
        if (stroke.length < 2) continue;
        geometry.paths.push({
          id: `text-${geometry.paths.length}`, layerId: 'layer-1', passId: passIds[0] ?? 'pass-1', preserveGaps: true,
          points: stroke.map((point) => ({ x: startX + (x + point.x) * scale, y: baseline + point.y * scale })),
        });
      }
    }
  }
  return geometry;
}
