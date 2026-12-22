import drawland from 'drawland';
import { writeFileSync } from 'node:fs';

// City Grain uses Drawland's Futural. Flanking Hs give us a fixed baseline
// and the exact advance of the middle character, including its side bearings.
const glyphs = {};
const alphabet = Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 32)).join('');
const latin = Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 161)).join('');
const round = n => Number(n.toFixed(4));
for (const char of alphabet + latin + '€–—’‘“”ŒœŸ') {
  const graph = new drawland.Graph();
  graph.output({ lat: 0, lng: 0, width: 200, height: 100, scale: 1000 });
  graph.draw({ id: 'sample', from: graph.lines.text({ at: [100, 50], text: 'H' + char + 'H', size: 21, font: 'futural' }) });
  const { svg } = await drawland.draw({ profile: graph });
  const strokes = [...svg.matchAll(/<polyline points="([^"]+)"/g)].map(match =>
    match[1].split(' ').map(pair => pair.split(',').map(Number)));
  const [left, top] = strokes[0][0];
  const advance = round(strokes.at(-3)[0][0] - left - 22);
  const path = strokes.slice(3, -3).map(stroke => stroke.map(([x, y], i) =>
    (i ? 'L' : 'M') + round(x - left - 18) + ' ' + round(top + 21 - y)).join('')).join('');
  if (path || char === ' ') glyphs[char] = { advance, path };
}
writeFileSync('packages/algorithms/src/futural.json', JSON.stringify({ lineHeight: 34, glyphs }, null, 2) + '\n');
