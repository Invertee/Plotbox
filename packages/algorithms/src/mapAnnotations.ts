import { BITMAP_FONT } from '@plotter/geometry';
import { DRAWLAND_FONT, futuralLabel, generateTextDesign } from './textDesign';
import type { CanvasSettings, MapAnnotation, MapTitleSettings, PlotGeometry, PlotPath, Point } from '@plotter/core';
import { clipPathBehindPolygon } from './isometric';

export const MAP_MARKER_OPTIONS = [
  { id: 'location-pin', label: 'Location pin' },
] as const;

export const MAP_ANNOTATION_FONT_OPTIONS = [
  { id: 'single-line', label: 'Single line' },
  { id: 'block', label: 'Block' },
  { id: 'dot-matrix', label: 'Dot matrix' },
  { id: DRAWLAND_FONT.value, label: DRAWLAND_FONT.label },
] as const;

type PathShape = { points: Point[]; closed?: boolean; channel: string };
type MarkerRenderer = (anchor: Point, size: number) => PathShape[];

function circle(centre: Point, radius: number, segments = 20): Point[] {
  return Array.from({ length: segments }, (_, index) => {
    const angle = index / segments * Math.PI * 2;
    return { x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius };
  });
}

const MARKER_RENDERERS: Record<string, MarkerRenderer> = {
  'location-pin': (anchor, size) => {
    const radius = size * 0.34;
    const centre = { x: anchor.x, y: anchor.y - size * 0.62 };
    const shoulder = Math.PI * 0.77;
    const outline: Point[] = [];
    for (let index = 0; index <= 15; index += 1) {
      const angle = shoulder - shoulder * 2 * index / 15;
      outline.push({ x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius });
    }
    outline.push(anchor);
    return [
      { points: outline, closed: true, channel: 'marker' },
      { points: circle(centre, radius * 0.28, 14), closed: true, channel: 'marker-detail' },
    ];
  },
};

function glyphMarkerPaths(annotation: MapAnnotation, anchor: Point, size: number): PathShape[] {
  return (annotation.glyphPaths ?? []).map((path) => ({
    points: path.points.map((point) => ({
      x: anchor.x + (point.x - 0.5) * size,
      y: anchor.y - size + point.y * size,
    })),
    closed: path.closed,
    channel: 'marker',
  }));
}

function glyphPaths(character: string, origin: Point, height: number, font: string): PathShape[] {
  const rows = BITMAP_FONT[character.toUpperCase()] ?? BITMAP_FONT['?']!;
  const cell = height / 7;
  const paths: PathShape[] = [];
  for (let row = 0; row < 7; row += 1) {
    const mask = rows[row]!;
    if (font === 'single-line') {
      let start = -1;
      for (let column = 0; column <= 5; column += 1) {
        const on = column < 5 && (mask & (1 << (4 - column))) !== 0;
        if (on && start < 0) start = column;
        if (!on && start >= 0) {
          paths.push({ points: [{ x: origin.x + (start + 0.2) * cell, y: origin.y + (row + 0.5) * cell }, { x: origin.x + (column - 0.2) * cell, y: origin.y + (row + 0.5) * cell }], channel: 'label' });
          start = -1;
        }
      }
      continue;
    }
    for (let column = 0; column < 5; column += 1) {
      if ((mask & (1 << (4 - column))) === 0) continue;
      const centre = { x: origin.x + (column + 0.5) * cell, y: origin.y + (row + 0.5) * cell };
      if (font === 'dot-matrix') paths.push({ points: circle(centre, cell * 0.2, 8), closed: true, channel: 'label' });
      else paths.push({ points: [
        { x: origin.x + column * cell + cell * 0.12, y: origin.y + row * cell + cell * 0.12 },
        { x: origin.x + (column + 1) * cell - cell * 0.12, y: origin.y + row * cell + cell * 0.12 },
        { x: origin.x + (column + 1) * cell - cell * 0.12, y: origin.y + (row + 1) * cell - cell * 0.12 },
        { x: origin.x + column * cell + cell * 0.12, y: origin.y + (row + 1) * cell - cell * 0.12 },
      ], closed: true, channel: 'label' });
    }
  }
  return paths;
}

function labelPaths(label: string, origin: Point, height: number, font: string): PathShape[] {
  if (font === DRAWLAND_FONT.value) return futuralLabel(label, origin, height).map(points => ({ points, channel: 'label' }));
  const cell = height / 7;
  const advance = cell * 6;
  return [...label].flatMap((character, index) => glyphPaths(character, { x: origin.x + index * advance, y: origin.y }, height, font));
}

function appendLabelPaths(shapes: PathShape[], annotation: MapAnnotation, anchor: Point, markerSize: number): void {
  const label = annotation.label.trim();
  if (!label) return;
  const markerPoints = shapes.flatMap((shape) => shape.points);
  const labelHeight = Math.max(1, annotation.labelSizeMm);
  const markerTop = Math.min(...markerPoints.map((point) => point.y));
  const markerBottom = Math.max(...markerPoints.map((point) => point.y));
  const labelTop = (markerTop + markerBottom - labelHeight) / 2;
  shapes.push(...labelPaths(label, { x: anchor.x + markerSize * 0.52, y: labelTop }, labelHeight, annotation.font));
}

function roundedRectangle(left: number, top: number, right: number, bottom: number, radius: number): Point[] {
  const r = Math.max(0, Math.min(radius, (right - left) / 2, (bottom - top) / 2));
  if (r === 0) return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
  const points: Point[] = [];
  const corners = [
    { x: right - r, y: top + r, start: -Math.PI / 2 },
    { x: right - r, y: bottom - r, start: 0 },
    { x: left + r, y: bottom - r, start: Math.PI / 2 },
    { x: left + r, y: top + r, start: Math.PI },
  ];
  for (const corner of corners) {
    for (let index = 0; index <= 4; index += 1) {
      const angle = corner.start + index / 4 * Math.PI / 2;
      points.push({ x: corner.x + Math.cos(angle) * r, y: corner.y + Math.sin(angle) * r });
    }
  }
  return points;
}

/** Paper-space masks used to keep map detail from running through labels. */
export function mapAnnotationBackgrounds(annotations: MapAnnotation[], canvas: CanvasSettings): Array<{ id: string; polygon: Point[] }> {
  const drawableWidth = Math.max(0, canvas.widthMm - canvas.marginMm * 2);
  const drawableHeight = Math.max(0, canvas.heightMm - canvas.marginMm * 2);
  return annotations.flatMap((annotation) => {
    if (!annotation.visible || !annotation.background) return [];
    const anchor = {
      x: canvas.marginMm + drawableWidth * Math.max(0, Math.min(100, annotation.xPercent)) / 100,
      y: canvas.marginMm + drawableHeight * Math.max(0, Math.min(100, annotation.yPercent)) / 100,
    };
    const markerSize = Math.max(1, annotation.markerSizeMm);
    const renderer = MARKER_RENDERERS[annotation.markerType] ?? MARKER_RENDERERS['location-pin']!;
    const shapes = annotation.glyphPaths?.length ? glyphMarkerPaths(annotation, anchor, markerSize) : renderer(anchor, markerSize);
    appendLabelPaths(shapes, annotation, anchor, markerSize);
    const points = shapes.flatMap((shape) => shape.points);
    if (!points.length) return [];
    const padding = Math.max(0, annotation.backgroundPaddingMm ?? 1.5);
    const left = Math.min(...points.map((point) => point.x)) - padding;
    const top = Math.min(...points.map((point) => point.y)) - padding;
    const right = Math.max(...points.map((point) => point.x)) + padding;
    const bottom = Math.max(...points.map((point) => point.y)) + padding;
    return [{ id: annotation.id, polygon: roundedRectangle(left, top, right, bottom, annotation.backgroundRadiusMm ?? 2) }];
  });
}

/** Create real pen-up gaps behind annotation backgrounds for preview and G-code. */
export function maskPathsBehindMapAnnotations(paths: PlotPath[], annotations: MapAnnotation[], canvas: CanvasSettings): PlotPath[] {
  const backgrounds = mapAnnotationBackgrounds(annotations, canvas);
  return backgrounds.reduce((visible, background) => visible.flatMap((path) => clipPathBehindPolygon(path, background.polygon)), paths);
}

export function generateMapAnnotations(annotations: MapAnnotation[], canvas: CanvasSettings): PlotGeometry {
  const output: PlotPath[] = [];
  const drawableWidth = Math.max(0, canvas.widthMm - canvas.marginMm * 2);
  const drawableHeight = Math.max(0, canvas.heightMm - canvas.marginMm * 2);
  let pathIndex = 0;
  for (const annotation of annotations) {
    if (!annotation.visible) continue;
    const anchor = {
      x: canvas.marginMm + drawableWidth * Math.max(0, Math.min(100, annotation.xPercent)) / 100,
      y: canvas.marginMm + drawableHeight * Math.max(0, Math.min(100, annotation.yPercent)) / 100,
    };
    const markerSize = Math.max(1, annotation.markerSizeMm);
    const renderer = MARKER_RENDERERS[annotation.markerType] ?? MARKER_RENDERERS['location-pin']!;
    const shapes = annotation.glyphPaths?.length ? glyphMarkerPaths(annotation, anchor, markerSize) : renderer(anchor, markerSize);
    appendLabelPaths(shapes, annotation, anchor, markerSize);
    const background = mapAnnotationBackgrounds([annotation], canvas)[0];
    if (background) shapes.unshift({ points: background.polygon, closed: true, channel: 'annotation-background' });
    for (const shape of shapes) output.push({
      id: `annotation-${pathIndex++}`,
      points: shape.points,
      closed: shape.closed,
      passId: annotation.passId,
      layerId: `annotation:${annotation.id}`,
      channel: shape.channel,
    });
  }
  return { paths: output, generatedAt: new Date().toISOString(), generator: 'map.annotations' };
}

export type MapCoordinateBounds = { north: number; south: number; east: number; west: number };

export function formatMapCoordinates(bounds?: MapCoordinateBounds): string {
  if (!bounds) return '';
  const latitude = (bounds.north + bounds.south) / 2;
  const longitude = (bounds.east + bounds.west) / 2;
  return `${Math.abs(latitude).toFixed(4)} ${latitude < 0 ? 'S' : 'N'} / ${Math.abs(longitude).toFixed(4)} ${longitude < 0 ? 'W' : 'E'}`;
}

function extent(shapes: { points: Point[] }[]) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const shape of shapes) for (const { x, y } of shape.points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

export function mapTitleBackground(paths: PlotPath[], settings?: MapTitleSettings): Point[] | undefined {
  if (!settings || !paths.length) return undefined;
  const { left, right, top, bottom } = extent(paths.filter(path => path.channel !== 'title-frame'));
  const pad = Math.max(1, settings.titleSizeMm * 0.2);
  return roundedRectangle(left - pad, top - pad, right + pad, bottom + pad, 0);
}

export function maskPathsBehindMapTitle(paths: PlotPath[], titlePaths: PlotPath[], settings?: MapTitleSettings): PlotPath[] {
  const background = mapTitleBackground(titlePaths, settings);
  return background ? paths.flatMap(path => path.layerId.startsWith('annotation:') ? [path] : clipPathBehindPolygon(path, background)) : paths;
}

export async function generateMapTitle(settings: MapTitleSettings | undefined, bounds: MapCoordinateBounds | undefined, canvas: CanvasSettings): Promise<PlotGeometry> {
  const result: PlotGeometry = { paths: [], generatedAt: new Date().toISOString(), generator: 'map.title' };
  if (!settings?.enabled) return result;
  const pad = Math.max(1, settings.titleSizeMm * 0.2);
  const inset = canvas.marginMm + pad;
  const width = canvas.widthMm - inset * 2, height = canvas.heightMm - inset * 2;
  if (width <= 0 || height <= 0) return result;
  const gap = Math.max(1, settings.subtitleSizeMm * 0.45);
  let blockHeight = 0, blockWidth = 0;
  for (const [text, sizeMm, channel] of [
    [settings.text.trim(), settings.titleSizeMm, 'map-title'],
    [settings.showCoordinates ? formatMapCoordinates(bounds) : '', settings.subtitleSizeMm, 'map-title-coordinates'],
  ] as const) {
    if (!text) continue;
    const shapes = MAP_ANNOTATION_FONT_OPTIONS.some(option => option.id === settings.font)
      ? labelPaths(text, { x: 0, y: 0 }, sizeMm, settings.font)
      : (await generateTextDesign({ ...canvas, marginMm: inset }, {
          text, sizeMm, typeface: settings.font, singleLine: true,
        }, [settings.passId])).paths;
    if (!shapes.length) continue;
    const box = extent(shapes);
    if (result.paths.length) blockHeight += gap;
    for (const shape of shapes) {
      result.paths.push({
        id: `map-title-${result.paths.length}`, layerId: 'map-title', passId: settings.passId,
        channel, closed: shape.closed, preserveGaps: true,
        points: shape.points.map(p => ({ x: p.x - box.left - box.width / 2, y: p.y - box.top + blockHeight })),
      });
    }
    blockHeight += box.height;
    blockWidth = Math.max(blockWidth, box.width);
  }
  if (!result.paths.length) return result;
  const scale = Math.min(1, width / blockWidth, height / blockHeight);
  const travelX = (width - blockWidth * scale) / 2;
  const travelY = height - blockHeight * scale;
  const edge = Math.max(2, settings.titleSizeMm * 0.35) - pad;
  const anchorY = settings.position === 'bottom' ? travelY - edge : edge;
  const x = canvas.widthMm / 2 + Math.max(-travelX, Math.min(travelX, settings.offsetXMm ?? 0));
  const y = inset + Math.max(0, Math.min(travelY, anchorY + (settings.offsetYMm ?? 0)));
  for (const path of result.paths) for (const point of path.points) {
    point.x = x + scale * point.x;
    point.y = y + scale * point.y;
  }

  const frame = settings.frame;
  if (!frame || frame === 'none') return result;
  const { left, top, right, bottom } = extent(result.paths);
  const d = pad * 0.8;
  const add = (points: Point[], closed = false) => result.paths.push({
    id: `map-title-${result.paths.length}`, layerId: 'map-title', passId: settings.passId,
    channel: 'title-frame', points, closed, preserveGaps: true,
  });
  if (frame === 'underline') {
    add([{ x: left - d, y: bottom + d }, { x: right + d, y: bottom + d }]);
  } else if (frame === 'corners') {
    const arm = Math.min(3 * d, (right - left + 2 * d) / 3, (bottom - top + 2 * d) / 3);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const cx = sx < 0 ? left - d : right + d, cy = sy < 0 ? top - d : bottom + d;
      add([{ x: cx - sx * arm, y: cy }, { x: cx, y: cy }, { x: cx, y: cy - sy * arm }]);
    }
  } else {
    add(roundedRectangle(left - d, top - d, right + d, bottom + d, frame === 'rounded' ? d * 2 : 0), true);
    if (frame === 'double') add(roundedRectangle(left - d / 2, top - d / 2, right + d / 2, bottom + d / 2, 0), true);
  }
  return result;
}
