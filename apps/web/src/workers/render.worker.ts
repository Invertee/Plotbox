/// <reference lib="webworker" />
import type { ProjectMode, ProjectState, TerrainData, ReliefSettings, PlotLayer, IsometricSettings, IsometricGlyph, CanvasSettings, ColourSeparationSettings, PenProfile, PlotPass, PlotGeometry, PlotPath, Point, PreprocessSettings, RasterPlacementSettings, TurtlePlacementSettings } from '@plotter/core';
import { calculateImagePlacement, drawableBounds, clipLine, passTransform } from '@plotter/geometry';
import { generateRelief, generateIsometric, addPaintPressure, generateSpiroglyph, generateSpiralBlocks, generateScanlines, generateColourSeparation, generateColourTonalAreaFill, generateScribbleColourUnderlay, generateTonalAreaFill, traceRasterContours, generateContinuousScribble, generateStraightLinePortrait } from '@plotter/algorithms';
import { turtleDraw } from 'turtletoy';
import { turtleDrawings, type TurtlePassDrawing } from '@plotter/core';
import { tonalStipple, isColourVariant, generateColourRaster, INK_TRACE, generateInkTrace } from '@plotter/algorithms';

import { FACE_GENERATOR, generateFaces, GLYPHSCAPE, generateGlyphscape, TEXT_DESIGN, generateTextDesign } from '@plotter/algorithms';
import { generateAlgorithm, generateVectorLayers, generateMapTitle, generateMapAnnotations, maskPathsBehindMapAnnotations, maskPathsBehindMapTitle, generateLinearBlocks } from '@plotter/algorithms';

type Job = {
  terrain?: TerrainData;
  relief?: Partial<ReliefSettings>;
  layers: PlotLayer[];
  mode: ProjectMode;
  mapTitle: ProjectState['mapTitle'];
  annotations: ProjectState['mapAnnotations'];
  bounds: ProjectState['mapSettings']['bounds'];
  isometric?: IsometricSettings;
  isometricGlyphs?: IsometricGlyph[];
  jobId: number;
  algorithmId: string;
  canvas: CanvasSettings;
  settings: Record<string, number | string | boolean>;
  preprocess: PreprocessSettings;
  rasterPlacement: RasterPlacementSettings;
  turtlePlacement: TurtlePlacementSettings;
  passIds: string[];
  imageData?: ImageData;
  colourSeparation?: ColourSeparationSettings;
  passes: PlotPass[];
  pens: PenProfile[];
};

const scope = self as unknown as DedicatedWorkerGlobalScope;
let lastStage = '';
let lastUpdate = 0;
let lastValue = 0;
function progress(jobId: number, value: number, message: string) {
  const now = performance.now();
  if (message === lastStage && now - lastUpdate < 50 && value - lastValue < 0.1 && value < 1) return;
  lastStage = message;
  lastUpdate = now;
  lastValue = value;
  scope.postMessage({ type: 'progress', jobId, value, message });
}
const numberSetting = (settings: Job['settings'], key: string, fallback: number) => Number(settings[key] ?? fallback);
const stringSetting = (settings: Job['settings'], key: string, fallback: string) => String(settings[key] ?? fallback);
const clamp = (value: number, minimum = 0, maximum = 1) => Math.max(minimum, Math.min(maximum, value));

function markPaths(x: number, y: number, size: number, style: string): Point[][] {
  const radius = Math.max(0.025, size / 2);
  if (style === 'cross') {
    const arm = radius * 0.8;
    return [
      [{ x: x - arm, y: y - arm }, { x: x + arm, y: y + arm }],
      [{ x: x - arm, y: y + arm }, { x: x + arm, y: y - arm }],
    ];
  }
  if (style === 'ring') {
    return [Array.from({ length: 13 }, (_, index) => {
      const angle = index / 12 * Math.PI * 2;
      return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius };
    })];
  }
  // Plotters need a tiny pen-down move to make a reliably visible single dot.
  return [[{ x: x - 0.01, y }, { x: x + 0.01, y }]];
}

function mulberry32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function preprocessImage(image: ImageData, options: PreprocessSettings): Float32Array {
  const result = new Float32Array(image.width * image.height);
  const contrast = (259 * (options.contrast + 255)) / (255 * (259 - options.contrast));
  for (let i = 0; i < result.length; i += 1) {
    const offset = i * 4;
    let value = (image.data[offset]! * 0.2126 + image.data[offset + 1]! * 0.7152 + image.data[offset + 2]! * 0.0722);
    value = contrast * (value - 128) + 128 + options.brightness;
    value = 255 * Math.pow(Math.max(0, Math.min(255, value)) / 255, 1 / Math.max(0.05, options.gamma));
    result[i] = options.invert ? 255 - value : value;
  }
  const radius = Math.min(8, Math.max(0, Math.round(options.blur)));
  if (!radius) return result;
  const blurred = new Float32Array(result.length);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      let total = 0;
      let count = 0;
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const px = x + dx;
          const py = y + dy;
          if (px >= 0 && px < image.width && py >= 0 && py < image.height) { total += result[py * image.width + px]!; count += 1; }
        }
      }
      blurred[y * image.width + x] = total / count;
    }
  }
  return blurred;
}

function simplifyPath(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2 || tolerance <= 0) return points;
  const squaredTolerance = tolerance * tolerance;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const ranges: [number, number][] = [[0, points.length - 1]];
  while (ranges.length) {
    const [first, last] = ranges.pop()!;
    const start = points[first]!;
    const end = points[last]!;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    let furthest = first;
    let maximumDistance = squaredTolerance;
    for (let index = first + 1; index < last; index += 1) {
      const point = points[index]!;
      const progress = lengthSquared ? clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared) : 0;
      const offsetX = point.x - (start.x + progress * dx);
      const offsetY = point.y - (start.y + progress * dy);
      const distance = offsetX * offsetX + offsetY * offsetY;
      if (distance > maximumDistance) { maximumDistance = distance; furthest = index; }
    }
    if (furthest !== first) {
      keep[furthest] = 1;
      ranges.push([first, furthest], [furthest, last]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

function pathLength(points: Point[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) length += Math.hypot(points[index]!.x - points[index - 1]!.x, points[index]!.y - points[index - 1]!.y);
  return length;
}

function rasterGeometry(job: Job, prepared?: Float32Array): PlotGeometry {
  if (!job.imageData) throw new Error('Import an image before running a raster algorithm.');
  if (job.algorithmId === 'raster.colour-separation') {
    progress(job.jobId, 0.1, 'Separating colours and connected regions');
    return generateColourSeparation(job.imageData, job.canvas, job.rasterPlacement, job.settings, job.colourSeparation, job.passes, job.pens,
      job.mode === 'engraving' ? { defaultTreatment: { fill: 'solid', outline: true } } : {});
  }
  if (!prepared) progress(job.jobId, 0.04, 'Preprocessing image');
  const luminance = prepared ?? preprocessImage(job.imageData, job.preprocess);
  const { width, height } = job.imageData;
  const bounds = drawableBounds(job.canvas.widthMm, job.canvas.heightMm, job.canvas.marginMm);
  const drawWidth = bounds.maxX - bounds.minX;
  const drawHeight = bounds.maxY - bounds.minY;
  const placement = calculateImagePlacement(width, height, bounds, job.rasterPlacement);
  if (isColourVariant(job.algorithmId)) {
    return generateColourRaster({
      algorithmId: job.algorithmId, image: job.imageData, luminance, bounds, placement,
      passes: job.passes, pens: job.pens, settings: job.settings, threshold: job.preprocess.threshold,
      draw: (style, tones) => rasterGeometry({ ...job, algorithmId: style }, tones),
      progress: (value, message) => progress(job.jobId, value, message),
    });
  }
  const drawingPassIds = job.passes.filter(pass => !pass.id.startsWith('scribble-colour-pass-')).map(pass => pass.id);
  const primary = drawingPassIds[0] ?? job.passIds[0] ?? 'pass-1';
  const secondary = drawingPassIds[1] ?? primary;
  if (job.algorithmId === INK_TRACE.id) {
    const pass = job.passes.find(item => item.id === primary);
    return generateInkTrace({
      width, height, luminance, rgba: job.imageData.data, bounds, placement, passId: primary,
      penWidth: job.pens.find(pen => pen.id === pass?.penId)?.widthMm ?? 0.3,
      threshold: job.preprocess.threshold, settings: job.settings,
      progress: (value, message) => progress(job.jobId, value, message),
    });
  }
  const paths: PlotPath[] = [];
  let pathIndex = 0;
  const sample = (x: number, y: number) => {
    if (x < placement.x || x > placement.x + placement.width || y < placement.y || y > placement.y + placement.height) return 255;
    const px = Math.max(0, Math.min(width - 1, Math.round(((x - placement.x) / placement.width) * (width - 1))));
    const py = Math.max(0, Math.min(height - 1, Math.round(((y - placement.y) / placement.height) * (height - 1))));
    return luminance[py * width + px] ?? 255;
  };
  const addPath = (points: Point[], passId = primary, channel = 'primary') => {
    if (points.length > 1) paths.push({ id: `raster-${pathIndex++}`, points, passId, layerId: 'layer-1', channel });
  };
  const addMark = (x: number, y: number, size: number, style: string, passId = primary, channel = 'primary') => {
    markPaths(x, y, size, style).forEach((points) => addPath(points, passId, channel));
  };
  // Keep the dot-based modes continuous. A hard `sample < threshold` cutoff is
  // suitable for hatching, but leaves stipples/dither almost empty after a bright
  // gamma adjustment. Raising the threshold now increases the tonal density.
  const toneAt = (x: number, y: number) => prepared
    ? clamp(1 - sample(x, y) / 255) ** (2 ** ((128 - job.preprocess.threshold) / 128))
    : clamp((255 - sample(x, y)) / Math.max(10, 255 - job.preprocess.threshold));
  const hatch = (angleDegrees: number, spacing: number, cutoff: number, passId = primary, channel = 'primary') => {
    const angle = angleDegrees * Math.PI / 180;
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    const normal = { x: -direction.y, y: direction.x };
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const extent = Math.hypot(drawWidth, drawHeight);
    let row = 0;
    for (let offset = -extent; offset <= extent; offset += Math.max(0.25, spacing)) {
      let current: Point[] = [];
      for (let distance = -extent; distance <= extent; distance += prepared ? 0.3 : 0.8) {
        const point = { x: cx + normal.x * offset + direction.x * distance, y: cy + normal.y * offset + direction.y * distance };
        const inside = point.x >= bounds.minX && point.x <= bounds.maxX && point.y >= bounds.minY && point.y <= bounds.maxY;
        if (inside && sample(point.x, point.y) < cutoff) {
          if (prepared && current.length === 2) current[1] = point;
          else current.push(point);
        }
        else if (current.length) { addPath(current, passId, channel); current = []; }
      }
      addPath(current, passId, channel);
      row += 1;
      if (row % 20 === 0) progress(job.jobId, Math.min(0.9, 0.15 + row / (extent * 2 / spacing) * 0.7), 'Tracing hatch lines');
    }
  };

  const threshold = job.preprocess.threshold;
  if (job.algorithmId === 'raster.continuous-scribble' || job.algorithmId === 'raster.paint-scribble' || job.algorithmId === 'raster.straight-lines') {
    const imageBounds = {
      minX: Math.max(bounds.minX, placement.x), minY: Math.max(bounds.minY, placement.y),
      maxX: Math.min(bounds.maxX, placement.x + placement.width), maxY: Math.min(bounds.maxY, placement.y + placement.height),
    };
    // Subpixel sampling preserves small features without stair-stepping the loops.
    const smoothSample = (x: number, y: number) => {
      const px = clamp((x - placement.x) / placement.width * (width - 1), 0, width - 1);
      const py = clamp((y - placement.y) / placement.height * (height - 1), 0, height - 1);
      const ix = Math.floor(px); const iy = Math.floor(py);
      const nx = Math.min(width - 1, ix + 1); const ny = Math.min(height - 1, iy + 1);
      const top = luminance[iy * width + ix]! * (1 - px + ix) + luminance[iy * width + nx]! * (px - ix);
      const bottom = luminance[ny * width + ix]! * (1 - px + ix) + luminance[ny * width + nx]! * (px - ix);
      return top * (1 - py + iy) + bottom * (py - iy);
    };
    const pass = job.passes.find(item => item.id === primary);
    const penWidth = job.pens.find(item => item.id === pass?.penId)?.widthMm ?? 0.3;
    if (job.algorithmId === 'raster.straight-lines') {
      const requested = stringSetting(job.settings, 'definitionPassId', '');
      const definitionPass = job.settings.secondPass === true
        ? job.passes.find(item => item.id === requested && item.id !== primary) ?? job.passes.find(item => item.id !== primary && !item.id.startsWith('scribble-colour-pass-'))
        : undefined;
      const definitionPen = job.pens.find(item => item.id === definitionPass?.penId);
      return generateStraightLinePortrait(imageBounds, job.settings, smoothSample,
        { id: primary, penWidth },
        definitionPass ? { id: definitionPass.id, penWidth: definitionPen?.widthMm ?? 0.3 } : undefined,
        value => progress(job.jobId, 0.1 + value * 0.85, 'Drawing straight tonal lines'));
    }
    const underlay = job.algorithmId === 'raster.continuous-scribble' && job.settings.colourUnderlay === true
      ? generateScribbleColourUnderlay(job.imageData, job.canvas, job.rasterPlacement, job.settings, job.passes, job.pens)
      : undefined;
    if (underlay) progress(job.jobId, 0.28, 'Building under-colour passes');
    const scribble = generateContinuousScribble(imageBounds, { ...job.settings, penWidth }, smoothSample, primary,
      value => progress(job.jobId, (underlay ? 0.3 : 0.1) + value * (underlay ? 0.65 : 0.85), 'Tracing continuous tonal loops'));
    const combined = underlay ? { ...scribble, paths: [...underlay.paths, ...scribble.paths], colourSeparation: underlay.colourSeparation } : scribble;
    return job.algorithmId === 'raster.paint-scribble'
      ? addPaintPressure(combined, smoothSample, job.settings, job.algorithmId)
      : combined;
  } else if (job.algorithmId === 'raster.linear-blocks') {
    const imageBounds = {
      minX: Math.max(bounds.minX, placement.x), minY: Math.max(bounds.minY, placement.y),
      maxX: Math.min(bounds.maxX, placement.x + placement.width), maxY: Math.min(bounds.maxY, placement.y + placement.height),
    };
    return generateLinearBlocks(imageBounds, job.settings, sample, drawingPassIds,
      value => progress(job.jobId, 0.1 + value * 0.85, job.settings.sectionAxis === 'shapes' ? 'Drawing shaped sections' : job.settings.sectionAxis === 'mosaic' ? 'Drawing mosaic tiles' : 'Drawing folded linear tones'),
      job.passes.filter(pass => pass.enabled && !pass.id.startsWith('scribble-colour-pass-')).map(pass => pass.id));
  } else if (job.algorithmId === 'raster.spiroglyph') {
    progress(job.jobId, 0.2, 'Sampling spiral tones');
    return generateSpiroglyph(bounds, job.settings, sample, drawingPassIds);
  } else if (job.algorithmId === 'raster.spiral-blocks') {
    progress(job.jobId, 0.2, 'Building spiral blocks');
    return generateSpiralBlocks(bounds, job.settings, sample, drawingPassIds);
  } else if (job.algorithmId === 'raster.hatch') {
    hatch(numberSetting(job.settings, 'angle', 45), numberSetting(job.settings, 'spacing', 2.5), threshold);
  } else if (job.algorithmId === 'raster.crosshatch') {
    const spacing = numberSetting(job.settings, 'spacing', 3);
    hatch(numberSetting(job.settings, 'angle', 45), spacing, Math.min(230, threshold + 35));
    hatch(numberSetting(job.settings, 'secondAngle', 135), spacing, Math.max(20, threshold - 35), secondary, 'secondary');
  } else if (job.algorithmId === 'raster.adaptive-crosshatch') {
    const spacing = numberSetting(job.settings, 'spacing', 4);
    hatch(0, spacing, 210);
    hatch(60, spacing, 145, secondary, 'mid');
    hatch(120, spacing, 80, primary, 'dark');
  } else if (job.algorithmId === 'raster.scanlines' || job.algorithmId === 'raster.paint-scanlines') {
    progress(job.jobId, 0.2, job.settings.style === 'blocks' ? 'Building scanline blocks' : 'Building scanline waves');
    const scanlines = generateScanlines(bounds, job.settings, sample, primary);
    return job.algorithmId === 'raster.paint-scanlines'
      ? addPaintPressure(scanlines, sample, job.settings, job.algorithmId)
      : scanlines;
  } else if (job.algorithmId === 'raster.edge') {
    const step = Math.max(0.6, Math.min(drawWidth / width, drawHeight / height) * 2);
    const edgeThreshold = numberSetting(job.settings, 'edgeThreshold', 70);
    for (let y = bounds.minY + step; y < bounds.maxY - step; y += step) {
      let current: Point[] = [];
      for (let x = bounds.minX + step; x < bounds.maxX - step; x += step) {
        const gx = sample(x + step, y) - sample(x - step, y);
        const gy = sample(x, y + step) - sample(x, y - step);
        if (Math.hypot(gx, gy) > edgeThreshold) current.push({ x, y });
        else if (current.length) { addPath(current); current = []; }
      }
      addPath(current);
    }
  } else if (job.algorithmId === 'raster.contours') {
    progress(job.jobId, 0.18, 'Detecting and joining contours');
    const contours = traceRasterContours(luminance, width, height, {
      threshold: numberSetting(job.settings, 'edgeThreshold', 55),
      minimumPoints: 2,
    });
    const minimumLength = Math.max(0, numberSetting(job.settings, 'minimumLength', 1));
    const simplification = Math.max(0, numberSetting(job.settings, 'simplification', 0.15));
    const addContour = (points: Point[]) => {
      const simplified = simplifyPath(points, simplification);
      if (simplified.length > 1 && pathLength(simplified) >= minimumLength) addPath(simplified, primary, 'contour');
    };
    for (let contourIndex = 0; contourIndex < contours.length; contourIndex += 1) {
      const pagePoints = contours[contourIndex]!.map((point) => ({
        x: placement.x + point.x / Math.max(1, width - 1) * placement.width,
        y: placement.y + point.y / Math.max(1, height - 1) * placement.height,
      }));
      let visible: Point[] = [];
      for (let pointIndex = 1; pointIndex < pagePoints.length; pointIndex += 1) {
        const clipped = clipLine(pagePoints[pointIndex - 1]!, pagePoints[pointIndex]!, bounds);
        if (!clipped) { addContour(visible); visible = []; continue; }
        const [start, end] = clipped;
        const previous = visible[visible.length - 1];
        if (!previous || Math.hypot(previous.x - start.x, previous.y - start.y) > 0.001) {
          addContour(visible);
          visible = [start];
        }
        visible.push(end);
      }
      addContour(visible);
      if (contourIndex % 250 === 0) progress(job.jobId, 0.45 + contourIndex / Math.max(1, contours.length) * 0.45, 'Tracing contour paths');
    }
  } else if (job.algorithmId === 'raster.tonal-area-fill') {
    const pass = job.passes.find(item => item.id === primary);
    const penWidth = job.pens.find(item => item.id === pass?.penId)?.widthMm ?? 0.3;
    return generateTonalAreaFill(luminance, width, height, {
      bounds,
      placement,
      passId: primary,
      penWidth,
      levels: numberSetting(job.settings, 'levels', 3),
      highlightThreshold: numberSetting(job.settings, 'highlightThreshold', 225),
      shadowThreshold: numberSetting(job.settings, 'shadowThreshold', 70),
      spacing: numberSetting(job.settings, 'spacing', 0.55),
      angle: numberSetting(job.settings, 'angle', 45),
      angleStep: numberSetting(job.settings, 'angleStep', 60),
      closeRadius: numberSetting(job.settings, 'closeRadius', 1),
      minimumRegionPixels: numberSetting(job.settings, 'minimumRegionPixels', 6),
      minimumStroke: numberSetting(job.settings, 'minimumStroke', 0.2),
      includeContours: job.settings.includeContours !== false,
      edgeThreshold: numberSetting(job.settings, 'edgeThreshold', 55),
      minimumContourLength: numberSetting(job.settings, 'minimumContourLength', 0.5),
      contourSimplification: numberSetting(job.settings, 'contourSimplification', 0.12),
      onProgress: (value, message) => progress(job.jobId, value, message),
    });
  } else if (job.algorithmId === 'raster.colour-tonal-area-fill') {
    return generateColourTonalAreaFill(job.imageData, luminance, {
      bounds,
      placement,
      settings: job.settings,
      onProgress: (value, message) => progress(job.jobId, value, message),
    });
  } else if (job.algorithmId === 'raster.dither') {
    const spacing = Math.max(0.15, numberSetting(job.settings, 'spacing', 1.5));
    const markSize = numberSetting(job.settings, 'markSize', 0.45);
    const markStyle = stringSetting(job.settings, 'markStyle', 'point');
    const overlap = clamp(numberSetting(job.settings, 'overlap', 0.25));
    const random = mulberry32(numberSetting(job.settings, 'seed', 482923));
    const bayer = [[0, 128, 32, 160], [192, 64, 224, 96], [48, 176, 16, 144], [240, 112, 208, 80]];
    let row = 0;
    for (let y = bounds.minY; y <= bounds.maxY; y += spacing) {
      let column = 0;
      for (let x = bounds.minX; x <= bounds.maxX; x += spacing) {
        const tone = toneAt(x, y);
        if (tone * 255 > bayer[row % 4]![column % 4]!) {
          const marks = 1 + Math.floor(tone * overlap * 3);
          for (let mark = 0; mark < marks; mark += 1) {
            const jitter = mark === 0 ? 0 : markSize * overlap * 0.65;
            addMark(x + (random() - 0.5) * jitter, y + (random() - 0.5) * jitter, markSize, markStyle);
          }
        }
        column += 1;
      }
      row += 1;
    }
  } else if (job.algorithmId === 'raster.stipple') {
    if (job.settings.distribution !== 'scatter') {
      const penId = job.passes.find(p => p.id === primary)?.penId;
      const dots = tonalStipple({
        luminance, width, height, bounds, placement, threshold, passId: primary, settings: job.settings,
        nib: job.pens.find(p => p.id === penId)?.widthMm ?? 0.3,
        progress: (value, stage) => progress(job.jobId, value, stage),
      });
      return { generator: job.algorithmId, generatedAt: new Date().toISOString(), paths: dots };
    }
    const random = mulberry32(numberSetting(job.settings, 'seed', 482923));
    const count = numberSetting(job.settings, 'count', 3500);
    const markSize = numberSetting(job.settings, 'markSize', 0.5);
    const markStyle = stringSetting(job.settings, 'markStyle', 'point');
    const overlap = clamp(numberSetting(job.settings, 'overlap', 0.35));
    const tonePower = Math.max(0.05, numberSetting(job.settings, 'tonePower', 1));
    for (let i = 0; i < count; i += 1) {
      const x = bounds.minX + random() * drawWidth;
      const y = bounds.minY + random() * drawHeight;
      const darkness = Math.pow(toneAt(x, y), tonePower);
      if (random() < darkness) {
        const marks = 1 + Math.floor(darkness * overlap * 3);
        for (let mark = 0; mark < marks; mark += 1) {
          const jitter = mark === 0 ? 0 : markSize * overlap * 0.8;
          addMark(x + (random() - 0.5) * jitter, y + (random() - 0.5) * jitter, markSize * (0.55 + darkness * 0.45), markStyle);
        }
      }
      if (i % 500 === 0) progress(job.jobId, 0.15 + i / count * 0.75, 'Distributing stipples');
    }
  } else if (job.algorithmId === 'raster.tonal-dashes') {
    const spacing = Math.max(0.25, numberSetting(job.settings, 'spacing', 1.6));
    const density = Math.max(0.01, numberSetting(job.settings, 'density', 1.15));
    const maximum = Math.max(0.05, numberSetting(job.settings, 'dashLength', 3.5));
    const minimum = Math.min(maximum, Math.max(0.02, numberSetting(job.settings, 'minDashLength', 0.35)));
    const baseAngle = numberSetting(job.settings, 'angle', 0) * Math.PI / 180;
    const angleVariation = numberSetting(job.settings, 'angleVariation', 70) * Math.PI / 180;
    const overlap = clamp(numberSetting(job.settings, 'overlap', 0.55));
    const tonePower = Math.max(0.05, numberSetting(job.settings, 'tonePower', 0.85));
    const random = mulberry32(numberSetting(job.settings, 'seed', 482923));
    const candidates = Math.min(120000, Math.ceil(drawWidth * drawHeight / (spacing * spacing) * density));
    for (let i = 0; i < candidates; i += 1) {
      const x = bounds.minX + random() * drawWidth;
      const y = bounds.minY + random() * drawHeight;
      const darkness = Math.pow(toneAt(x, y), tonePower);
      if (random() >= darkness) continue;
      const marks = random() < darkness * overlap ? 2 : 1;
      for (let mark = 0; mark < marks; mark += 1) {
        const jitter = mark === 0 ? 0 : spacing * overlap * 0.7;
        const cx = x + (random() - 0.5) * jitter;
        const cy = y + (random() - 0.5) * jitter;
        const tone = Math.pow(toneAt(cx, cy), tonePower);
        const length = minimum + (maximum - minimum) * (0.2 + tone * 0.8) * (0.55 + random() * 0.75);
        const angle = baseAngle + (random() - 0.5) * angleVariation;
        const dx = Math.cos(angle) * length / 2;
        const dy = Math.sin(angle) * length / 2;
        addPath([{ x: clamp(cx - dx, bounds.minX, bounds.maxX), y: clamp(cy - dy, bounds.minY, bounds.maxY) }, { x: clamp(cx + dx, bounds.minX, bounds.maxX), y: clamp(cy + dy, bounds.minY, bounds.maxY) }]);
      }
      if (i % 1000 === 0) progress(job.jobId, 0.15 + i / candidates * 0.75, 'Placing tonal dashes');
    }
  }
  progress(job.jobId, 0.96, `Finalising ${paths.length.toLocaleString()} paths`);
  return { generator: job.algorithmId, paths, generatedAt: new Date().toISOString() };
}

function turtleGeometry(job: Job): PlotGeometry {
  const bounds = drawableBounds(job.canvas.widthMm, job.canvas.heightMm, job.canvas.marginMm);
  const placement = job.turtlePlacement;
  const drawings = turtleDrawings(placement, job.passIds[1]);
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const fit = placement.fit === 'cover' ? Math.max(width, height) : Math.min(width, height);
  const scale = Math.max(0.01, placement.scalePercent / 100) / 200;
  const sx = (placement.fit === 'stretch' ? width : fit) * scale;
  const sy = (placement.fit === 'stretch' ? height : fit) * scale;
  const cx = (bounds.minX + bounds.maxX) / 2 + placement.offsetXmm;
  const cy = (bounds.minY + bounds.maxY) / 2 + placement.offsetYmm;
  const primary: TurtlePassDrawing = {
    source: 'script', script: String(job.settings.script ?? ''), ignoreFirstDraw: job.settings.ignoreFirstDraw === true,
    scalePercent: 100, rotationDegrees: placement.mainRotationDegrees ?? 0, offsetXmm: 0, offsetYmm: 0,
  };
  const output = (passId: string, index: number, drawing: TurtlePassDrawing) => {
    const paths: PlotPath[] = [];
    const prefix = index ? 'turtle-pass-' + index : 'turtle';
    const transform = passTransform(cx, cy, drawing);
    const project = (x: number, y: number) => transform(x * sx, y * sy);
    let current: Point[] = [];
    let skip = drawing.source === 'copy' ? primary.ignoreFirstDraw : drawing.ignoreFirstDraw;
    const flush = () => {
      if (current.length > 1) paths.push({ id: prefix + '-' + paths.length, points: current, passId, layerId: 'layer-1' });
      current = [];
    };
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      const a = project(x1, y1), b = project(x2, y2);
      if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return flush();
      const segment = clipLine(a, b, bounds);
      if (!segment) return flush();
      const [start, end] = segment;
      if (Math.hypot(end.x - start.x, end.y - start.y) <= 0.001) return;
      if (skip) { skip = false; return; }
      const previous = current.at(-1);
      if (!previous || Math.hypot(previous.x - start.x, previous.y - start.y) > 0.001) {
        flush();
        current = [start];
      }
      current.push(end);
    };
    return { index, drawing, line, paths, flush };
  };
  const outputs = [output(job.passIds[0] ?? 'pass-1', 0, primary)];
  job.passIds.slice(1).forEach((id, i) => {
    const drawing = drawings[id];
    if (drawing) outputs.push(output(id, i + 1, drawing));
  });
  // Broadcast the raw lines from one run to all linked copies. Random drawings
  // stay registered, and a smaller copy can recover areas beyond the page.
  const copies = outputs.filter(out => out.drawing.source === 'copy');
  const scripts = outputs.filter(out => out.drawing.source === 'script');
  scripts.forEach((out, i) => {
    progress(job.jobId, 0.15 + 0.75 * i / scripts.length, 'Executing TurtleToy pass ' + (out.index + 1));
    const targets = out.index ? [out] : [out, ...copies];
    let script = out.drawing.script ?? '';
    if (/\bturtle\s*\./.test(script) && !/\bnew\s+Turtle\s*\(/.test(script)) script = 'const turtle = new Turtle();\n' + script;
    try {
      let executionError: unknown;
      turtleDraw(script, {
        maxSteps: 250_000,
        onDrawLine: (x1, y1, x2, y2) => { for (const target of targets) target.line(x1, y1, x2, y2); },
        onStepError: error => { executionError = error; },
      });
      if (executionError) throw executionError;
    } catch (error) {
      throw new Error('TurtleToy pass ' + (out.index + 1) + ' — ' + (error instanceof Error ? error.message : String(error)));
    }
  });
  outputs.forEach(out => out.flush());
  return { generator: job.algorithmId, paths: outputs.flatMap(out => out.paths), generatedAt: new Date().toISOString() };
}

async function render(job: Job): Promise<PlotGeometry> {
  const { jobId, mode, algorithmId, canvas, settings, passIds } = job;
  if (mode === 'map' || mode === 'drawland' || mode === 'svg' || mode === 'linocut') {
    const layers = job.layers.filter(layer => layer.visible && layer.sourcePaths?.length);
    const result = generateVectorLayers(layers, (i, layer) =>
      progress(jobId, i / layers.length, 'Layer ' + (i + 1) + ' of ' + layers.length + ' · ' + layer.name));
    if (mode === 'map' || mode === 'drawland') {
      progress(jobId, 0, 'Applying map labels and masks');
      const annotations = job.annotations ?? [];
      const masked = maskPathsBehindMapAnnotations(result.paths, annotations, canvas);
      result.paths = [...masked, ...generateMapAnnotations(annotations, canvas).paths];
    }
    return result;
  }
  if (mode === 'topography') {
    progress(jobId, 0, 'Building terrain relief');
    return generateRelief(canvas, job.terrain!, job.relief ?? {}, job.layers);
  }
  if (mode === 'isometric') {
    progress(jobId, 0, 'Projecting isometric geometry');
    const widths = passIds.map(id => {
      const pass = job.passes.find(p => p.id === id);
      return job.pens.find(pen => pen.id === pass?.penId)?.widthMm ?? 0.3;
    });
    return generateIsometric(canvas, job.isometric ?? {}, job.isometricGlyphs ?? [], passIds, widths);
  }
  if (algorithmId.startsWith('raster.')) return rasterGeometry(job);
  if (algorithmId === 'generative.turtle') return turtleGeometry(job);
  if (algorithmId === FACE_GENERATOR.id || algorithmId === GLYPHSCAPE.id) {
    const widths = job.passes.map(pass => job.pens.find(pen => pen.id === pass.penId)?.widthMm ?? 0.3);
    const generate = algorithmId === FACE_GENERATOR.id ? generateFaces : generateGlyphscape;
    return generate(canvas, settings, passIds, (value, stage) => progress(jobId, value, stage), widths);
  }
  if (algorithmId === TEXT_DESIGN.id) {
    progress(jobId, 0, 'Laying out text and tracing glyphs');
    return generateTextDesign(canvas, settings, passIds);
  }
  progress(jobId, 0, 'Generating paths');
  return generateAlgorithm(algorithmId, canvas, settings, passIds, (value, stage) => progress(jobId, value, stage));
}

scope.onmessage = async (event: MessageEvent<Job>) => {
  const job = event.data;
  try {
    const result = await render(job);
    if (job.mapTitle?.enabled) {
      const title = await generateMapTitle(job.mapTitle, job.bounds, job.canvas);
      result.paths = [...maskPathsBehindMapTitle(result.paths, title.paths, job.mapTitle), ...title.paths];
    }
    progress(job.jobId, 0, 'Preparing preview · ' + result.paths.length.toLocaleString() + ' paths');
    scope.postMessage({ type: 'complete', jobId: job.jobId, result });
  } catch (error) {
    scope.postMessage({ type: 'error', jobId: job.jobId, message: error instanceof Error ? error.message : String(error) });
  }
};
