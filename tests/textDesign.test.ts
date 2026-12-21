import { describe, expect, it } from 'vitest';
import { algorithmDefaults, generateTextDesign, TEXT_DESIGN } from '@plotter/algorithms';
import type { CanvasSettings, PlotGeometry } from '@plotter/core';

const canvas: CanvasSettings = { preset: 'A5', orientation: 'portrait', widthMm: 148, heightMm: 210, marginMm: 10 };
const defaults = algorithmDefaults(TEXT_DESIGN.id);

function bounds(geometry: PlotGeometry) {
  const points = geometry.paths.flatMap((path) => path.points);
  return {
    left: Math.min(...points.map((point) => point.x)), right: Math.max(...points.map((point) => point.x)),
    top: Math.min(...points.map((point) => point.y)), bottom: Math.max(...points.map((point) => point.y)),
  };
}

describe('text design', () => {
  it('plots distinct, finite strokes for each bundled typeface', async () => {
    const typefaces = TEXT_DESIGN.controls.find((control) => control.key === 'typeface')!.optionGroups!.flatMap((group) => group.options);
    const samples = await Promise.all(typefaces.map(({ value }) => generateTextDesign(canvas, { ...defaults, text: 'Joyeux Noël! 123', typeface: value }, ['ink'])));
    for (const sample of samples) {
      expect(sample.paths.length).toBeGreaterThan(12);
      expect(sample.paths.every((path) => path.passId === 'ink' && path.preserveGaps && path.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))).toBe(true);
    }
    expect(new Set(samples.map(({ paths }) => JSON.stringify(paths))).size).toBe(typefaces.length);
  });

  it('uses physical cap height and aligns the plotted ink within the margins', async () => {
    const settings = { ...defaults, text: 'H', sizeMm: 12 };
    const left = bounds(await generateTextDesign(canvas, { ...settings, alignment: 'left', verticalAlignment: 'top' }, []));
    const centre = bounds(await generateTextDesign(canvas, settings, []));
    const right = bounds(await generateTextDesign(canvas, { ...settings, alignment: 'right', verticalAlignment: 'bottom' }, []));
    expect(left.top).toBeCloseTo(10);
    expect(left.left).toBeCloseTo(10);
    expect(left.bottom - left.top).toBeCloseTo(12);
    expect((centre.left + centre.right) / 2).toBeCloseTo(74);
    expect((centre.top + centre.bottom) / 2).toBeCloseTo(105);
    expect(right.right).toBeCloseTo(138);
    expect(right.bottom).toBeCloseTo(200);
  });

  it('wraps words, preserves blank lines and fits oversize text inside the margins', async () => {
    const settings = { ...defaults, alignment: 'left', verticalAlignment: 'top', sizeMm: 30 };
    const wrapped = await generateTextDesign(canvas, { ...settings, text: 'Happy Birthday' }, []);
    const explicit = await generateTextDesign(canvas, { ...settings, text: 'Happy\nBirthday' }, []);
    expect(wrapped.paths).toEqual(explicit.paths);
    const separated = bounds(await generateTextDesign(canvas, { ...settings, text: 'Happy\n\nBirthday' }, []));
    expect(separated.bottom).toBeGreaterThan(bounds(wrapped).bottom);
    const oversized = bounds(await generateTextDesign(canvas, { ...settings, text: 'Birthday\n'.repeat(20), sizeMm: 120 }, []));
    expect(oversized.right).toBeLessThanOrEqual(138.001);
    expect(oversized.bottom).toBeCloseTo(200);
  });

  it('returns no paths for empty text and uses a visible replacement for unsupported characters', async () => {
    expect((await generateTextDesign(canvas, { text: '  \r\n ' }, [])).paths).toEqual([]);
    expect((await generateTextDesign(canvas, { text: '🎁' }, [])).paths).toEqual((await generateTextDesign(canvas, { text: '?' }, [])).paths);
  });
});
