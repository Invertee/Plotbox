import type { FastifyInstance } from 'fastify';
import { DRAWLAND_STYLES, type DrawlandRequest } from '@plotter/core';
import type { FlatGeometryJs } from 'deoverlap';

export function validMap(input: DrawlandRequest): boolean {
  if (!input || !Object.hasOwn(DRAWLAND_STYLES, input.style) || typeof input.style !== 'string') return false;
  const { latitude, longitude, scale, bearing, widthMm, heightMm, spacingMm = 0.8 } = input;
  if (!Number.isFinite(spacingMm) || spacingMm < 0.3 || spacingMm > 5) return false;
  return [latitude, longitude, scale, bearing, widthMm, heightMm].every(Number.isFinite)
    && Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180 && Math.abs(bearing) <= 180
    && widthMm >= 1 && heightMm >= 1 && Math.max(widthMm, heightMm) <= 1000
    && scale > 0 && scale * Math.max(widthMm, heightMm) <= 50_000_000;
}

export async function drawMap(input: DrawlandRequest) {
  const { default: drawland } = await import('drawland');
  const { latitude: lat, longitude: lng, scale, bearing, widthMm, heightMm, style } = input;
  const frame = { lat, lng, scale, bearing };
  const output = { ...frame, width: `${widthMm}mm`, height: `${heightMm}mm` } as const;
  // Only the bundled postcard and allowlisted paper styles are executable.
  if (style === 'postcard') {
    const script = drawland.POSTCARD.replace(/output\(\{[\s\S]*?\}\)/, `output(${JSON.stringify({ ...output, tileZoom: 14 })})`);
    return drawland.draw({ script });
  }
  const graph = new drawland.Graph();
  graph.output(output);
  if (style === 'pen-atlas') {
    const spacing = input.spacingMm ?? 0.8;
    const water = graph.areas.polygons(graph.features.tiles('water'));
    const parks = graph.areas.polygons(graph.features.tiles('parks', 'forest', 'grass'));
    const buildings = graph.areas.polygons(graph.features.tiles('buildings'));
    const roads = graph.modules.roads({ from: graph.features.tiles('roads', 'paths') });
    graph.draw({ id: 'shore', from: graph.lines.rings(water) });
    graph.draw({ id: 'water', from: graph.fills.fill({ in: water, pattern: 'waves', spacing }) });
    graph.draw({ id: 'parks', from: graph.fills.fill({ in: parks, pattern: 'dots', spacing }) });
    graph.draw({ id: 'streets', from: roads.outlines });
    graph.draw({ id: 'trails', from: roads.trails, stroke: { style: 'dash', dash: '0.5mm', gap: '0.4mm' } });
    graph.draw({ id: 'buildings', from: graph.lines.rings(buildings) });
    graph.draw({ id: 'roofs', from: graph.fills.fill({ in: buildings, pattern: 'lines', angle: 45, spacing }) });
    graph.compose.mask({ from: water, occludes: ['parks'] });
    graph.compose.mask({ from: roads.area, occludes: ['water', 'parks'] });
    graph.compose.mask({ from: buildings, occludes: ['water', 'parks', 'streets', 'trails'] });
  } else {
    graph.view({ id: 'map', ...frame }, style);
  }
  return drawland.draw({ profile: graph });
}

type OverlapRequest = { strokes: number[][]; tolerance: number };

export async function removeOverlaps(strokes: number[][], tolerance: number) {
  const { default: engine } = await import('deoverlap');
  const lines: FlatGeometryJs[] = strokes.map(coords => ({ coords, offsets: [0, coords.length], kinds: [0] }));
  const result = engine.deoverlap(lines, tolerance, { angle: 10, minLength: 0, selfOverlap: true });
  return result.kept.flatMap(({ index, geometry }) => geometry.offsets.slice(1).map((end, part) => ({
    index, coords: geometry.coords.slice(geometry.offsets[part], end),
  })));
}

export function registerPlotTools(app: FastifyInstance) {
  app.post<{ Body: DrawlandRequest }>('/api/maps/drawland', async (request, reply) => {
    if (!validMap(request.body)) return reply.code(400).send({ error: 'Choose a Drawland style and a valid map region up to 50 km across.' });
    try {
      const map = await drawMap(request.body);
      const strokes = map.groups.reduce((sum, group) => sum + group.strokes, 0);
      if (!strokes) return reply.code(422).send({ error: 'No strokes here. Choose another style or location.' });
      const svg = map.svg;
      if (strokes > 120_000 || svg.length > 12_000_000) return reply.code(422).send({ error: 'This map is too detailed. Zoom in or choose a simpler style.' });
      return { svg };
    } catch (error) {
      request.log.error(error);
      return reply.code(502).send({ error: 'Drawland could not render this region. Check the map connection or try a different style.' });
    }
  });

  app.post<{ Body: OverlapRequest }>('/api/deoverlap', async (request, reply) => {
    const { strokes, tolerance } = request.body ?? {};
    if (!Number.isFinite(tolerance) || tolerance < 0.01 || tolerance > 2 || !Array.isArray(strokes)
      || !strokes.every(line => Array.isArray(line) && line.length >= 4 && line.length % 2 === 0
        && line.every(value => Number.isFinite(value) && Math.abs(value) < 1_000_000))) {
      return reply.code(400).send({ error: 'Invalid pen strokes or overlap tolerance.' });
    }
    return removeOverlaps(strokes, tolerance);
  });
}
