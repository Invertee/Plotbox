import { Ajv } from 'ajv';
import {
  createDefaultState, defaultPen, fitsCanvas, makeId, paperDimensions, removeMcpPass,
  type CanvasSettings, type PenProfile, type PlotPath, type Point, type Project,
} from '@plotter/core';
import { createProject, deleteProject, getProject, listProjects, updateProject } from './database.js';
import { fillContours, svgContours, type Style } from './mcpPaths.js';
import { isTrace, preview, traceImage, type TraceInput } from './mcpImage.js';
import { pathLength } from '@plotter/geometry';
import { compose, guide, type SceneInput } from './mcpScene.js';
import { editSvg, parseSvg, serialize, type Change } from './mcpSvg.js';

const ajv = new Ajv({ ownProperties: true });
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) =>
  ({ type: 'object', properties, required, additionalProperties: false });
const id = { type: 'string', minLength: 1, maxLength: 100 };
const name = { type: 'string', minLength: 1, maxLength: 120, pattern: '^[^\\x00-\\x1f\\x7f]+$', allOf: [{ pattern: '\\S' }] };
const number = { type: 'number' };
const positive = { type: 'number', exclusiveMinimum: 0 };
const feed = { type: 'number', minimum: 1, maximum: 100000, description: 'mm/min' };
const dimension = { type: 'number', minimum: 20, maximum: 5000 };
const projectId = { ...id, description: 'MCP project ID from list_projects or create_project' };

export class ToolError extends Error {}

function tool<T>(name: string, description: string, inputSchema: ReturnType<typeof object>,
  run: (args: T) => unknown, readOnlyHint = false, destructiveHint = !readOnlyHint) {
  const validate = ajv.compile<T>(inputSchema);
  return {
    definition: { name, description, inputSchema, annotations: { readOnlyHint, destructiveHint, openWorldHint: name === 'trace_image' },
      ...(name === 'trace_image' ? { _meta: { 'openai/fileParams': ['file'] } } : {}) },
    call(args: unknown) {
      if (!validate(args)) throw new ToolError(ajv.errorsText(validate.errors, { dataVar: 'arguments' }));
      return run(args);
    },
  };
}

function load(projectId: string) {
  const project = getProject(projectId, 'mcp');
  if (!project) throw new ToolError('MCP project not found.');
  return project;
}

function describe({ id, name, updatedAt, state }: Project) {
  const { canvas, passes, pens, geometry, gcode } = state;
  const counts = new Map<string, Set<string>>();
  const stats = new Map<string, { strokeCount: number; drawingMm: number }>();
  for (const path of geometry.paths) {
    const ids = counts.get(path.passId) ?? new Set<string>();
    ids.add(path.shapeId ?? path.id);
    counts.set(path.passId, ids);
    const lengths = stats.get(path.passId) ?? { strokeCount: 0, drawingMm: 0 };
    lengths.strokeCount++;
    lengths.drawingMm += pathLength(path);
    if (path.closed && path.points.length) {
      const first = path.points[0]!, last = path.points.at(-1)!;
      lengths.drawingMm += Math.hypot(first.x - last.x, first.y - last.y);
    }
    stats.set(path.passId, lengths);
  }
  return {
    id, name, updatedAt, canvas, avoidInkOverlap: !!state.avoidInkOverlap, travelFeed: gcode.travelFeed, pathCount: geometry.paths.length,
    shapeCount: new Set(geometry.paths.map(p => p.shapeId ?? p.id)).size,
    reference: state.sourceImage ? { name: state.sourceName, trace: state.mcpTrace } : undefined,
    scene: state.mcpScene && { id: state.mcpScene.id, inks: state.mcpScene.inks, elementIds: state.mcpScene.elementIds.slice(0, 100) },
    palette: geometry.colourSeparation?.palette.filter(c => c.pixels).map(c => ({
      ...c, shapeId: 'trace-' + c.id, ...state.colourSeparation?.colours[c.id],
    })),
    passes: passes.map(pass => ({
      ...pass, pen: pens.find(pen => pen.id === pass.penId), shapeCount: counts.get(pass.id)?.size ?? 0,
      strokeCount: stats.get(pass.id)?.strokeCount ?? 0, drawingMm: Math.round(stats.get(pass.id)?.drawingMm ?? 0),
    })),
  };
}

function save(project: Project) {
  const paths = project.state.geometry.paths;
  if (paths.length > 50000 || paths.reduce((sum, path) => sum + path.points.length, 0) > 500000)
    throw new ToolError('Maximum 500,000 points and 50,000 strokes per project.');
  const updated = updateProject(project.id, { name: project.name, state: project.state, expectedVersion: project.updatedAt });
  if (!updated) throw new ToolError('Project changed. Read the project again.');
  return describe(updated);
}

type Target = { projectId: string };
type PassSettings = Target & Partial<Pick<PenProfile, 'color' | 'widthMm' | 'xyFeed' | 'zUpFeed' | 'zDownFeed'>> & {
  passId?: string; name?: string; enabled?: boolean; position?: number; loopFill?: boolean; avoidInkOverlap?: boolean; pathOrder?: 'optimise' | 'asDrawn';
};

function setPass({ projectId, passId, name, enabled, position, pathOrder, loopFill, avoidInkOverlap, ...settings }: PassSettings) {
  const project = load(projectId);
  const { passes, pens } = project.state;
  if (!passId) {
    if (passes.length >= 128) throw new ToolError('Maximum 128 passes per project.');
    const label = name?.trim() ?? 'Pass ' + (passes.length + 1);
    const pen = defaultPen(makeId('pen'), label, settings.color ?? '#15171a');
    pens.push(pen);
    passId = makeId('pass');
    passes.push({ id: passId, penId: pen.id, name: label, enabled: true });
  }
  const pass = passes.find(item => item.id === passId);
  if (!pass) throw new ToolError('Unknown pass.');
  const pen = pens.find(item => item.id === pass.penId);
  if (!pen || (pen.mediaType && pen.mediaType !== 'pen')) throw new ToolError('Select a pen pass.');
  Object.assign(pen, settings);
  if (name) pass.name = name.trim();
  if (enabled !== undefined) pass.enabled = enabled;
  if (loopFill !== undefined) pass.loopFill = loopFill;
  if (avoidInkOverlap !== undefined) project.state.avoidInkOverlap = avoidInkOverlap;
  if (pathOrder) pass.pathOrder = pathOrder;
  if (position !== undefined) {
    if (position > passes.length) throw new ToolError('Position exceeds pass count.');
    passes.splice(passes.indexOf(pass), 1);
    passes.splice(position - 1, 0, pass);
  }
  return { passId, ...save(project) };
}

type Shape = Style & { id?: string; passId?: string } & (
  | { type: 'path'; d: string; viewBox?: { x: number; y: number; width: number; height: number } }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'rectangle'; x: number; y: number; width: number; height: number }
  | { type: 'circle'; cx: number; cy: number; radius: number }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { type: 'polygon' | 'polyline'; points: Point[] }
);

const style = {
  passId: id, angle: { type: 'number', minimum: -360, maximum: 360 },
  spacingMm: { type: 'number', minimum: 0.05, maximum: 20 }, outline: { type: 'boolean' },
};
const shape = (type: string, fields: Record<string, unknown>, required = Object.keys(fields)) =>
  object({ type: { type: 'string', const: type }, id: { ...id, description: 'Existing shape to replace. Omit to add.' },
    ...style, fill: { type: 'string', enum: ['solid', 'hatch', 'crosshatch', 'none'] }, outlinePassId: id, ...fields }, ['type', ...required]);
const points = { type: 'array', items: object({ x: number, y: number }), maxItems: 10000 };
const shapes = {
  type: 'array', minItems: 1, maxItems: 500,
  items: { anyOf: [
    shape('path', {
      d: { type: 'string', minLength: 1, maxLength: 100000, description: 'SVG path data. Close filled subpaths with Z. Even-odd holes.' },
      viewBox: { ...object({ x: number, y: number, width: positive, height: positive }), description: 'Optional source viewBox fitted to the safe area, preserving aspect ratio. Use the same box for all paths in an illustration.' },
    }, ['d']),
    shape('line', { x1: number, y1: number, x2: number, y2: number }),
    shape('rectangle', { x: number, y: number, width: positive, height: positive }),
    shape('circle', { cx: number, cy: number, radius: positive }),
    shape('ellipse', { cx: number, cy: number, rx: positive, ry: positive }),
    shape('polygon', { points: { ...points, minItems: 3 } }),
    shape('polyline', { points: { ...points, minItems: 2 } }),
  ] },
};

function vertices(shape: Exclude<Shape, { type: 'path' }>): Point[] {
  switch (shape.type) {
    case 'line': return [{ x: shape.x1, y: shape.y1 }, { x: shape.x2, y: shape.y2 }];
    case 'rectangle': {
      const { x, y, width, height } = shape;
      return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
    }
    case 'polygon':
    case 'polyline': return shape.points;
    case 'circle':
    case 'ellipse': {
      const rx = shape.type === 'circle' ? shape.radius : shape.rx;
      const ry = shape.type === 'circle' ? shape.radius : shape.ry;
      // Use whole quadrants, with a maximum chord error of 0.025 mm.
      const count = 4 * Math.ceil(Math.PI / (4 * Math.acos(1 - Math.min(0.05, 0.025 / Math.max(rx, ry)))));
      if (count > 2048) throw new ToolError('Radius too large.');
      return Array.from({ length: count }, (_, i) => {
        const angle = 2 * Math.PI * i / count;
        return { x: shape.cx + rx * Math.cos(angle), y: shape.cy + ry * Math.sin(angle) };
      });
    }
  }
}

function draw({ projectId, passId, shapes }: Target & { passId: string; shapes: Shape[] }) {
  const project = load(projectId);
  const state = project.state;
  const { geometry, passes, pens, canvas, layers } = state;
  const penFor = (id: string) => {
    const pen = pens.find(p => p.id === passes.find(pass => pass.id === id)?.penId);
    if (!pen || (pen.mediaType ?? 'pen') !== 'pen') throw new ToolError('Unknown pen pass.');
    return pen;
  };
  penFor(passId);
  const existing = new Set(geometry.paths.map(path => path.shapeId ?? path.id));
  const batches = new Map<string, PlotPath[]>();
  const sources = state.mcpShapes ??= {};
  let points = 0, strokes = 0;
  for (const shape of shapes) {
    const id = shape.id ?? makeId('shape');
    if (id === state.mcpScene?.id) throw new ToolError('Use edit_scene for the SVG composition.');
    if (shape.id && (!existing.has(id) || batches.has(id) || isTrace(id))) throw new ToolError('Invalid or duplicate shape ID. Edit image colours with trace_image.');
    const target = shape.passId ?? passId;
    const pen = penFor(target);
    const filled = !!shape.fill && shape.fill !== 'none';
    const outline = shape.outline ?? (!!shape.outlinePassId || !filled);
    if (!filled && !outline) throw new ToolError('Choose a fill or an outline.');
    if (shape.outlinePassId) penFor(shape.outlinePassId);
    const base = { layerId: layers[0]!.id, passId: target, preserveGaps: true };
    const paths: PlotPath[] = [];
    try {
      const contours = shape.type === 'path' ? svgContours(shape.d) :
        [{ points: vertices(shape), closed: shape.type !== 'line' && shape.type !== 'polyline' }];
      if (shape.type === 'path' && shape.viewBox) {
        const { x, y, width, height } = shape.viewBox;
        const scale = Math.min((canvas.widthMm - 2 * canvas.marginMm) / width, (canvas.heightMm - 2 * canvas.marginMm) / height);
        const left = (canvas.widthMm - width * scale) / 2, top = (canvas.heightMm - height * scale) / 2;
        for (const contour of contours) contour.points = contour.points.map(p => ({
          x: left + (p.x - x) * scale, y: top + (p.y - y) * scale,
        }));
      }
      for (const contour of contours) {
        if (!fitsCanvas(canvas, [{ ...base, id, ...contour }])) throw new Error('Keep all shapes inside the safe margin.');
        if (!contour.points.some(p => p.x !== contour.points[0]!.x || p.y !== contour.points[0]!.y)) throw new Error('Shape has zero length.');
      }
      if (filled) {
        for (const line of fillContours(contours, shape, pen.widthMm)) {
          paths.push({ ...base, id: id + '-' + paths.length, shapeId: id, fillGroup: shape.fill === 'solid' ? id : null, points: line, closed: false });
        }
      }
      if (outline) for (const contour of contours) {
        paths.push({ ...base, ...contour, fillGroup: null, id: paths.length ? id + '-' + paths.length : id,
          shapeId: id, passId: shape.outlinePassId ?? target });
      }
    } catch (error) { throw new ToolError((error as Error).message); }
    points += paths.reduce((sum, path) => sum + path.points.length, 0);
    strokes += paths.length;
    if (points > 500000 || strokes > 50000) throw new ToolError('Reduce drawing density.');
    batches.set(id, paths);
    sources[id] = { passId: target, source: shape };
  }
  // Keep replacements in their original positions, even for explicit path ordering.
  const ids = [...batches.keys()];
  const result: PlotPath[] = [];
  for (const path of geometry.paths) {
    const id = path.shapeId ?? path.id;
    if (!batches.has(id)) result.push(path);
    else {
      for (const stroke of batches.get(id)!) result.push(stroke);
      batches.set(id, []);
    }
  }
  for (const batch of batches.values()) for (const stroke of batch) result.push(stroke);
  geometry.paths = result;
  geometry.generatedAt = new Date().toISOString();
  return { shapeIds: ids, ...save(project) };
}

const file = object({
  download_url: { type: 'string', maxLength: 16384 }, file_id: { type: 'string' },
  file_name: { type: 'string', maxLength: 512 }, mime_type: { type: 'string' },
}, ['download_url', 'file_id']);

const traceSchema = object({
  projectId, file, imageBase64: { type: 'string', maxLength: 16777300, description: 'PNG, JPEG or WebP bytes for clients without attachment support.' },
  colourCount: { type: 'integer', minimum: 2, maximum: 16 },
  paletteOnly: { type: 'boolean', description: 'Save the reference and report detectedPalette without drawing. Use this first to choose existing passes. Repeat the same colourCount, minRegionPixels and paperTolerance when tracing.' },
  minRegionPixels: { type: 'integer', minimum: 2, maximum: 10000 },
  paperTolerance: { type: 'integer', minimum: 0, maximum: 120, description: 'Skip pixels close to paper in each RGB channel. Default 30. Zero keeps every colour.' },
  fit: { type: 'string', enum: ['contain', 'cover', 'stretch'] },
  penWidthMm: { type: 'number', minimum: 0.05, maximum: 10, description: 'Override width of all mapped pens, in mm.' },
  mappings: { type: 'array', maxItems: 16, items: object({
    colourId: { type: 'string', pattern: '^[0-9]{1,2}$' }, enabled: { type: 'boolean' },
    ...style, fill: { type: 'string', enum: ['solid', 'hatch', 'crosshatch', 'outline'] },
  }, ['colourId']) },
  replaceArtwork: { type: 'boolean', description: 'Also remove manually drawn shapes. Default false.' },
}, ['projectId']);

async function trace({ projectId, ...args }: TraceInput & Target) {
  const project = load(projectId);
  let result;
  try { result = await traceImage(project.state, args); }
  catch (error) {
    throw new ToolError(error instanceof Error && !error.message.includes('http') ? error.message : 'Could not read image. Try uploading the reference in Plotbox.');
  }
  return { ...result, ...save(project) };
}

const penWidthMm = { type: 'number', minimum: 0.05, maximum: 10, description: 'Optional width override for every scene pen, including reused pens.' };
const svg = { type: 'string', minLength: 1, maxLength: 250000 };
const inks = { type: 'array', maxItems: 32, description: 'Optional palette. Map an SVG hex colour to an existing pass or name a new pen. New pens follow array order.',
  items: object({ color: { type: 'string', pattern: '^#([a-fA-F0-9]{3}|[a-fA-F0-9]{6})$' }, passId: id, name, widthMm: penWidthMm, xyFeed: feed }, ['color']) };
const sceneFields = { projectId, inks, penWidthMm, expectedVersion: { ...id, description: 'Optional updatedAt from get_project.' } };
const changes = { type: 'array', minItems: 1, maxItems: 40, items: object({
  action: { type: 'string', enum: ['append', 'replace', 'remove', 'set'] },
  id: { ...id, description: 'Element id. Omit to append to the root.' },
  svg: { ...svg, description: 'SVG fragment for append or replace.' },
  attributes: { type: 'object', maxProperties: 32, additionalProperties: { type: 'string', maxLength: 100000 } },
}, ['action']) };

type WriteScene = Target & Omit<SceneInput, 'svg'> & { expectedVersion?: string } &
  ({ svg: string; replace?: boolean } | { changes: Change[] });

function writeScene(args: WriteScene) {
  const project = load(args.projectId);
  const scene = project.state.mcpScene;
  if (args.expectedVersion && args.expectedVersion !== project.updatedAt) throw new ToolError('Project changed. Read get_project again.');
  if ('svg' in args && scene && !args.replace) throw new ToolError('Scene already exists. Use edit_scene or set replace to true.');
  if ('changes' in args && !scene) throw new ToolError('Create the scene with compose_scene first.');
  let result;
  try {
    const svg = 'svg' in args ? args.svg : editSvg(scene!.svg, args.changes);
    result = compose(project.state, { svg, inks: args.inks, penWidthMm: args.penWidthMm });
  } catch (error) { throw new ToolError((error as Error).message); }
  return { ...result, ...save(project) };
}

export const tools = [
  tool('scene_guide', 'Read the SVG drawing vocabulary and a complete original vector example. Use for text-to-plot requests without a reference image.', object({}), () => guide, true),
  tool('compose_scene', 'Create a complete plot directly from a description. Author SVG markup with viewBox, named groups, paths, primitives, defs/use, transforms and text. Use scene_guide for syntax. Use closed solid fills for broad areas so gel loops remain available. Colours become pen passes. Filled objects hide strokes behind them. Inspect preview_project and refine with edit_scene. Independent strokes and traces are retained.',
    object({ ...sceneFields, svg, replace: { type: 'boolean', description: 'Replace an existing SVG composition.' } }, ['projectId', 'svg']), writeScene),
  tool<Target & { id?: string }>('get_scene', 'Read the editable SVG composition or a single named element by id.', object({ projectId, id }, ['projectId']), args => {
    const project = load(args.projectId);
    const scene = project.state.mcpScene;
    if (!scene) throw new ToolError('No scene. Start with compose_scene.');
    const element = args.id ? parseSvg(scene.svg).ids.get(args.id) : undefined;
    if (args.id && !element) throw new ToolError('Unknown SVG element.');
    return { sceneId: scene.id, updatedAt: project.updatedAt, inks: scene.inks, svg: element ? serialize(element) : scene.svg };
  }, true),
  tool('edit_scene', 'Revise an SVG scene in one operation. Append SVG fragments to root or groups, replace or remove named elements, or set attributes like transform, fill and data-spacing. The scene is replotted with current pen widths and hidden strokes removed.', object({ ...sceneFields, changes }, ['projectId', 'changes']), writeScene),
  tool('list_projects', 'List only MCP projects.', object({}), () => listProjects().filter(project => project.mode === 'mcp'), true),
  tool<{ name: string } & Partial<CanvasSettings>>('create_project', 'Create an MCP project with two pen passes. Defaults to A4 portrait, 10 mm margin. Custom dimensions follow orientation.', object({
    name, preset: { type: 'string', enum: ['A5', 'A4', 'A3', 'A2', 'custom'] },
    orientation: { type: 'string', enum: ['portrait', 'landscape'] },
    widthMm: dimension, heightMm: dimension, marginMm: { type: 'number', minimum: 0 },
    paperColour: { type: 'string', enum: ['white', 'black', 'grey', 'blue', 'navy'] },
  }, ['name']), ({ name, preset = 'A4', orientation = 'portrait', widthMm, heightMm, marginMm = 10, paperColour = 'white' }) => {
    if (preset === 'custom' ? !widthMm || !heightMm : widthMm !== undefined || heightMm !== undefined)
      throw new ToolError('Supply widthMm and heightMm together with preset custom.');
    const [width, height] = paperDimensions(preset, orientation, [widthMm ?? 210, heightMm ?? 297]);
    const canvas = { preset, orientation, widthMm: width, heightMm: height, marginMm, paperColour };
    if (!fitsCanvas(canvas, [])) throw new ToolError('Margin leaves no drawable area.');
    return describe(createProject({ id: crypto.randomUUID(), name: name.trim(), mode: 'mcp', state: createDefaultState('mcp', canvas) }));
  }, false, false),
  tool<Target>('get_project', 'Read canvas, reference, palette, pen settings and ordered passes. Use stroke counts and drawing length in mm before post-processing to compare fill methods.', object({ projectId }), args => describe(load(args.projectId)), true),
  tool<Target & { name: string }>('rename_project', 'Rename an MCP project.', object({ projectId, name }), args =>
    save({ ...load(args.projectId), name: args.name.trim() })),
  tool<Target>('delete_project', 'Permanently delete an MCP project and its artwork.', object({ projectId }), args =>
    ({ deleted: deleteProject(load(args.projectId).id) })),
  tool<PassSettings>('set_pass', 'Omit passId to add a pen pass or supply it to edit one. Position starts at 1. Pen settings affect all passes sharing the pen.', object({
    projectId, passId: id, name, enabled: { type: 'boolean' }, position: { type: 'integer', minimum: 1 },
    loopFill: { type: 'boolean', description: 'Use continuous overlapping loops for dense solid fills on this pass.' },
    avoidInkOverlap: { type: 'boolean', description: 'Project-wide. Clip earlier pen paths under later enabled colours using both nib widths.' },
    pathOrder: { type: 'string', enum: ['optimise', 'asDrawn'], description: 'Minimise pen travel (default), or preserve authored stroke order and direction.' },
    color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, widthMm: { ...positive, maximum: 100 },
    xyFeed: feed, zUpFeed: feed, zDownFeed: feed,
  }, ['projectId']), setPass),
  tool<Target & { passId: string }>('delete_pass', 'Remove an empty, unmerged pass. Keep at least one pass.', object({ projectId, passId: id }), args => {
    const project = load(args.projectId);
    try { project.state = removeMcpPass(project.state, args.passId); }
    catch (error) { throw new ToolError((error as Error).message); }
    return save(project);
  }),
  tool<Target & { travelFeed: number }>('set_travel_feed', 'Set project pen-up XY travel speed.', object({ projectId, travelFeed: feed }), args => {
    const project = load(args.projectId);
    project.state.gcode.travelFeed = args.travelFeed;
    return save(project);
  }),
  tool('trace_image', 'Convert an attached reference or the saved image into pen passes. Use paletteOnly first for existing pens. Map detected colour IDs (light to dark) to passId, fill, angle, hatch spacing or enabled. Unmapped colours get automatic pens. Defaults to 8 colours, solid fill at 85% pen width and contain. Call again without file to refine. Replaces the previous trace, retaining manual shapes unless replaceArtwork is true.', traceSchema, trace),
  tool<Target>('preview_project', 'Return a PNG of the plotted strokes on the project paper. Check fill density, gaps and pen colours before refining.', object({ projectId }),
    args => preview(load(args.projectId).state), true),
  tool('draw_shapes', 'Draw or replace whole shapes in paper mm from top left. Use per-shape passId to override the batch pen. Fill defaults to none. Use a closed shape with solid fill for broad gel areas instead of individual lines. For solid, hatch or crosshatch, set angle in degrees and optional spacingMm. Set outlinePassId for a separate outline. Use path with SVG d for curves and holes. Use polyline for an exact continuous pen route. Supply an existing id to replace all strokes of that shape.', object({ projectId, passId: id, shapes }), draw),
  tool<Target & { offset?: number; limit?: number; passId?: string }>('list_shapes', 'Read logical shapes, source parameters, first plotted stroke and stroke counts. Optionally filter by pass.', object({
    projectId, passId: id, offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1, maximum: 100 },
  }, ['projectId']), ({ projectId, passId, offset = 0, limit = 20 }) => {
    const { geometry, mcpShapes } = load(projectId).state;
    const groups = new Map<string, { first: PlotPath; count: number }>();
    for (const path of geometry.paths) {
      if (passId && path.passId !== passId) continue;
      const id = path.shapeId ?? path.id;
      const group = groups.get(id) ?? { first: path, count: 0 };
      group.count++;
      groups.set(id, group);
    }
    const paths = [...groups].slice(offset, offset + limit).map(([id, { first, count }]) => ({
      ...first, id, strokeCount: count, source: id.startsWith('scene-') ? { type: 'scene' } : mcpShapes?.[id]?.source,
    }));
    return { total: groups.size, paths };
  }, true),
  tool<Target & { shapeIds: string[] }>('delete_shapes', 'Remove selected shapes by ID.', object({
    projectId, shapeIds: { type: 'array', minItems: 1, maxItems: 500, uniqueItems: true, items: id },
  }), ({ projectId, shapeIds }) => {
    const project = load(projectId);
    const { geometry } = project.state;
    const ids = new Set(shapeIds);
    const existing = new Set(geometry.paths.map(path => path.shapeId ?? path.id));
    if (shapeIds.some(id => !existing.has(id))) throw new ToolError('Unknown shape ID.');
    const paths = geometry.paths.filter(path => !ids.has(path.shapeId ?? path.id));
    for (const id of ids) {
      if (id === project.state.mcpScene?.id) project.state.mcpScene = undefined;
      if (project.state.mcpShapes) delete project.state.mcpShapes[id];
      const treatment = isTrace(id) && project.state.colourSeparation?.colours[id.slice(6)];
      if (treatment) treatment.enabled = false;
    }
    geometry.paths = paths;
    geometry.generatedAt = new Date().toISOString();
    return save(project);
  }),
];
