import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { DRAWLAND_STYLES, drawlandControls, drawlandDefaults, type DrawlandRequest } from '@plotter/core';
import type { FlatGeometryJs } from 'deoverlap';

export function validMap(input: DrawlandRequest): boolean {
  if (!input || typeof input.style !== 'string' || !Object.hasOwn(DRAWLAND_STYLES, input.style)) return false;
  if (input.original !== undefined && typeof input.original !== 'boolean') return false;
  if (input.script !== undefined && (typeof input.script !== 'string' || !input.script.trim() || input.script.length > 64000)) return false;
  if (input.settings !== undefined) {
    if (!input.settings || typeof input.settings !== 'object' || Array.isArray(input.settings)) return false;
    for (const [key, value] of Object.entries(input.settings)) {
      const c = drawlandControls[input.style].find(field => field.key === key);
      if (!c || !Number.isFinite(value) || value < c.min || value > c.max
        || Math.abs(Math.round((value - c.min) / c.step) * c.step + c.min - value) > 1e-7) return false;
    }
  }
  const { latitude, longitude, scale, bearing, widthMm, heightMm, spacingMm = 0.8 } = input;
  if (!Number.isFinite(spacingMm) || spacingMm < 0.3 || spacingMm > 5) return false;
  return [latitude, longitude, scale, bearing, widthMm, heightMm].every(Number.isFinite)
    && Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180 && Math.abs(bearing) <= 180
    && widthMm >= 1 && heightMm >= 1 && Math.max(widthMm, heightMm) <= 1000
    && scale > 0 && scale * Math.max(widthMm, heightMm) <= 50_000_000;
}

export function drawlandScript(input: DrawlandRequest) {
  if (!validMap(input)) throw new Error('Invalid map settings');
  const { latitude: lat, longitude: lng, scale, bearing, widthMm, heightMm, style } = input;
  const frame = { lat, lng, scale, bearing, width: widthMm, height: heightMm,
    tileZoom: !input.script && style === 'postcard' ? 14 : undefined };
  if (input.script) return JSON.stringify({ source: input.script, region: frame });
  const settings = { ...drawlandDefaults(style), ...input.settings, spacing: input.spacingMm ?? 0.8 };
  const source = readFileSync(new URL(`../drawland/styles/${style}.js`, import.meta.url), 'utf8');
  return `const region = ${JSON.stringify(input.original ? null : frame)}\nconst settings = ${JSON.stringify(settings)}\n` +
    source.replace('output(frame)', `output(${JSON.stringify(frame)})`);
}

type Result = { svg: string } | { error: string };

export function renderScript(script: string, signal: AbortSignal, progress: (line: string) => void, custom = false) {
  return new Promise<Result>((resolve, reject) => {
    const worker = fileURLToPath(new URL('../drawland/render.cjs', import.meta.url));
    const child = spawn(process.execPath, custom ? ['--max-old-space-size=128', worker, '--custom'] : [worker], { windowsHide: true, signal, timeout: custom ? 120000 : undefined });
    child.on('error', reject);
    child.stdin.on('error', reject);
    child.stdin.end(script);
    let output = '';
    let diagnostic = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
    createInterface({ input: child.stderr }).on('line', line => {
      if (!line.startsWith('✓')) {
        diagnostic = (diagnostic + line + '\n').slice(-2000);
        return;
      }
      // Nested views can report a parent's total alongside a child's count.
      const summary = line.slice(1).trim().replace(/\s+/g, ' ')
        .replace(/^(\S+) (\d+)\/(\d+)/, (match, name, done, total) =>
          Number(done) > Number(total) ? name + ' ' + done : match)
        .replace(/^\$fills\.fill_\d+/, 'fill')
        .replace(/ · (?:transportation,|\$).*/, '');
      progress(summary.slice(0, 120));
    });
    child.on('close', code => {
      if (code !== 0) return reject(new Error(diagnostic || 'Drawland stopped'));
      try { resolve(JSON.parse(output)); } catch (error) { reject(error); }
    });
  });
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
    const controller = new AbortController();
    reply.raw.once('close', () => controller.abort());
    const stream = request.headers.accept === 'application/x-ndjson' ? new PassThrough() : undefined;
    const progress = (line: string) => stream?.write(JSON.stringify({ progress: line }) + '\n');
    if (stream) {
      reply.type('application/x-ndjson').header('X-Accel-Buffering', 'no').send(stream);
      progress('Preparing map');
    }
    try {
      const result = await renderScript(drawlandScript(request.body), controller.signal, progress, request.body.script !== undefined);
      if (stream) stream.end(JSON.stringify(result) + '\n');
      else return reply.code('error' in result ? 422 : 200).send(result);
    } catch (error) {
      if (!controller.signal.aborted) request.log.error(error);
      const result = { error: 'Drawland could not render this map. Check the data connection or try a different style.' };
      if (stream) stream.end(JSON.stringify(result) + '\n');
      else return reply.code(502).send(result);
    }
    return reply;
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
