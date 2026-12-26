import { describe, expect, it } from 'vitest';
import { VICTORIAN_LONDON, buildIsometricMaze, generateIsometricMaze } from '@plotter/algorithms';
import { createDefaultState } from '@plotter/core';
import { generateGCode } from '@plotter/gcode';
import { londonPens } from '../apps/web/src/components/londonPens';

const canvas = { preset: 'A4' as const, orientation: 'landscape' as const, widthMm: 297, heightMm: 210, marginMm: 10 };
const london = { ...VICTORIAN_LONDON, columns: 5, rows: 5, seed: 41872 };
const draw = (options = {}) => generateIsometricMaze(canvas, { ...london, ...options }, ['ink', 'red', 'gold']).paths;

describe('Victorian London', () => {
  it('keeps the seeded maze and uses one ink by default', () => {
    expect(buildIsometricMaze(london).solution).toEqual(buildIsometricMaze({ ...london, blockStyle: 'classic' }).solution);
    const paths = draw();
    expect(paths.every((path) => path.passId === 'ink')).toBe(true);
    const channels = new Set(paths.map((p) => p.channel));
    for (const key of [
      'kerbs',
      'pavement',
      'cobbles',
      'slate',
      'windows',
      'factory',
      'gaslamp',
      'lamplight',
      'shadow',
      'railway',
      'parapet',
      'carriage',
      'train',
      'steam',
    ])
      expect(channels.has(key), key).toBe(true);
    const coloured = draw({ buildingInks: 'both' });
    expect(coloured.length).toBe(paths.length);
    expect(
      coloured.every((p) => p.passId === (p.channel === 'brick' ? 'red' : p.channel === 'lamplight' ? 'gold' : 'ink'))
    ).toBe(true);
    expect(coloured.map((p) => p.points)).toEqual(paths.map((p) => p.points));
  });

  it('can keep the arches alone or open up the streets for a plan view', () => {
    const arches = draw({ railway: 'arches', gasLamps: 0, walkers: false, industry: 0 });
    expect(arches.some((p) => p.channel === 'railway')).toBe(true);
    expect(arches.some((p) => p.channel === 'parapet')).toBe(true);
    expect(arches.every((p) => !['gaslamp', 'walker', 'train', 'carriage', 'factory', 'steam'].includes(p.channel!))).toBe(
      true
    );
    const plan = draw({ railway: 'none', elevation: 90, rotation: 0, showEndpoints: true, showSolution: true });
    expect(plan.some((p) => p.channel === 'solution')).toBe(true);
    expect(plan.some((p) => p.channel === 'endpoints')).toBe(true);
    expect(plan.every((p) => !['railway', 'parapet', 'carriage', 'train', 'smoke', 'steam'].includes(p.channel!))).toBe(
      true
    );
  });

  it('upgrades the old station setting to an open train with carriages on the smallest map', () => {
    const paths = draw({ columns: 4, rows: 4, railway: 'station', elevation: 32, rotation: 20 });
    expect(paths.some((p) => p.channel === 'station')).toBe(false);
    for (const channel of ['parapet', 'carriage', 'train', 'steam']) {
      expect(
        paths.some((p) => p.channel === channel),
        channel
      ).toBe(true);
    }
    expect(paths.every((p) => p.points.every(({ x, y }) => x >= 10 && y >= 10 && x <= 287 && y <= 200))).toBe(true);
  });

  it('retains street paving in daylight, leaving the indicated solution clear', () => {
    const day = { night: 0, elevation: 90, rotation: 0, railway: 'none' };
    const stones = (solution: boolean) => draw({ ...day, showSolution: solution }).filter((p) => p.channel === 'cobbles');
    const ordinary = stones(false);
    expect(ordinary.length).toBeGreaterThan(0);
    expect(stones(true).length).toBeLessThan(ordinary.length);
  });

  it('clips all inks to safe margins at an oblique angle', () => {
    const paths = draw({ fillPage: true, rotation: 137, blockWidth: 125, buildingInks: 'both', heightScale: 2 });
    expect(paths.length).toBeGreaterThan(400);
    expect(paths.every((p) => p.points.every(({ x, y }) => x >= 10 && x <= 287 && y >= 10 && y <= 200))).toBe(true);
  });

  it('exports only the chosen accent passes and remembers pen edits', () => {
    const state = createDefaultState('generative', canvas);
    const both = londonPens(state, { ...london, buildingInks: 'both' });
    const brick = both.pens.find((p) => p.id === 'london-brick')!;
    brick.color = '#a73733';
    for (const [buildingInks, count] of [
      ['both', 2],
      ['brick', 1],
      ['mono', 0],
    ] as const) {
      const settings = { ...london, buildingInks };
      const { pens, passes } = londonPens(both, settings);
      expect(pens.find((p) => p.id === brick.id)?.color).toBe(brick.color);
      const geometry = generateIsometricMaze(
        canvas,
        settings,
        passes.map((p) => p.id)
      );
      const docs = generateGCode('London', geometry, passes, pens, state.gcode, canvas, true);
      expect(docs.map((d) => d.passId)).toEqual([state.passes[0]!.id, ...['london-brick', 'london-lamp'].slice(0, count)]);
      expect(docs.every((d) => d.content.endsWith('M2\n') && !/NaN|Infinity/.test(d.content))).toBe(true);
    }
    expect(londonPens(both, { blockStyle: 'classic' })).toEqual({ passes: state.passes, pens: state.pens });
  });
});
