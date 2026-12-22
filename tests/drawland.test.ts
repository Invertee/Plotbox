import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import drawland from 'drawland';
import { api } from '../apps/web/src/api';
import { DRAWLAND_STYLES, fixedMaps, drawlandControls, type DrawlandStyle } from '@plotter/core';
import { drawlandScript, renderScript, validMap } from '../apps/server/src/plotTools';

const region = { latitude: 51.45, longitude: -2.62, widthMm: 186, heightMm: 124, bearing: 12, scale: 12000 };
const customGraph = createRequire(import.meta.url)('../apps/server/drawland/custom.cjs');

it('compiles the Norwich map and renders its markers and labels offline', async () => {
  const script = readFileSync(new URL('./fixtures/norwich.js', import.meta.url), 'utf8');
  const graph = JSON.parse(customGraph(script, { bearing: 0 }));
  expect(graph.output).toMatchObject({ width: 304.8, height: 254, lat: 52.6365, lng: 1.288 });
  expect(Object.keys(graph.compose.masks)).toEqual(['clear_0', 'clear_1', 'clear_2', 'clear_3', 'clear_4', 'label_clear']);
  // Only the base view and its masks depend on downloaded tiles.
  const { views, compose, ...overlay } = graph;
  const map = await drawland.draw({ graph: JSON.stringify(overlay) });
  for (let i = 0; i < 5; i++) {
    expect(map.groups).toContainEqual({ id: 'glass_' + i, strokes: 1 });
    expect(map.groups).toContainEqual({ id: 'beer_' + i, strokes: 1 });
  }
  expect(map.groups.find(group => group.id === 'pub_names')?.strokes).toBeGreaterThan(0);
});

it('scopes array callbacks and limits nested iteration and data access', () => {
  const compile = (source: string) => customGraph(source, {});
  expect(() => compile('[1].forEach(p => { const local = p })\nlocal')).toThrow(/Line 2 .*Unknown name local/);
  expect(() => compile('[1].map(p => process.exit())')).toThrow(/Unsupported drawing call/);
  expect(() => compile('features.geojson({type:"FeatureCollection", features:[], url:"x"})')).toThrow(/Unsupported property/);
  const items = Array.from({ length: 32 }, () => 1);
  expect(() => compile(`const a = [${items}]; a.forEach(x => a.map(y => x + y))`)).toThrow(/1000 array iterations/);
});

for (const style of Object.keys(DRAWLAND_STYLES) as DrawlandStyle[]) {
  it(`compiles ${style} as a pen drawing with defaults and overrides`, () => {
    const input = { ...region, style };
    if (fixedMaps[style]) expect(drawland.graph({ script: drawlandScript({ ...input, original: true }) }).draw).not.toHaveLength(0);
    for (const key of ['initial', 'min', 'max'] as const) {
      const settings = Object.fromEntries(drawlandControls[style].map(c => [c.key, c[key]]));
      const graph = drawland.graph({ script: drawlandScript({ ...input, settings }) });
      if (fixedMaps[style]) expect(graph.output).toMatchObject({ lat: region.latitude, lng: region.longitude, width: region.widthMm, height: region.heightMm, bearing: region.bearing });
      expect(graph.draw).not.toHaveLength(0);
    }
  });
}

it('rejects foreign, unsafe or out-of-range controls', () => {
  const input = { ...region, style: 'karl-the-fog' as const };
  for (const settings of [{ seed: 1.2 }, { coverage: 2 }, { angle: 45 }, { seed: NaN }, { seed: 'code' }]) {
    expect(validMap({ ...input, settings } as typeof input)).toBe(false);
  }
});

it('streams native progress and returns plotter geometry without a network', async () => {
  const logs: string[] = [];
  const result = await renderScript('output({width:100,height:90,scale:1000,lat:0,lng:0});draw({id:"test",from:lines.rings(page.frame)})',
    new AbortController().signal, line => logs.push(line));
  expect(logs.join(' ')).toMatch(/download.*evaluate.*svg/);
  expect(result).toMatchObject({ svg: expect.stringContaining('<polyline') });
});

it('decodes progress and SVG across split lines and UTF-8 characters', async () => {
  const bytes = new TextEncoder().encode('{"progress":"tiles · 4/4"}\n{"progress":"draw"}\n{"svg":"<svg/>"}\n');
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 20));
      controller.enqueue(bytes.slice(20, 51));
      controller.enqueue(bytes.slice(51));
      controller.close();
    },
  }));
  vi.stubGlobal('fetch', async () => response);
  try {
    const logs: string[] = [];
    const result = await api.drawland({ ...region, style: 'postcard' }, new AbortController().signal, line => logs.push(line));
    expect(logs).toEqual(['tiles · 4/4', 'draw']);
    expect(result).toBe('<svg/>');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('renders custom drawing expressions with the selected paper and gives script diagnostics', async () => {
  const custom = (script: string) => renderScript(drawlandScript({ ...region, style: 'pen-atlas', script }),
    new AbortController().signal, () => {}, true);
  expect(await custom('output(region); const outline = lines.rings(page.frame); draw({id:"frame",from:outline})'))
    .toMatchObject({ svg: expect.stringContaining('viewBox="0 0 186 124"') });
  expect(await custom('output(region)\nfeatures.geojson("data.json")')).toMatchObject({ error: expect.stringContaining('Line 2') });
  expect(await custom('output(region);view({id:"city"},"../profile")')).toHaveProperty('error');
  expect(await custom('output({scale:1000000})')).toHaveProperty('error');
});
