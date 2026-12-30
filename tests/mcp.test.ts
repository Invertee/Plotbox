import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDefaultState } from '@plotter/core';
import { mcpOutput } from '@plotter/geometry';
import { generateGCode } from '@plotter/gcode';

const app = Fastify();
let database: typeof import('../apps/server/src/database');

beforeAll(async () => {
  vi.stubEnv('PLOTTER_DATABASE', ':memory:');
  database = await import('../apps/server/src/database');
  const { registerMcp } = await import('../apps/server/src/mcp');
  registerMcp(app);
});

afterAll(async () => {
  await app.close();
  database?.db.close();
  vi.unstubAllEnvs();
});

function post(payload: object, headers = {}) {
  return app.inject({ method: 'POST', url: '/mcp', payload, headers });
}

async function call(name: string, args: object, fails = false) {
  const response = await post({ jsonrpc: '2.0', id: 0, method: 'tools/call', params: { name, arguments: args } });
  expect(response.statusCode).toBe(200);
  const { result } = response.json();
  expect(!!result.isError, result.content[0].text).toBe(fails);
  return fails ? result.content[0].text : JSON.parse(result.content[0].text);
}

describe('Plotbox MCP', () => {
  it('negotiates Streamable HTTP, discovers tools and accepts notifications without executing writes', async () => {
    const init = { jsonrpc: '2.0', id: 'abc', method: 'initialize', params: { protocolVersion: '2025-06-18' } };
    expect((await post(init)).json()).toMatchObject({ id: 'abc', result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } });
    expect((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).statusCode).toBe(202);
    const { result } = (await post({ ...init, method: 'tools/list' })).json();
    expect(result.tools).toContainEqual(expect.objectContaining({ name: 'draw_shapes', inputSchema: expect.objectContaining({ type: 'object' }) }));
    expect((await post(init, { origin: 'https://other.example' })).statusCode).toBe(403);
    expect((await post(init, { 'mcp-protocol-version': 'invalid' })).statusCode).toBe(400);
    expect((await app.inject({ url: '/mcp' })).statusCode).toBe(405);
    expect((await post({ ...init, method: 'unknown' })).json().error.code).toBe(-32601);
    await post({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'create_project', arguments: { name: 'Ignored' } } });
    expect(database.listProjects()).toEqual([]);
  });

  it('limits discovery and mutations to MCP projects', async () => {
    const state = createDefaultState('raster', { preset: 'A4', orientation: 'portrait', widthMm: 210, heightMm: 297, marginMm: 10 });
    const existing = database.createProject({ id: 'ordinary', name: 'Private', mode: 'raster', state });
    const project = await call('create_project', { name: 'First', orientation: 'landscape' });
    const projectId = project.id;
    expect(project.canvas.widthMm).toBe(297);
    expect(await call('list_projects', {})).toEqual([expect.objectContaining({ id: projectId })]);
    expect((await call('rename_project', { projectId, name: 'Second' })).name).toBe('Second');
    for (const tool of ['get_project', 'delete_project', 'set_pass']) await call(tool, { projectId: existing.id }, true);
    await call('rename_project', { projectId: existing.id, name: 'Edited' }, true);
    expect(database.getProject(existing.id)).toEqual(existing);
    await call('delete_project', { projectId });
    expect(database.getProject(projectId)).toBeUndefined();
  });

  it('retains solid shapes and exposes gel settings through set_pass', async () => {
    const { id: projectId } = await call('create_project', { name: 'Gel' });
    const { passId } = await call('set_pass', { projectId, name: 'Yellow', widthMm: 0.6, loopFill: true, avoidInkOverlap: true });
    await call('draw_shapes', { projectId, passId, shapes: [
      { type: 'rectangle', x: 20, y: 20, width: 40, height: 20, fill: 'solid', outline: false },
    ] });
    const summary = await call('get_project', { projectId });
    expect(summary.avoidInkOverlap).toBe(true);
    expect(summary.passes.at(-1).loopFill).toBe(true);
    const { state } = database.getProject(projectId)!;
    expect(state.geometry.paths.every(p => p.fillGroup && p.points.length === 2)).toBe(true);
    expect(mcpOutput(state).paths.length).toBeLessThan(3);
    await call('set_pass', { projectId, passId, loopFill: false, avoidInkOverlap: false });
    expect(mcpOutput(database.getProject(projectId)!.state).paths).toEqual(state.geometry.paths);
  });

  it('persists ordered passes and canonical paths for combined and split G-code', async () => {
    const { id: projectId } = await call('create_project', { name: 'Chart' });
    const { passId } = await call('set_pass', { projectId, name: 'Ink', position: 1, color: '#1122ee', widthMm: 0.8 });
    await call('set_pass', { projectId, passId, xyFeed: 1234, zUpFeed: 543, zDownFeed: 321 });
    await call('set_travel_feed', { projectId, travelFeed: 4321 });
    const points = [{ x: 11, y: 12 }, { x: 60, y: 70 }, { x: 80, y: 12 }];
    await call('draw_shapes', { projectId, passId, shapes: [
      { type: 'circle', cx: 30, cy: 30, radius: 20 },
      { type: 'ellipse', cx: 40, cy: 50, rx: 30, ry: 25 },
      { type: 'rectangle', x: 60, y: 60, width: 20, height: 50 },
      { type: 'polygon', points }, { type: 'polyline', points },
    ] });
    await call('draw_shapes', { projectId, passId: 'pass-1', shapes: [{ type: 'line', x1: 10, y1: 90, x2: 30, y2: 90 }] });
    const { state } = database.getProject(projectId)!;
    expect(state.geometry.generator).toBe(state.algorithmId);
    expect(state.geometry.paths.map(path => path.closed)).toEqual([true, true, true, true, false, false]);
    expect(state.geometry.paths.every(path => path.layerId === state.layers[0]!.id)).toBe(true);
    expect((await call('get_project', { projectId })).passes[0]).toMatchObject({ id: passId, pen: { color: '#1122ee', widthMm: 0.8 } });
    const exportPlot = (split: boolean) => {
      const s = database.getProject(projectId)!.state;
      return generateGCode('Chart', s.geometry, s.passes, s.pens, s.gcode, s.canvas, split);
    };
    expect(exportPlot(true).map(doc => doc.passId)).toEqual([passId, 'pass-1']);
    const combined = exportPlot(false)[0]!.content;
    for (const value of ['F1234', 'F543', 'F321', 'F4321', 'M0']) expect(combined).toContain(value);
    await call('set_pass', { projectId, passId, enabled: false });
    expect(exportPlot(true).map(doc => doc.passId)).toEqual(['pass-1']);
  });

  it('rejects invalid batches atomically and detects stale browser saves', async () => {
    const { id: projectId } = await call('create_project', { name: 'Safe' });
    const before = database.getProject(projectId)!;
    const target = { projectId, passId: 'pass-1' };
    const circle = { type: 'circle', cx: 20, cy: 20, radius: 10 };
    for (const invalid of [{ radius: 11 }, { radius: -1 }, { extra: 1 }, { cy: '25' }]) {
      await call('draw_shapes', { ...target, shapes: [circle, { ...circle, ...invalid }] }, true);
    }
    for (const invalid of [{ name: 'Bad\nM0' }, { xyFeed: -1 }, { color: 'red' }, { widthMm: 0 }, { passId: 'missing' }]) {
      await call('set_pass', { ...target, ...invalid }, true);
    }
    expect(database.getProject(projectId)).toEqual(before);
    const { shapeIds } = await call('draw_shapes', { ...target, shapes: [circle] });
    expect(database.updateProject(projectId, { state: before.state, expectedVersion: before.updatedAt })).toBeNull();
    await call('delete_pass', target, true);
    await call('draw_shapes', { projectId, passId: 'pass-2', shapes: [{ ...circle, id: shapeIds[0], cx: 60 }] });
    const { paths } = await call('list_shapes', { projectId });
    expect(paths).toHaveLength(1);
    expect(paths[0].points[0].x).toBe(70);
    await call('delete_pass', target);
    await call('delete_shapes', { projectId, shapeIds });
    expect((await call('get_project', { projectId })).shapeCount).toBe(0);
    await call('delete_pass', { projectId, passId: 'pass-2' }, true);
  });
});
