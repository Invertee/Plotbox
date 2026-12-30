import { defaultPen, makeId, type PlotPath, type ProjectState, type Point } from '@plotter/core';
import { drawableBounds } from '@plotter/geometry';
import { fillContours, type Fill } from './mcpPaths.js';
import { apply, contours, multiply, numbers, numeric, parseSvg, transform, translate, type Element, type Matrix } from './mcpSvg.js';
import { Visibility } from './mcpVisibility.js';

type Ink = { color: string; passId?: string; name?: string; widthMm?: number; xyFeed?: number };
export type SceneInput = { svg: string; inks?: Ink[]; penWidthMm?: number };

export const guide = {
  workflow: 'Read get_project, then compose_scene with a full SVG designed from the brief. Use preview_project, get_scene and edit_scene to refine it. Keep related objects in named groups. No image, code execution or tracing required.',
  coordinates: 'Supply an SVG viewBox, e.g. 0 0 1000 700. Origin top left. The viewBox is centred, fitted proportionally and clipped to the safe area.',
  drawing: 'Use g, path (M L H V C S Q T A Z), rect, circle, ellipse, line, polygon, polyline, text, defs and local use href="#id". Transform with translate, rotate, scale or matrix. Single-line text uses x/y baseline, font-size and text-anchor start/middle/end.',
  pens: 'Use #RGB, #RRGGBB, black, white or none. Default fill black, default stroke none. Matching pen colours are reused. Supply inks for explicit pass mapping or to name new pens. Stroke thickness is the actual pen width.',
  layering: 'Back to front. Closed fills cut away earlier marks, even for hatching. Use fill="paper" to erase, fill="none" for open strokes and data-overlay="true" to leave underlying strokes. Compound paths use even-odd holes.',
  texture: 'Set data-fill="solid", "hatch" or "crosshatch", data-spacing in paper mm and data-angle in degrees. Solid defaults to 85% pen width. Repeat any group or motif with data-repeat and data-step (incremental transform).',
  solidAreas: 'For broad colour areas use a closed path such as <path id="tank" d="M10 40 Q10 10 70 20 L80 40 Z" fill="#ffdf23" data-fill="solid"/>. Leave spacing at its default. Keep lettering, fine detail and outlines separate. Do not simulate solid fills with repeated strokes. For draw_shapes use fill="solid" on a closed shape.',
  gelPens: 'Set the actual pen width before composing. For gel fills use set_pass with the fill passId and loopFill=true. Plot broad colours first and fine details last using position (1 is first). For inks that gum up at crossings set avoidInkOverlap=true once per project. Later enabled colours take priority. Preview after ordering and check small details and gaps. Leave overlap protection off for intentional overprinting.',
  revisions: 'Use unique id attributes for editable elements. Append elements or set attributes by ID. Use get_scene with an element ID to read a fragment. Supply expectedVersion from get_project to protect against concurrent edits.',
  limits: 'One editable scene per project. Use up to 32 colours, 5,000 SVG elements and 250,000 characters. Use flat inks, single-line lettering and local definitions. Avoid CSS classes, gradients, filters, images and external links.',
  example: '<svg viewBox="0 0 300 200"><defs><path id="leaf" d="M0 0Q-20 -25 0 -54Q20 -25 0 0Z"/></defs><g id="flower" transform="translate(150 85)" fill="#287666" data-fill="hatch" data-angle="35" data-spacing="1.2"><use href="#leaf" data-repeat="12" data-step="rotate(30)"/></g><circle id="centre" cx="150" cy="85" r="14" fill="#ea9b31"/><text id="caption" x="150" y="170" text-anchor="middle" font-size="10" fill="#287666">BLOOM</text></svg>',
};

function colour(value: string) {
  const v = value.trim().toLowerCase();
  if (v === 'none' || v === 'paper') return v;
  if (v === 'black') return '#000000';
  if (v === 'white') return '#ffffff';
  if (/^#[0-9a-f]{3}$/.test(v)) return '#' + [...v.slice(1)].map(c => c + c).join('');
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  throw new Error('Use hex ink colours, black, white, paper or none. Received ' + value.slice(0, 40));
}

function palette(state: ProjectState, input: SceneInput) {
  const { pens, passes } = state;
  const inks: Record<string, string> = {};
  const requested = new Map(input.inks?.map(ink => [colour(ink.color), ink]));
  if (requested.size !== (input.inks?.length ?? 0)) throw new Error('Duplicate ink colour.');
  const fresh = !state.geometry.paths.length && !state.mcpScene && passes.length === 2 && passes.every((p, i) =>
    p.enabled && p.id === 'pass-' + (i + 1) && p.name === 'Pass ' + (i + 1) &&
    pens.find(pen => pen.id === p.penId)?.color === (i ? '#2762d7' : '#15171a'));
  const available = fresh ? passes.filter(p => !input.inks?.some(ink => ink.passId === p.id)) : [];
  function resolve(color: string) {
    const edit = requested.get(color);
    const previous = edit?.passId ?? state.mcpScene?.inks[color];
    let pass = passes.find(p => p.id === previous);
    if (edit?.passId && !pass) throw new Error('Unknown pen pass ' + edit.passId);
    if (!pass && !fresh) pass = passes.find(p => pens.some(pen => p.penId === pen.id && pen.color.toLowerCase() === color && (pen.mediaType ?? 'pen') === 'pen'));
    if (!pass) {
      pass = available.shift();
      const name = edit?.name ?? 'Ink ' + color;
      if (!pass) {
        if (passes.length >= 128) throw new Error('Too many passes. Reuse a smaller palette.');
        const pen = defaultPen(makeId('pen'), name, color);
        pens.push(pen);
        pass = { id: makeId('pass'), name, penId: pen.id, enabled: true };
        passes.push(pass);
      } else {
        const pen = pens.find(p => p.id === pass!.penId)!;
        pass.name = pen.name = name;
        pen.color = color;
      }
    }
    const pen = pens.find(p => p.id === pass.penId);
    if (!pen || (pen.mediaType ?? 'pen') !== 'pen') throw new Error('Use pen passes for scenes.');
    if (edit?.name) pass.name = edit.name;
    if (edit?.xyFeed !== undefined) pen.xyFeed = edit.xyFeed;
    pen.widthMm = edit?.widthMm ?? input.penWidthMm ?? pen.widthMm;
    if (!pass.enabled) throw new Error('Enable pass ' + pass.name + ' before assigning it.');
    inks[color] = pass.id;
    return { id: pass.id, width: pen.widthMm };
  }
  return { resolve, inks, requested };
}

type Style = Record<string, string>;
const inherited = ['fill', 'stroke', 'data-fill', 'data-angle', 'data-spacing', 'data-overlay', 'font-size', 'text-anchor'];
function styles(node: Element, parent: Style) {
  const style = { ...parent };
  for (const key of inherited) if (node.attrs[key] !== undefined) style[key] = node.attrs[key]!;
  for (const part of (node.attrs.style ?? '').split(';')) {
    if (!part.trim()) continue;
    const [key, value] = part.split(':').map(s => s.trim());
    if (!key || !value || ![...inherited, 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule'].includes(key))
      throw new Error('Unsupported inline style ' + part.slice(0, 50));
    style[key] = value;
  }
  return style;
}

type Item = { paths: ReturnType<typeof contours>; fill: string; stroke: string; style: Style };

export function compose(state: ProjectState, input: SceneInput) {
  const { root, ids } = parseSvg(input.svg);
  const box = numbers(root.attrs.viewBox ?? '');
  const [x = 0, y = 0, w = 0, h = 0] = box;
  if (box.length !== 4 || w <= 0 || h <= 0) throw new Error('Supply viewBox="0 0 width height" on svg.');
  const { widthMm, heightMm, marginMm } = state.canvas;
  const bounds = drawableBounds(widthMm, heightMm, marginMm);
  const scale = Math.min((widthMm - marginMm * 2) / w, (heightMm - marginMm * 2) / h);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('Invalid paper or viewBox.');
  const left = (widthMm - scale * w) / 2, top = (heightMm - scale * h) / 2;
  const matrix: Matrix = [scale, 0, 0, scale, left - scale * x, top - scale * y];
  const items: Item[] = [];
  let visits = 0, vertices = 0, expandedSize = 0;
  const active = new Set<Element>();
  function visit(node: Element, parent: Matrix, parentStyle: Style) {
    if (['defs', 'title', 'desc'].includes(node.tag)) return;
    if (active.has(node) || active.size >= 48) throw new Error('Cyclic or deeply nested SVG use.');
    active.add(node);
    const a = node.attrs;
    const count = numeric(a['data-repeat'], 1);
    if (!Number.isInteger(count) || count < 1 || count > 1000 || (count > 1 && !a['data-step']))
      throw new Error('Use data-repeat from 1 to 1000 with a data-step transform.');
    expandedSize += count * (node.text.length + Object.values(a).reduce((n, v) => n + v.length, 0));
    if (expandedSize > 2000000) throw new Error('Scene too large after expanding motifs.');
    const style = styles(node, parentStyle);
    const step = transform(a['data-step']);
    let local = multiply(parent, transform(a.transform));
    for (let i = 0; i < count; i++, local = multiply(local, step)) {
      if (++visits > 12000) throw new Error('Too many repeated elements.');
      if (node.tag === 'g' || node.tag === 'svg') {
        for (const child of node.children) visit(child, local, style);
      } else if (node.tag === 'use') {
        const ref = a.href ?? a['xlink:href'];
        const target = ref?.startsWith('#') && ids.get(ref.slice(1));
        if (!target) throw new Error('Use href="#id" for a local definition.');
        visit(target, multiply(local, translate(numeric(a.x), numeric(a.y))), style);
      } else {
        const paths = contours(node, style, local);
        for (const path of paths) {
          vertices += path.points.length;
          if (vertices > 250000) throw new Error('Scene exceeds the vertex limit.');
          path.points = path.points.map(p => apply(local, p));
        }
        let fill = colour(style.fill ?? 'black'), stroke = colour(style.stroke ?? 'none');
        if (node.tag === 'text' && stroke === 'none') stroke = fill;
        if (node.tag === 'text' || node.tag === 'line') fill = 'none';
        if (stroke === 'paper') throw new Error('Use paper as a fill, not as a stroke.');
        if (fill !== 'none' || stroke !== 'none') items.push({ paths, fill, stroke, style });
      }
    }
    active.delete(node);
  }
  visit(root, matrix, {});

  const paletteMap = palette(state, input);
  const colors = new Set(items.flatMap(item => [item.fill, item.stroke]).filter(c => c !== 'none' && c !== 'paper'));
  if (colors.size > 32) throw new Error('Use at most 32 ink colours per scene.');
  for (const key of paletteMap.requested.keys()) if (!colors.has(key)) throw new Error('Unused ink ' + key);
  const inks = new Map([...new Set([...paletteMap.requested.keys(), ...colors])].map(c => [c, paletteMap.resolve(c)]));
  const sceneId = state.mcpScene?.id ?? makeId('scene');
  const visibility = new Visibility({
    minX: Math.max(bounds.minX, left), minY: Math.max(bounds.minY, top),
    maxX: Math.min(bounds.maxX, left + w * scale), maxY: Math.min(bounds.maxY, top + h * scale),
  });
  const fillBudget = { remaining: 1000000 };
  let strokes = 0, points = 0, candidates = 0;
  const groups: PlotPath[][] = [];
  for (const item of items.reverse()) {
    const { paths, fill, stroke, style } = item;
    const group: PlotPath[] = [];
    const emit = (line: Point[], passId: string, closed = false, fillGroup: string | null = null) => {
      if (++candidates > 150000) throw new Error('Too many strokes. Increase spacing or reduce repeats.');
      for (const segment of visibility.strokes(line, closed)) {
        if (++strokes > 50000 || (points += segment.length) > 500000) throw new Error('Scene too dense. Increase spacing or reduce repeats.');
        group.push({ id: sceneId + '-' + strokes, shapeId: sceneId, layerId: state.layers[0]!.id, passId, fillGroup, preserveGaps: true, points: segment });
      }
    };
    const rings = paths.filter(p => p.points.length >= 3).map(p => ({ ...p, closed: true }));
    const ink = inks.get(fill);
    if (ink && rings.length) {
      const method = style['data-fill'] ?? 'solid';
      if (!['solid', 'hatch', 'crosshatch'].includes(method)) throw new Error('Choose solid, hatch or crosshatch.');
      const spacingMm = style['data-spacing'] === undefined ? undefined : numeric(style['data-spacing']);
      if (spacingMm !== undefined && (spacingMm < 0.05 || spacingMm > 100)) throw new Error('Use spacing from 0.05 to 100 mm.');
      const lines = fillContours(rings, { fill: method as Fill, angle: numeric(style['data-angle']), spacingMm }, ink.width, true, fillBudget);
      for (const line of lines) emit(line, ink.id, false, method === 'solid' ? sceneId + '-' + groups.length : null);
      if (!lines.length && stroke === 'none' && method === 'solid') {
        for (const path of rings) emit(path.points, ink.id, true);
      }
    }
    const outline = inks.get(stroke);
    if (outline) for (const path of paths) emit(path.points, outline.id, path.closed);
    if (fill !== 'none' && rings.length && style['data-overlay'] !== 'true') visibility.cover(rings.map(path => path.points));
    groups.push(group);
  }
  if (!strokes) throw new Error('Nothing visible. Check viewBox, fills and strokes.');
  const retained = state.geometry.paths.filter(p => p.shapeId !== sceneId);
  state.geometry = { ...state.geometry, generatedAt: new Date().toISOString(), paths: [...retained, ...groups.reverse().flat()] };
  state.mcpScene = { id: sceneId, svg: input.svg, inks: paletteMap.inks, elementIds: [...ids.keys()] };
  return { sceneId, objects: items.length, strokes, widthMm: scale * w, heightMm: scale * h, leftMm: left, topMm: top };
}
