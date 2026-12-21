import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { algorithmDefaults, generateLinearBlocks } from '../packages/algorithms/src/index';

// A synthetic grayscale still life makes this preview reproducible without a
// photograph or a network dependency. All outputs use the real plot geometry.
const out = 'artifacts/linear-blocks';
mkdirSync(out, { recursive: true });
const width = 160;
const height = 220;
const bounds = { minX: 10, minY: 10, maxX: width - 10, maxY: height - 10 };
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const sample = (x: number, y: number) => {
  const u = (x - 10) / 140;
  const v = (y - 10) / 200;
  let value = v < 0.72 ? 240 - 35 * v : 205 + 25 * (v - 0.72);
  const shadow = Math.exp(-(((u - 0.52) / 0.31) ** 2 + ((v - 0.745) / 0.04) ** 2));
  value -= shadow * 155;
  const spheres = [{ x: 0.42, y: 0.48, radius: 0.3 }, { x: 0.74, y: 0.65, radius: 0.12 }];
  for (const sphere of spheres) {
    const nx = (u - sphere.x) / sphere.radius;
    const ny = (v - sphere.y) / (sphere.radius * 0.7);
    if (nx * nx + ny * ny > 1) continue;
    const nz = Math.sqrt(1 - nx * nx - ny * ny);
    value = 18 + 215 * Math.max(0, -0.55 * nx - 0.55 * ny + 0.62 * nz);
  }
  return clamp(value, 0, 255);
};

const scale = 6;
function bitmap() {
  const png = new PNG({ width: width * scale, height: height * scale });
  png.data.fill(255);
  return png;
}
const source = bitmap();
for (let y = 10 * scale; y < (height - 10) * scale; y++) {
  for (let x = 10 * scale; x < (width - 10) * scale; x++) {
    const offset = (y * source.width + x) * 4;
    const tone = Math.round(sample(x / scale, y / scale));
    source.data[offset] = source.data[offset + 1] = source.data[offset + 2] = tone;
  }
}
writeFileSync(`${out}/source.png`, PNG.sync.write(source));
const passColours: Record<string, [number, number, number]> = { 'pass-1': [20, 20, 20], red: [164, 53, 51], blue: [43, 94, 134] };
const penOverrides = JSON.stringify(Object.fromEntries(Array.from({ length: 100 }, (_, index) => [index, { passId: ['pass-1', 'red', 'blue'][index % 3] }])));

for (const [name, settings] of [
  ['alternating', { ...algorithmDefaults('raster.linear-blocks') }],
  ['randomised', { ...algorithmDefaults('raster.linear-blocks'), sectionCount: 5, angleMode: 'random', angleVariation: 35, seed: 82 }],
  ['mosaic', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'mosaic' }],
  ['mosaic-mixed', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'mosaic', mosaicCount: 40, mosaicMixStyles: true, mosaicVariation: 0.6 }],
  ['mosaic-pens', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'mosaic', mosaicOverrides: penOverrides }],
  ['circles-aligned', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'circle', shapePacking: 'aligned', style: 'waves', frequency: 10, mosaicOverrides: penOverrides }],
  ['circles-staggered', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'circle', shapePacking: 'staggered', style: 'waves', frequency: 10, mosaicOverrides: penOverrides }],
  ['triangles-aligned', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'triangle', shapePacking: 'aligned', style: 'waves', frequency: 10, mosaicOverrides: penOverrides }],
  ['triangles-staggered', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'triangle', shapePacking: 'staggered', style: 'waves', frequency: 10, mosaicOverrides: penOverrides }],
  ['hexagons-aligned', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'hexagon', shapePacking: 'aligned', style: 'waves', frequency: 10, mosaicPenMode: 'alternating' }],
  ['hexagons-honeycomb', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'hexagon', shapePacking: 'staggered', style: 'waves', frequency: 10, mosaicPenMode: 'alternating' }],
  ['squares-aligned', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'square', shapePacking: 'aligned', style: 'waves', frequency: 10, mosaicPenMode: 'alternating' }],
  ['squares-brick', { ...algorithmDefaults('raster.linear-blocks'), sectionAxis: 'shapes', sectionShape: 'square', shapePacking: 'staggered', style: 'waves', frequency: 10, mosaicPenMode: 'random', mosaicPenSeed: 579331 }],
] as const) {
  const start = performance.now();
  const geometry = generateLinearBlocks(bounds, settings, sample, Object.keys(passColours));
  const png = bitmap();
  const radius = 0.3 * scale / 2;
  for (const path of geometry.paths) for (let index = 1; index < path.points.length; index++) {
    const colour = passColours[path.passId] ?? passColours['pass-1']!;
    const a = path.points[index - 1]!;
    const b = path.points[index]!;
    const ax = a.x * scale; const ay = a.y * scale;
    const bx = b.x * scale; const by = b.y * scale;
    const dx = bx - ax; const dy = by - ay;
    const square = dx * dx + dy * dy;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - radius)); y <= Math.min(png.height - 1, Math.ceil(Math.max(ay, by) + radius)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - radius)); x <= Math.min(png.width - 1, Math.ceil(Math.max(ax, bx) + radius)); x++) {
        const t = square ? clamp(((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / square, 0, 1) : 0;
        const distance = Math.hypot(x + 0.5 - ax - t * dx, y + 0.5 - ay - t * dy);
        const coverage = clamp(radius + 0.5 - distance, 0, 1);
        const offset = (y * png.width + x) * 4;
        for (let channel = 0; channel < 3; channel++) png.data[offset + channel] = Math.min(png.data[offset + channel]!, Math.round(255 - coverage * (255 - colour[channel]!)));
      }
    }
  }
  writeFileSync(`${out}/${name}.png`, PNG.sync.write(png));
  writeFileSync(`${out}/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><g fill="none" stroke-width="0.3" stroke-linejoin="round" stroke-linecap="round">${geometry.paths.map(path => `<polyline stroke="rgb(${passColours[path.passId] ?? passColours['pass-1']})" points="${path.points.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' ')}"/>`).join('')}</g></svg>`);
  console.log(`${name}: ${geometry.paths.length} paths, ${geometry.paths.reduce((sum, path) => sum + path.points.length, 0)} points; generated and rendered in ${Math.round(performance.now() - start)} ms`);
}
