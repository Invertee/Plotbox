import { describe, expect, it } from 'vitest';
import { generateGCode, joinContinuousPaths } from '@plotter/gcode';
import { optimisePathOrder } from '@plotter/geometry';
import type { GCodeSettings, PenProfile, PlotGeometry, PlotPass } from '@plotter/core';

const pens: PenProfile[] = [
  { id: 'black', name: 'Black 03', color: '#000', widthMm: 0.3, zUp: 0, zDown: -10, xyFeed: 2500, zFeed: 600 },
  { id: 'blue', name: 'Blue 05', color: '#00f', widthMm: 0.5, zUp: 1, zDown: -8, xyFeed: 2200, zFeed: 500 },
];
const passes: PlotPass[] = [
  { id: 'p1', name: 'Pass 1', penId: 'black', enabled: true },
  { id: 'p2', name: 'Pass 2', penId: 'blue', enabled: true },
];
const geometry: PlotGeometry = { generator: 'test', generatedAt: '', paths: [
  { id: 'a', layerId: 'l', passId: 'p1', points: [{ x: 10, y: 10 }, { x: 20, y: 20 }] },
  { id: 'b', layerId: 'l', passId: 'p2', points: [{ x: 30, y: 40 }, { x: 50, y: 60 }] },
] };
const settings: GCodeSettings = { origin: 'bottom-left', travelFeed: 5000, parkX: 0, parkY: 0, pauseBetweenPasses: true, pauseCommand: 'M0', includeComments: true };

describe('G-code output', () => {
  it.each([
    { widthMm: 210, heightMm: 148, origin: 'top-left', expected: [[30, 188.75], [50, 208.75]] },
    { widthMm: 210, heightMm: 148, origin: 'bottom-left', expected: [[30, 108.25], [50, 88.25]] },
    { widthMm: 148, heightMm: 210, origin: 'top-left', expected: [[170, 178.75], [150, 198.75]] },
  ] as const)('places the A5 front on A4 with $widthMm mm artwork and $origin origin', ({ widthMm, heightMm, origin, expected }) => {
    const [document] = generateGCode('Card', geometry, [passes[1]!], pens, { ...settings, origin }, {
      preset: 'A5', widthMm, heightMm, greetingCard: true,
    });
    const vertices = document!.content.match(/^G[01] X[\d.]+ Y[\d.]+/gm);
    expect(vertices?.slice(0, 2).map(line => line.slice(3))).toEqual(expect.arrayContaining(expected.map(([x, y]) => `X${x} Y${y}`)));
    expect(vertices?.at(-1)).toBe('G0 X0 Y0');
  });

  it('flips the design within the front before rotating the greeting card sheet', () => {
    const [document] = generateGCode('Card', geometry, [passes[1]!], pens, {
      ...settings, flipVertical: true, rotation: 90,
    }, { preset: 'A5', widthMm: 210, heightMm: 148, greetingCard: true }, true);
    const vertices = document!.content.match(/^G[01] X[\d.]+ Y[\d.]+/gm);
    expect(vertices?.slice(0, 2).map(line => line.slice(3))).toEqual(expect.arrayContaining(['X40.25 Y180', 'X60.25 Y160']));
  });

  it('only imposes a greeting card when enabled on A5', () => {
    for (const page of [
      { preset: 'custom', greetingCard: true },
      { preset: 'A5', greetingCard: false },
    ] as const) {
      const [document] = generateGCode('Card', geometry, [passes[1]!], pens, settings, { ...page, widthMm: 210, heightMm: 148 });
      const [standard] = generateGCode('Card', geometry, [passes[1]!], pens, settings, 148);
      expect(document).toEqual(standard);
    }
  });

  it.each([
    { origin: 'top-left', rotation: 90, flipHorizontal: false, split: false, points: [[170, 30], [150, 50]] },
    { origin: 'bottom-left', rotation: 90, flipHorizontal: false, split: true, points: [[170, 118], [150, 98]] },
    { origin: 'bottom-left', rotation: 270, flipHorizontal: true, split: false, points: [[40, 118], [60, 98]] },
  ] as const)('rotates a rectangular page by $rotation degrees with $origin origin', ({ origin, rotation, flipHorizontal, split, points }) => {
    const [document] = generateGCode('Rotated', geometry, [passes[1]!], pens, {
      ...settings, origin, rotation, flipHorizontal, parkX: 7, parkY: 9,
    }, { widthMm: 148, heightMm: 210 }, split);
    const vertices = document!.content.match(/^G[01] X\d+ Y\d+/gm);
    expect(vertices?.slice(0, 2).map(line => line.slice(3))).toEqual(expect.arrayContaining(points.map(([x, y]) => `X${x} Y${y}`)));
    expect(vertices?.at(-1)).toBe('G0 X7 Y9');
    expect(geometry.paths[1]?.points).toEqual([{ x: 30, y: 40 }, { x: 50, y: 60 }]);
  });

  it.each([
    { origin: 'top-left', horizontal: true, vertical: false, split: false, points: [[118, 40], [98, 60]] },
    { origin: 'top-left', horizontal: false, vertical: true, split: true, points: [[30, 170], [50, 150]] },
    { origin: 'bottom-left', horizontal: true, vertical: true, split: true, points: [[118, 40], [98, 60]] },
  ] as const)('reflects only artwork with $origin origin (horizontal=$horizontal, vertical=$vertical)', ({ origin, horizontal, vertical, split, points }) => {
    const [document] = generateGCode('Flipped', geometry, [passes[1]!], pens, {
      ...settings, origin, flipHorizontal: horizontal, flipVertical: vertical, parkX: 7, parkY: 9,
    }, { widthMm: 148, heightMm: 210 }, split);
    const vertices = document!.content.match(/^G[01] X\d+ Y\d+/gm);
    expect(vertices?.slice(0, 2).map((line) => line.slice(3))).toEqual(expect.arrayContaining(points.map(([x, y]) => `X${x} Y${y}`)));
    expect(vertices?.at(-1)).toBe('G0 X7 Y9');
    expect(geometry.paths[1]?.points).toEqual([{ x: 30, y: 40 }, { x: 50, y: 60 }]);
  });

  it('calculates blade angles from reflected artwork', () => {
    const blade: PenProfile = { ...pens[0]!, mediaType: 'blade', bladeAngleStep: 15 };
    const [document] = generateGCode('Flipped', geometry, [passes[0]!], [blade], {
      ...settings, flipHorizontal: true,
    }, { widthMm: 148, heightMm: 210 });
    expect(document?.content).toContain('Rotate straight blade to 45 degrees from +X');
  });

  it('pauses for manual rotary power only while safely lifted', () => {
    const rotary: PenProfile = { ...pens[0]!, mediaType: 'rotary', name: 'Dremel', zUp: 3, zDown: -0.1, xyFeed: 300, rotaryControl: 'manual' };
    const [document] = generateGCode('Tile', { ...geometry, paths: [geometry.paths[0]!] }, [passes[0]!], [rotary], settings, 100);
    const content = document!.content;
    expect(content).toContain('G0 Z3 F600\n; Switch on rotary tool, then resume\nM0');
    expect(content).toContain('G1 Z-0.1 F600');
    expect(content).toContain('G0 Z3 F600\n; Switch off rotary tool, then resume\nM0\nG0 X0 Y0');
    expect(content).not.toContain('M3');
  });

  it('starts and stops a controller-driven rotary pass with spindle dwell', () => {
    const rotary: PenProfile = { ...pens[0]!, mediaType: 'rotary', name: 'Dremel', zUp: 3, zDown: -0.1, xyFeed: 300, rotaryControl: 'gcode', rotaryRpm: 12000, rotarySpinupSeconds: 2 };
    const [document] = generateGCode('Tile', { ...geometry, paths: [geometry.paths[0]!] }, [passes[0]!], [rotary], settings, 100);
    const content = document!.content;
    expect(content).toContain('G0 Z3 F600\nM3 S12000\nG4 P2');
    expect(content).toContain('G0 Z3 F600\nM5\nG0 X0 Y0');
    expect(() => generateGCode('Tile', { ...geometry, paths: [geometry.paths[0]!] }, [passes[0]!], [{ ...rotary, zUp: -1 }], settings, 100)).toThrow('clearance Z');
  });

  it('parks, lifts and pauses between combined passes', () => {
    const [document] = generateGCode('Demo', geometry, passes, pens, settings, 297, false);
    expect(document?.content).toContain('G21');
    expect(document?.content).toContain('G0 Z0 F600');
    expect(document?.content).toContain('G0 X0 Y0 F5000\n; Change pen\nM0');
    expect(document?.content.endsWith('M2\n')).toBe(true);
  });

  it('creates one independently runnable file per pass', () => {
    const documents = generateGCode('Demo', geometry, passes, pens, settings, 297, true);
    expect(documents).toHaveLength(2);
    expect(documents[0]?.filename).toBe('1-pass-1-demo.gcode');
    expect(documents[1]?.filename).toBe('2-pass-2-demo.gcode');
    expect(documents.every((document) => document.content.includes('G0 X0 Y0 F5000'))).toBe(true);
  });

  it('uses independent lift and plunge feeds when configured on a pen', () => {
    const customPens: PenProfile[] = [{ ...pens[0]!, zUpFeed: 900, zDownFeed: 250 }];
    const customPasses: PlotPass[] = [{ ...passes[0]! }];
    const customGeometry: PlotGeometry = { ...geometry, paths: [geometry.paths[0]!] };
    const [document] = generateGCode('Demo', customGeometry, customPasses, customPens, settings, 297);
    expect(document?.content).toContain('G0 Z0 F900');
    expect(document?.content).toContain('G1 Z-10 F250');
  });

  it('reloads paint from its captured well and maps pressure to Z', () => {
    const paint: PenProfile = {
      ...pens[0]!, name: 'Indigo brush', mediaType: 'paint',
      paintWellX: 220, paintWellY: 18, paintWellZ: -14,
      paintDipDwellSeconds: 0.5, paintReloadDistanceMm: 5,
      paintUsePressure: true, paintMaxPressureZ: -12,
    };
    const paintGeometry: PlotGeometry = { ...geometry, paths: [{
      id: 'paint', layerId: 'l', passId: 'p1', points: [
        { x: 10, y: 10, pressure: 0 },
        { x: 14, y: 10, pressure: 0.5 },
        { x: 20, y: 10, pressure: 1 },
      ],
    }] };

    const [document] = generateGCode('Paint', paintGeometry, [passes[0]!], [paint], settings, 297);

    expect(document?.content.match(/; Reload Indigo brush/g)).toHaveLength(2);
    expect(document?.content).toContain('G0 X220 Y18 F5000');
    expect(document?.content).toContain('G1 Z-14 F600');
    expect(document?.content).toContain('G4 P0.5');
    expect(document?.content).toContain('G1 Z-10 F600');
    expect(document?.content).toContain('Z-11');
    expect(document?.content).toContain('Z-12');
  });

  it('rejects an uncalibrated paint pass before producing unsafe motion', () => {
    const paint: PenProfile = { ...pens[0]!, mediaType: 'paint' };
    expect(() => generateGCode('Paint', { ...geometry, paths: [geometry.paths[0]!] }, [passes[0]!], [paint], settings, 297))
      .toThrow('needs a captured paint well X/Y position and dip Z height');
  });

  it('groups straight-blade cuts by direction and pauses for manual indexing', () => {
    const blade: PenProfile = {
      ...pens[0]!, name: 'Straight lino blade', mediaType: 'blade', bladeAngleStep: 30,
      zDown: -1, xyFeed: 500, zDownFeed: 150,
    };
    const bladeGeometry: PlotGeometry = { ...geometry, paths: [{
      id: 'corner', layerId: 'l', passId: 'p1', points: [
        { x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 },
      ],
    }] };

    const [document] = generateGCode('Lino', bladeGeometry, [passes[0]!], [blade], settings, 297);

    expect(document?.content.match(/M0/g)).toHaveLength(2);
    expect(document?.content).toContain('; Rotate straight blade to 0 degrees from +X');
    expect(document?.content).toContain('; Rotate straight blade to 90 degrees from +X');
    expect(document?.content).toContain('G1 Z-1 F150');
    expect(document?.content.match(/G0 X0 Y0 F5000/g)).toHaveLength(3);
  });

  it('treats opposite straight-blade travel directions as the same blade axis', () => {
    const blade: PenProfile = { ...pens[0]!, mediaType: 'blade', bladeAngleStep: 30 };
    const paths = [
      { id: 'right', layerId: 'l', passId: 'p1', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
      { id: 'left', layerId: 'l', passId: 'p1', points: [{ x: 10, y: 1 }, { x: 0, y: 1 }] },
    ];
    const [document] = generateGCode('Axis', { ...geometry, paths }, [passes[0]!], [blade], settings, 297);
    expect(document?.content.match(/Rotate straight blade/g)).toHaveLength(1);
    expect(document?.content.match(/M0/g)).toHaveLength(1);
  });

  it('lifts a straight blade instead of steering it through a changing tangent', () => {
    const blade: PenProfile = { ...pens[0]!, mediaType: 'blade', bladeAngleStep: 30, zDown: -1 };
    const paths = [{ id: 'shallow-corner', layerId: 'l', passId: 'p1', points: [
      { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0.2 },
    ] }];
    const [document] = generateGCode('No steering', { ...geometry, paths }, [passes[0]!], [blade], settings, 297);
    expect(document?.content.match(/Rotate straight blade/g)).toHaveLength(1);
    expect(document?.content.match(/G1 Z-1 F600/g)).toHaveLength(2);
  });

  it('joins aligned paths separated by a tiny gap, avoiding an unnecessary pen lift', () => {
    const paths = [
      { id: 'a', layerId: 'l', passId: 'p1', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
      { id: 'b', layerId: 'l', passId: 'p1', points: [{ x: 10.08, y: 0 }, { x: 20, y: 0 }] },
    ];
    expect(joinContinuousPaths(paths, 0.1)).toHaveLength(1);
    const [document] = generateGCode('Joined', { ...geometry, paths }, [passes[0]!], [pens[0]!], settings, 297);
    expect(document?.content.match(/G1 Z-10 F600/g)).toHaveLength(1);
    expect(document?.content).toContain('G1 X10.08 Y297 F2500');
  });

  it('does not join nearby paths that turn sharply', () => {
    const paths = [
      { id: 'a', layerId: 'l', passId: 'p1', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
      { id: 'b', layerId: 'l', passId: 'p1', points: [{ x: 10, y: 0.05 }, { x: 10, y: 10 }] },
    ];
    expect(joinContinuousPaths(paths, 0.1)).toHaveLength(2);
  });

  it('orders a large path collection without losing or duplicating paths', () => {
    const paths = Array.from({ length: 10_000 }, (_, index) => ({
      id: `path-${index}`,
      layerId: 'l',
      passId: 'p1',
      points: [
        { x: (index * 37) % 297, y: (index * 53) % 210 },
        { x: (index * 37) % 297 + 0.1, y: (index * 53) % 210 + 0.1 },
      ],
    }));
    let finalProgress: [number, number] | undefined;
    const ordered = optimisePathOrder(paths, { x: 0, y: 0 }, (completed, total) => { finalProgress = [completed, total]; });
    expect(ordered).toHaveLength(paths.length);
    expect(new Set(ordered.map((path) => path.id)).size).toBe(paths.length);
    expect(finalProgress).toEqual([paths.length, paths.length]);
  });

  it('assembles G-code above the JavaScript argument-stack limit', () => {
    const paths = Array.from({ length: 30_000 }, (_, index) => ({
      id: `large-${index}`,
      layerId: 'l',
      passId: 'p1',
      points: [
        { x: index % 297, y: Math.floor(index / 297) % 210 },
        { x: index % 297 + 0.01, y: Math.floor(index / 297) % 210 + 0.01 },
      ],
    }));
    const [document] = generateGCode('Large map', { ...geometry, paths }, [passes[0]!], [pens[0]!], { ...settings, pathJoinTolerance: 0 }, 297);
    expect(document?.filename).toBe('large-map.gcode');
    expect(document?.content).toContain('G0 X0 Y297 F5000');
    expect(document?.content.endsWith('M2\n')).toBe(true);
  });

  it('omits invalid TurtleToy coordinates without joining across them', () => {
    const corruptGeometry = { ...geometry, paths: [{
      id: 'corrupt',
      layerId: 'l',
      passId: 'p1',
      points: [
        { x: 10, y: 10 },
        { x: 20, y: 20 },
        { x: null, y: null },
        { x: 30, y: 30 },
        { x: 40, y: 40 },
      ],
    }] } as unknown as PlotGeometry;

    const [document] = generateGCode('Recovered', corruptGeometry, [passes[0]!], [pens[0]!], settings, 297);

    expect(document?.content).not.toContain('null');
    expect(document?.content).toContain('G1 X20 Y277 F2500');
    expect(document?.content).toContain('G1 X40 Y257 F2500');
    expect(document?.content.match(/G1 Z-10 F600/g)).toHaveLength(2);
  });
});
