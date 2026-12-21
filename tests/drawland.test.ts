import { expect, it, vi } from 'vitest';
import drawland from 'drawland';
import { api } from '../apps/web/src/api';
import { DRAWLAND_STYLES, drawlandControls, type DrawlandStyle } from '@plotter/core';
import { drawlandScript, renderScript, validMap } from '../apps/server/src/plotTools';

const region = { latitude: 51.45, longitude: -2.62, widthMm: 186, heightMm: 124, bearing: 12, scale: 12000 };
for (const style of Object.keys(DRAWLAND_STYLES) as DrawlandStyle[]) {
  it(`compiles ${style} as a pen drawing with defaults and overrides`, () => {
    const input = { ...region, style };
    for (const key of ['initial', 'min', 'max'] as const) {
      const settings = Object.fromEntries(drawlandControls[style].map(c => [c.key, c[key]]));
      const graph = drawland.graph({ script: drawlandScript({ ...input, settings }) });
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
