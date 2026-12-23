import type { FaceParts } from './index';
import { Pen, type Stroke } from './ink';
import { hatRegion } from './accents';

interface FaceOptions {
  height: number;
  scale: number;
  nib: number;
  exaggeration: number;
  colourHat?: boolean;
}

type Random = (salt: number) => number;

function extent(strokes: Stroke[]) {
  let min = Infinity, max = -Infinity;
  for (const stroke of strokes) for (const { y } of stroke.points) {
    min = Math.min(min, y);
    max = Math.max(max, y);
  }
  return { min, max, height: max - min };
}

function position(strokes: Stroke[], scale: number, offset: number) {
  for (const stroke of strokes) for (const point of stroke.points) {
    point.y = point.y * scale + offset;
  }
}

function drawFeatures(p: Pen, parts: FaceParts, random: Random, exaggeration: number) {
  const { glasses } = parts;
  const vary = (salt: number) => (2 * random(salt) - 1) * exaggeration;
  const gaze = 2 * random(4) - 1;
  const separation = glasses ? 25 : 26 + 3 * vary(5);
  const eyeSize = glasses ? 0.65 : 1 + vary(6) * 0.2;
  const eyeHeight = glasses ? 0.57 : 1 + vary(7) * 0.25;
  const tilt = vary(8);
  const clearance = Math.max(5, Math.min(9, 2 * p.nib));
  let lowestEye = 0;
  for (const side of [-1, 1]) {
    const eye = p.at(separation * side, side * tilt * 2, side, 1);
    const skew = side * vary(9);
    const eyeStart = p.strokes.length;
    parts.eyes(eye.at(0, 0, eyeSize, eyeHeight * (1 + 0.12 * skew), tilt * 0.1), side * gaze, side < 0);
    const iris = p.strokes[eyeStart];
    if (iris) iris.accent = 'eye';
    const frameStart = p.strokes.length;
    glasses?.(eye.at(0, 0, 1, 1.14));
    if (glasses && p.strokes[frameStart]) p.strokes[frameStart]!.accent = 'frame';
    const eyeBox = extent(p.strokes.slice(eyeStart));
    lowestEye = Math.max(lowestEye, eyeBox.max);
    const browStart = p.strokes.length;
    const browY = (glasses ? -29 : -25) + skew * 4;
    parts.brows(eye.at(0, browY, 1 + 0.12 * vary(10), 1, vary(11) * 0.22 + skew * 0.17));
    const brow = p.strokes.slice(browStart);
    position(brow, 1, Math.min(0, eyeBox.min - clearance - extent(brow).max));
  }
  if (glasses) {
    p.path(-8, -2 - tilt * 2).q(0, -10, 8, -2 + tilt * 2);
  }

  const start = p.strokes.length;
  const noseY = glasses ? 16 : Math.max(-2, lowestEye - 11);
  parts.nose(p.at(0, noseY, 0.97 + 0.09 * vary(12), 1 + 0.28 * vary(13), 0.055 * vary(14)));
  const nose = extent(p.strokes.slice(start));
  let lipLine = nose.max + Math.max(clearance, 11 + 5 * vary(19));
  if (parts.cheeks) {
    const markStart = p.strokes.length;
    for (const side of [-1, 1]) {
      const first = p.strokes.length;
      parts.cheeks(p.at(33 * side, 0, side, 1, vary(37) * 0.1));
      if (p.strokes[first]) p.strokes[first]!.accent = 'accessory';
    }
    const marks = p.strokes.slice(markStart);
    const box = extent(marks);
    const y = lowestEye + clearance;
    position(marks, 1, y - box.min);
    lipLine = Math.max(lipLine, y + box.height + clearance);
  }
  const lips = p.strokes.length;
  parts.mouth(p.at(5 * vary(15), 0, 1 + 0.18 * vary(16), 1 + 0.22 * vary(17), 0.24 * vary(18)));
  const mouth = p.strokes.slice(lips);
  position(mouth, 1, lipLine - extent(mouth).min);
}

function expression(p: Pen, parts: FaceParts, random: Random, exaggeration: number, available: number) {
  const vary = (salt: number) => (2 * random(salt) - 1) * exaggeration;
  const fitHeight = (height: number) =>
    Math.min(1.18, Math.max(1 + 0.1 * vary(30), available * 0.62 / height), (available - 16) / height);
  drawFeatures(p, parts, random, exaggeration);
  let box = extent(p.strokes);
  let fit = fitHeight(box.height);
  if (fit < 0.85) {
    // Re-evaluate optional marks for the actual clearance on a short face.
    p = new Pen(p.nib / fit, p.tolerance);
    drawFeatures(p, parts, random, exaggeration);
    box = extent(p.strokes);
    fit = fitHeight(box.height);
  }
  const extra = available - fit * box.height - 16;
  position(p.strokes, fit, 8 + extra * (0.37 + 0.25 * vary(31)) - box.min * fit);
  return p.strokes;
}

// Each face has one continuous silhouette. The ears replace a section of the
// cheek, and the hair and chin share the same endpoints as the sides.
export function drawFace(parts: FaceParts, random: Random, options: FaceOptions) {
  const { nib, scale, height, exaggeration } = options;
  const pen = () => new Pen(nib, Math.min(0.45, 0.035 / scale));
  const top = pen(), bottom = pen();
  const outline = parts.top(top);
  const chin = parts.chin(bottom);
  const above = -extent(top.strokes).min, below = extent(bottom.strokes).max;
  const topHeight = Math.min(above, height * 0.34), chinHeight = Math.min(below, height * 0.16);
  const inside = height - topHeight - chinHeight;
  position(top.strokes, topHeight / above, 0);
  position(bottom.strokes, chinHeight / below, inside);

  const earY = inside * (0.49 + exaggeration * (random(32) - 0.5) * 0.45);
  const earSize = Math.min(1, inside / 86) * (0.8 + random(33) * 0.2);
  const sides = pen();
  const ear = (side: number) => parts.ears(sides.at(50 * side, earY, side * earSize, earSize));
  const right = ear(1), left = ear(-1);
  for (const earring of sides.strokes) if (earring.closed) earring.accent = 'accessory';
  if (options.colourHat) hatRegion(top, outline);
  outline.points.push(...right.points, ...chin.points.reverse(), ...left.points.reverse());
  outline.close();
  const features = expression(pen(), parts, random, exaggeration, inside);
  const strokes = [
    outline, ...top.strokes.filter(s => s !== outline), ...bottom.strokes.filter(s => s !== chin),
    ...sides.strokes.filter(s => s !== left && s !== right), ...features,
  ];

  // Warp shared coordinates together, keeping joins intact and avoiding the
  // scratchy double outlines of a second pass over a small face.
  const flip = random(34) < 0.5 ? 1 : -1;
  const phase = random(35) * Math.PI * 2;
  const swing = 0.32 + exaggeration * 0.58;
  for (const stroke of strokes) {
    const points = stroke.points.splice(0);
    points.forEach((a, i) => {
      const b = points[i + 1] ?? (stroke.closed ? points[0]! : a);
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
      for (let j = 0; j < steps; j++) {
        const x = a.x + (b.x - a.x) * j / steps, y = a.y + (b.y - a.y) * j / steps;
        stroke.points.push({
          x: flip * (x + swing * (Math.sin(y / 27 + phase) + 0.35 * Math.sin(y / 8 + x / 11))),
          y: y + swing * (Math.sin(x / 17 + phase) + 0.4 * Math.cos(y / 9 - x / 7)),
        });
      }
    });
  }
  const box = extent(strokes);
  position(strokes, height / box.height, -box.min * height / box.height);
  return strokes;
}
