import { Ajv } from 'ajv';
import {
  createDefaultState, defaultPen, fitsCanvas, makeId, paperDimensions, removeMcpPass,
  type CanvasSettings, type PenProfile, type PlotPath, type Point, type Project,
} from '@plotter/core';
import { createProject, deleteProject, getProject, listProjects, updateProject } from './database.js';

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
    definition: { name, description, inputSchema, annotations: { readOnlyHint, destructiveHint, openWorldHint: false } },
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
  const counts = new Map<string, number>();
  for (const path of geometry.paths) counts.set(path.passId, (counts.get(path.passId) ?? 0) + 1);
  return {
    id, name, updatedAt, canvas, travelFeed: gcode.travelFeed, shapeCount: geometry.paths.length,
    passes: passes.map(pass => ({ ...pass, pen: pens.find(pen => pen.id === pass.penId), shapeCount: counts.get(pass.id) ?? 0 })),
  };
}

function save(project: Project) {
  const updated = updateProject(project.id, { name: project.name, state: project.state, expectedVersion: project.updatedAt });
  if (!updated) throw new ToolError('Project changed. Read the project again.');
  return describe(updated);
}

type Target = { projectId: string };
type PassSettings = Target & Partial<Pick<PenProfile, 'color' | 'widthMm' | 'xyFeed' | 'zUpFeed' | 'zDownFeed'>> & {
  passId?: string; name?: string; enabled?: boolean; position?: number;
};

function setPass({ projectId, passId, name, enabled, position, ...settings }: PassSettings) {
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
  if (position !== undefined) {
    if (position > passes.length) throw new ToolError('Position exceeds pass count.');
    passes.splice(passes.indexOf(pass), 1);
    passes.splice(position - 1, 0, pass);
  }
  return { passId, ...save(project) };
}

type Shape = { id?: string } & (
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'rectangle'; x: number; y: number; width: number; height: number }
  | { type: 'circle'; cx: number; cy: number; radius: number }
  | { type: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { type: 'polygon' | 'polyline'; points: Point[] }
);

const shape = (type: string, fields: Record<string, unknown>) =>
  object({ type: { type: 'string', const: type }, id: { ...id, description: 'Existing shape to replace. Omit to add.' }, ...fields }, ['type', ...Object.keys(fields)]);
const points = { type: 'array', items: object({ x: number, y: number }), maxItems: 10000 };
const shapes = {
  type: 'array', minItems: 1, maxItems: 500,
  items: { anyOf: [
    shape('line', { x1: number, y1: number, x2: number, y2: number }),
    shape('rectangle', { x: number, y: number, width: positive, height: positive }),
    shape('circle', { cx: number, cy: number, radius: positive }),
    shape('ellipse', { cx: number, cy: number, rx: positive, ry: positive }),
    shape('polygon', { points: { ...points, minItems: 3 } }),
    shape('polyline', { points: { ...points, minItems: 2 } }),
  ] },
};

function vertices(shape: Shape): Point[] {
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
  const { geometry, passes, canvas, layers } = project.state;
  if (!passes.some(pass => pass.id === passId)) throw new ToolError('Unknown pass.');
  const indices = new Map(geometry.paths.map((path, index) => [path.id, index]));
  const ids = new Set<string>();
  let count = geometry.paths.reduce((sum, path) => sum + path.points.length, 0);
  for (const shape of shapes) {
    const id = shape.id ?? makeId('shape');
    const index = indices.get(id);
    if (shape.id && (index === undefined || ids.has(id))) throw new ToolError('Unknown or duplicate shape ID.');
    const path: PlotPath = {
      id, passId, layerId: layers[0]!.id, points: vertices(shape), preserveGaps: true,
      closed: shape.type !== 'line' && shape.type !== 'polyline',
    };
    if (!fitsCanvas(canvas, [path])) throw new ToolError('Keep all shapes inside the safe margin. Check get_project for paper dimensions.');
    if (!path.points.some(p => p.x !== path.points[0]!.x || p.y !== path.points[0]!.y)) throw new ToolError('Shape has zero length.');
    count += path.points.length;
    if (index === undefined) geometry.paths.push(path);
    else {
      count -= geometry.paths[index]!.points.length;
      geometry.paths[index] = path;
    }
    if (count > 500000 || geometry.paths.length > 50000) throw new ToolError('Maximum 500,000 points and 50,000 shapes per project.');
    ids.add(id);
  }
  geometry.generatedAt = new Date().toISOString();
  return { shapeIds: [...ids], ...save(project) };
}

export const tools = [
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
  tool<Target>('get_project', 'Read canvas dimensions, pen settings, ordered passes and shape counts.', object({ projectId }), args => describe(load(args.projectId)), true),
  tool<Target & { name: string }>('rename_project', 'Rename an MCP project.', object({ projectId, name }), args =>
    save({ ...load(args.projectId), name: args.name.trim() })),
  tool<Target>('delete_project', 'Permanently delete an MCP project and its artwork.', object({ projectId }), args =>
    ({ deleted: deleteProject(load(args.projectId).id) })),
  tool<PassSettings>('set_pass', 'Omit passId to add a pen pass or supply it to edit one. Position starts at 1. Pen settings affect all passes sharing the pen.', object({
    projectId, passId: id, name, enabled: { type: 'boolean' }, position: { type: 'integer', minimum: 1 },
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
  tool('draw_shapes', 'Add outlines to one pass in paper mm from top left, X right, Y down. Stay within the safe margin. Supply an existing shape id to replace or move it to this pass. Returns IDs in input order.', object({ projectId, passId: id, shapes }), draw),
  tool<Target & { offset?: number; limit?: number; passId?: string }>('list_shapes', 'Read plotted paths and shape IDs, optionally by pass. Curves return sampled points.', object({
    projectId, passId: id, offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1, maximum: 100 },
  }, ['projectId']), ({ projectId, passId, offset = 0, limit = 20 }) => {
    const { paths } = load(projectId).state.geometry;
    const selected = passId ? paths.filter(path => path.passId === passId) : paths;
    return { total: selected.length, paths: selected.slice(offset, offset + limit) };
  }, true),
  tool<Target & { shapeIds: string[] }>('delete_shapes', 'Remove selected shapes by ID.', object({
    projectId, shapeIds: { type: 'array', minItems: 1, maxItems: 500, uniqueItems: true, items: id },
  }), ({ projectId, shapeIds }) => {
    const project = load(projectId);
    const { geometry } = project.state;
    const ids = new Set(shapeIds);
    const paths = geometry.paths.filter(path => !ids.has(path.id));
    if (geometry.paths.length - paths.length !== ids.size) throw new ToolError('Unknown shape ID.');
    geometry.paths = paths;
    geometry.generatedAt = new Date().toISOString();
    return save(project);
  }),
];
