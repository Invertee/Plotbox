import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { ALGORITHMS, algorithmDefaults, colourPassId, ensureColourPasses, isColourVariant } from '@plotter/algorithms';
import { createDefaultState, type PlotGeometry } from '@plotter/core';
import { generateGCode } from '@plotter/gcode';
import { geometryPenKey } from '../apps/web/src/renderKeys';

const state = createDefaultState('raster', {
  widthMm: 80,
  heightMm: 50,
  marginMm: 5,
  orientation: 'landscape',
  preset: 'custom',
});
const width = 70,
  height = 40;
const data = new Uint8ClampedArray(width * height * 4);
for (let i = 0; i < width * height; i++) {
  const x = i % width;
  data.set(
    x < 20
      ? [221, 43, 30, 255]
      : x < 30
        ? [255, 255, 255, 255]
        : x < 50
          ? [17, 34, 140, 255]
          : x < 55
            ? [0, 0, 0, 0]
            : [255, 230, 0, 255],
    4 * i
  );
}
const scope = { postMessage: vi.fn(), onmessage: async (_event: unknown) => {} };
beforeAll(async () => {
  vi.stubGlobal('self', scope);
  await import('../apps/web/src/workers/render.worker');
});
afterAll(() => vi.unstubAllGlobals());
async function render(style: string, settings = {}, extra = {}) {
  const algorithmId = 'raster.' + style + '-v2';
  scope.postMessage.mockClear();
  await scope.onmessage({
    data: {
      ...state,
      mode: 'raster',
      passIds: ['pass-1', 'pass-2'],
      jobId: 2,
      algorithmId,
      imageData: { width, height, data },
      settings: { ...algorithmDefaults(algorithmId), ...settings },
      ...extra,
    },
  });
  const message = scope.postMessage.mock.calls.at(-1)![0];
  expect(message.type, message.message).toBe('complete');
  return message.result as PlotGeometry;
}

describe('Colour raster v2', () => {
  const styles = [
    'stipple',
    'hatch',
    'crosshatch',
    'adaptive-crosshatch',
    'tonal-area-fill',
    'colour-tonal-area-fill',
    'tonal-dashes',
    'scanlines',
    'dither',
  ];
  it.each(styles)('keeps %s, offers a v2 alongside it, and separates both the linework and the dots', async (style) => {
    const base = 'raster.' + style;
    const id = base + '-v2';
    expect(ALGORITHMS.find((a) => a.id === id)?.name).toBe(ALGORITHMS.find((a) => a.id === base)!.name + ' v2');
    expect(isColourVariant(base)).toBe(false);
    const geometry = await render(style);
    expect(geometry.generator).toBe(id);
    const palette = geometry.colourSeparation!.palette;
    expect(palette).toHaveLength(3);
    const dots = geometry.paths.filter((p) => p.channel === 'colour-dot');
    expect(new Set(dots.map((p) => p.passId))).toEqual(new Set(palette.map((c) => colourPassId(c.id))));
    if (style !== 'stipple') {
      const lines = geometry.paths.filter((p) => p.channel !== 'colour-dot');
      expect(lines.length).toBeGreaterThan(0);
      expect((await render(style, { addStipple: false })).paths).toEqual(lines);
    }
    expect(
      geometry.paths.every(
        (p) =>
          p.preserveGaps &&
          p.points.length > 1 &&
          p.points.every((q) => q.x >= 4.9999 && q.x <= 75.0001 && q.y >= 4.9999 && q.y <= 45.0001)
      )
    ).toBe(true);
    expect(new Set(geometry.paths.map((p) => p.id)).size).toBe(geometry.paths.length);
    for (const entry of palette) {
      const range = entry.colour === '#dd2b1e' ? [5, 25] : entry.colour === '#11228c' ? [35, 55] : [60, 75];
      // The centre of a dot must be in the assigned colour. Its outer edge may straddle a boundary.
      expect(
        geometry.paths
          .filter((p) => p.passId === colourPassId(entry.id))
          .every((p) => {
            const pad = p.channel === 'colour-dot' ? 0.42 : 0.001;
            return p.points.every((point) => point.x >= range[0]! - pad && point.x <= range[1]! + pad);
          }),
        entry.colour
      ).toBe(true);
    }
  });
  it('shares a dot budget, calibrates each ink and exports independent tool passes', async () => {
    const geometry = await render('stipple', { dotLimit: 1000 });
    expect(geometry.paths).toHaveLength(1000);
    const tools = ensureColourPasses(geometry.colourSeparation!.palette, state.passes, state.pens);
    const docs = generateGCode('Dots', geometry, tools.passes, tools.pens, state.gcode, state.canvas, true);
    expect(docs).toHaveLength(3);
    expect(
      docs.every(
        (d) => d.passId?.startsWith('colour-pass-') && d.content.includes('G1 X') && !/NaN|Infinity/.test(d.content)
      )
    ).toBe(true);
    const pass = tools.passes.at(-1)!;
    const next = { ...state, ...tools, algorithmId: 'raster.stipple-v2' };
    const key = geometryPenKey(next);
    expect(key).toBe(geometryPenKey({ ...state, algorithmId: next.algorithmId }));
    const pens = tools.pens.map((p) => (p.id === pass.penId ? { ...p, widthMm: 0.6 } : p));
    expect(geometryPenKey({ ...next, pens })).not.toBe(key);
    expect((await render('stipple', { dotLimit: 1000 }, { ...tools, pens })).paths).not.toEqual(geometry.paths);
    pass.rasterTransform = { scalePercent: 160, rotationDegrees: 90, offsetXmm: 3, offsetYmm: 2 };
    expect(geometryPenKey(next)).not.toBe(key);
    const rotated = await render('stipple', { dotLimit: 1000 }, tools);
    expect(rotated.paths.filter((p) => p.passId !== pass.id)).toEqual(geometry.paths.filter((p) => p.passId !== pass.id));
    expect(rotated.paths.filter((p) => p.passId === pass.id)).not.toEqual(
      geometry.paths.filter((p) => p.passId === pass.id)
    );
    expect(
      rotated.paths.every((p) => p.points.every((q) => q.x >= 4.9999 && q.x <= 75.0001 && q.y >= 4.9999 && q.y <= 45.0001))
    ).toBe(true);
  });
  it('does not deposit ink on transparent input', async () => {
    expect(
      (await render('stipple', {}, { imageData: { width, height, data: new Uint8ClampedArray(data.length) } })).paths
    ).toEqual([]);
  });
});
