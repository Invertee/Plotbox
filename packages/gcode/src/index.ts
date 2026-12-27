import { BLADE_ANGLE_STEPS, type GCodeSettings, type PenProfile, type PlotGeometry, type PlotPass, type PlotPath, type Point } from '@plotter/core';
import { greetingCardLayout, optimisePathOrder, pathLength, strokeNoise, strokeSeed, type OutputPage } from '@plotter/geometry';

export interface GCodeDocument { filename: string; passId?: string; content: string }
export type GCodeProgress = (value: number, message: string) => void;

const n = (value: number) => Number(value.toFixed(3)).toString();

const DEFAULT_PATH_JOIN_TOLERANCE = 0.15;
const MAX_JOIN_ANGLE = Math.cos(Math.PI / 3);
const DISTANCE_EPSILON = 0.000001;

type ScheduledPaintPath = { path: PlotPath; reloadBefore: boolean };
type BladeDirectionGroup = { angle: number; paths: PlotPath[] };

export function finitePathSegments(path: PlotPath): PlotPath[] {
  const segments: PlotPath[] = [];
  let points: Point[] = [];
  let segmentIndex = 0;
  let containsInvalidPoint = false;
  const flush = () => {
    if (points.length > 1) {
      segments.push({
        ...path,
        id: segmentIndex === 0 ? path.id : `${path.id}-segment-${segmentIndex}`,
        points,
        // A path split around corrupt data is no longer a closed contour.
        closed: containsInvalidPoint ? false : path.closed,
      });
      segmentIndex += 1;
    }
    points = [];
  };
  for (const point of path.points) {
    const candidate = point as Point | null | undefined;
    if (!candidate || !Number.isFinite(candidate.x) || !Number.isFinite(candidate.y)) {
      containsInvalidPoint = true;
      flush();
      continue;
    }
    points.push(candidate);
  }
  flush();
  if (containsInvalidPoint) {
    for (const segment of segments) segment.closed = false;
  }
  return segments;
}

function appendLines(target: string[], source: string[]): void {
  // Avoid target.push(...source): detailed plots can contain hundreds of
  // thousands of lines, exceeding the JavaScript engine's argument limit.
  for (const line of source) target.push(line);
}

function direction(points: Point[], fromEnd: boolean): Point | undefined {
  const anchor = fromEnd ? points.length - 1 : 0;
  const step = fromEnd ? -1 : 1;
  for (let index = anchor + step; index >= 0 && index < points.length; index += step) {
    const x = points[anchor]!.x - points[index]!.x;
    const y = points[anchor]!.y - points[index]!.y;
    const length = Math.hypot(x, y);
    if (length > 0.000001) return fromEnd ? { x: x / length, y: y / length } : { x: -x / length, y: -y / length };
  }
  return undefined;
}

/**
 * Combines adjacent paths only when their endpoints are close and their tangents
 * point in the same direction. This removes pen lifts caused by tessellated curves
 * without bridging nearby, unrelated hatch lines.
 */
export function joinContinuousPaths(paths: PlotPath[], tolerance = DEFAULT_PATH_JOIN_TOLERANCE): PlotPath[] {
  if (tolerance <= 0) return paths;
  const joined: PlotPath[] = [];
  for (const path of paths) {
    const previous = joined[joined.length - 1];
    const previousEnd = previous?.points[previous.points.length - 1];
    const nextStart = path.points[0];
    if (!previous || previous.closed || path.closed || previous.preserveGaps || path.preserveGaps || !previousEnd || !nextStart) { joined.push({ ...path, points: [...path.points] }); continue; }

    const gap = Math.hypot(nextStart.x - previousEnd.x, nextStart.y - previousEnd.y);
    const previousDirection = direction(previous.points, true);
    const nextDirection = direction(path.points, false);
    const aligned = previousDirection && nextDirection
      ? previousDirection.x * nextDirection.x + previousDirection.y * nextDirection.y >= MAX_JOIN_ANGLE
      : false;
    if (gap <= tolerance && aligned) {
      const duplicateEndpoint = gap < 0.000001;
      previous.points = [...previous.points, ...path.points.slice(duplicateEndpoint ? 1 : 0)];
    } else joined.push({ ...path, points: [...path.points] });
  }
  return joined;
}

function bladeDirectionAngle(start: Point, end: Point, origin: GCodeSettings['origin']): number {
  const dx = end.x - start.x;
  const dy = (end.y - start.y) * (origin === 'bottom-left' ? -1 : 1);
  let angle = Math.atan2(dy, dx) * 180 / Math.PI;
  // A fixed straight edge is an axis: travelling in the reverse direction does
  // not require a different physical blade position.
  angle = ((angle % 180) + 180) % 180;
  return angle;
}

function groupStraightBladePaths(paths: PlotPath[], angleStep: number, origin: GCodeSettings['origin']): BladeDirectionGroup[] {
  const requestedStep = Number.isFinite(angleStep) ? angleStep : 15;
  const step = BLADE_ANGLE_STEPS.reduce((closest, candidate) => Math.abs(candidate - requestedStep) < Math.abs(closest - requestedStep) ? candidate : closest, BLADE_ANGLE_STEPS[0]);
  const groups = new Map<string, BladeDirectionGroup>();
  let segmentId = 0;

  for (const path of paths) {
    const source = path.closed && path.points.length > 1 ? [...path.points, path.points[0]!] : path.points;
    let activeKey = '';
    let activeAngle = 0;
    let activePathAngle = 0;
    let activePoints: Point[] = [];
    const flush = () => {
      if (activePoints.length < 2) return;
      const group = groups.get(activeKey) ?? { angle: activeAngle, paths: [] };
      group.paths.push({ ...path, id: `${path.id}-blade-${segmentId++}`, points: activePoints, closed: false, preserveGaps: true });
      groups.set(activeKey, group);
      activePoints = [];
    };

    for (let index = 1; index < source.length; index += 1) {
      const start = source[index - 1]!;
      const end = source[index]!;
      if (Math.hypot(end.x - start.x, end.y - start.y) <= DISTANCE_EPSILON) continue;
      const pathAngle = bladeDirectionAngle(start, end, origin);
      let angle = Math.round(pathAngle / step) * step;
      if (angle >= 180) angle -= 180;
      const key = angle.toFixed(6);
      const angleDifference = Math.min(Math.abs(pathAngle - activePathAngle), 180 - Math.abs(pathAngle - activePathAngle));
      // A fixed edge may run backwards, but must never steer while embedded in
      // the lino. Split changing tangents even when they use one indexed angle.
      if (activePoints.length && (key !== activeKey || angleDifference > 0.5)) flush();
      if (!activePoints.length) {
        activeKey = key;
        activeAngle = angle;
        activePathAngle = pathAngle;
        activePoints = [start];
      }
      activePoints.push(end);
    }
    flush();
  }

  return [...groups.values()].sort((a, b) => a.angle - b.angle);
}

function interpolatePoint(start: Point, end: Point, ratio: number): Point {
  const pressure = start.pressure === undefined && end.pressure === undefined
    ? undefined
    : (start.pressure ?? end.pressure ?? 0) + ((end.pressure ?? start.pressure ?? 0) - (start.pressure ?? end.pressure ?? 0)) * ratio;
  return { x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio, ...(pressure === undefined ? {} : { pressure }) };
}

/**
 * Split ordered paint paths at the configured paint capacity while carrying the
 * used distance across pen-up gaps. Each marked segment starts with a well dip.
 */
function schedulePaintPaths(paths: PlotPath[], reloadDistance: number): ScheduledPaintPath[] {
  const maximum = Number.isFinite(reloadDistance) && reloadDistance > 0 ? reloadDistance : Number.POSITIVE_INFINITY;
  const scheduled: ScheduledPaintPath[] = [];
  let distanceSinceReload = maximum;
  let segmentIndex = 0;

  for (const path of paths) {
    const source = path.closed && path.points.length > 1 ? [...path.points, path.points[0]!] : path.points;
    if (source.length < 2) continue;
    let reloadBefore = distanceSinceReload >= maximum - DISTANCE_EPSILON;
    if (reloadBefore) distanceSinceReload = 0;
    let current: Point[] = [source[0]!];

    const flush = () => {
      if (current.length < 2) return;
      scheduled.push({ path: { ...path, id: `${path.id}-paint-${segmentIndex++}`, points: current, closed: false }, reloadBefore });
      current = [current[current.length - 1]!];
      reloadBefore = false;
    };

    for (let pointIndex = 1; pointIndex < source.length; pointIndex += 1) {
      let start = current[current.length - 1]!;
      const end = source[pointIndex]!;
      let edgeLength = Math.hypot(end.x - start.x, end.y - start.y);
      if (edgeLength <= DISTANCE_EPSILON) continue;

      while (edgeLength > DISTANCE_EPSILON) {
        const capacity = maximum - distanceSinceReload;
        if (capacity <= DISTANCE_EPSILON) {
          flush();
          reloadBefore = true;
          distanceSinceReload = 0;
          continue;
        }
        if (edgeLength <= capacity + DISTANCE_EPSILON) {
          current.push(end);
          distanceSinceReload += edgeLength;
          break;
        }
        const split = interpolatePoint(start, end, capacity / edgeLength);
        current.push(split);
        distanceSinceReload += capacity;
        flush();
        reloadBefore = true;
        distanceSinceReload = 0;
        start = split;
        edgeLength = Math.hypot(end.x - start.x, end.y - start.y);
      }
    }
    flush();
  }
  return scheduled;
}

function paintZ(pen: PenProfile, point: Point): number {
  if (pen.paintUsePressure === false || point.pressure === undefined || !Number.isFinite(point.pressure)) return pen.zDown;
  const pressure = Math.max(0, Math.min(1, point.pressure));
  const maximum = pen.paintMaxPressureZ ?? pen.zDown;
  return pen.zDown + (maximum - pen.zDown) * pressure;
}

function paintDipGCode(pen: PenProfile, settings: GCodeSettings, zUpFeed: number, zDownFeed: number): string[] {
  const coordinates = [pen.paintWellX, pen.paintWellY, pen.paintWellZ];
  if (coordinates.some((value) => value === undefined || !Number.isFinite(value))) {
    throw new Error(`${pen.name} needs a captured paint well X/Y position and dip Z height before export.`);
  }
  const lines = [
    ...(settings.includeComments ? [`; Reload ${pen.name}`] : []),
    `G0 Z${n(pen.zUp)} F${n(zUpFeed)}`,
    `G0 X${n(pen.paintWellX!)} Y${n(pen.paintWellY!)} F${n(settings.travelFeed)}`,
    `G1 Z${n(pen.paintWellZ!)} F${n(zDownFeed)}`,
  ];
  const dwell = Math.max(0, pen.paintDipDwellSeconds ?? 0);
  if (dwell > 0) lines.push(`G4 P${n(dwell)}`);
  lines.push(`G0 Z${n(pen.zUp)} F${n(zUpFeed)}`);
  return lines;
}

function straightBladePassGCode(pass: PlotPass, blade: PenProfile, geometry: PlotGeometry, settings: GCodeSettings, pageHeight: number, completedBefore: number, totalPaths: number, onProgress?: GCodeProgress): string[] {
  const lines: string[] = [];
  const zUpFeed = blade.zUpFeed ?? blade.zFeed ?? 600;
  const zDownFeed = blade.zDownFeed ?? blade.zFeed ?? 150;
  const passPaths = geometry.paths.filter((path) => path.passId === pass.id && path.points.length > 1);
  const groups = groupStraightBladePaths(passPaths, blade.bladeAngleStep ?? 15, settings.origin);
  const indexedPathCount = groups.reduce((count, group) => count + group.paths.length, 0);
  let completedIndexedPaths = 0;

  if (settings.includeComments) lines.push(`; ${pass.name} — ${blade.name}`, '; Blade angles are measured counter-clockwise from machine +X');
  lines.push(`G0 Z${n(blade.zUp)} F${n(zUpFeed)}`);

  for (const group of groups) {
    // Always stop at the configured park position before asking for hands-on
    // blade indexing. This pause is a safety requirement, not a pen-pass option.
    lines.push(`G0 Z${n(blade.zUp)} F${n(zUpFeed)}`);
    lines.push(`G0 X${n(settings.parkX)} Y${n(settings.parkY)} F${n(settings.travelFeed)}`);
    if (settings.includeComments) lines.push(`; Rotate straight blade to ${n(group.angle)} degrees from +X`);
    lines.push(settings.pauseCommand || 'M0');

    const ordered = optimisePathOrder(group.paths, { x: settings.parkX, y: settings.parkY });
    for (const path of ordered) {
      const first = path.points[0]!;
      const firstY = settings.origin === 'bottom-left' ? pageHeight - first.y : first.y;
      lines.push(`G0 X${n(first.x)} Y${n(firstY)} F${n(settings.travelFeed)}`);
      lines.push(`G1 Z${n(blade.zDown)} F${n(zDownFeed)}`);
      for (const point of path.points.slice(1)) {
        const pointY = settings.origin === 'bottom-left' ? pageHeight - point.y : point.y;
        lines.push(`G1 X${n(point.x)} Y${n(pointY)} F${n(blade.xyFeed)}`);
      }
      lines.push(`G0 Z${n(blade.zUp)} F${n(zUpFeed)}`);
      completedIndexedPaths += 1;
      if (onProgress && (completedIndexedPaths % 512 === 0 || completedIndexedPaths === indexedPathCount)) {
        const passProgress = completedIndexedPaths / Math.max(1, indexedPathCount);
        onProgress(0.08 + 0.89 * ((completedBefore + passProgress * passPaths.length) / Math.max(1, totalPaths)), `Writing blade direction ${n(group.angle)}°`);
      }
    }
  }

  lines.push(`G0 Z${n(blade.zUp)} F${n(zUpFeed)}`);
  lines.push(`G0 X${n(settings.parkX)} Y${n(settings.parkY)} F${n(settings.travelFeed)}`);
  return lines;
}

// Run after de-overlap, reversal and joining so pressure follows the actual pen stroke.
function writeLightenedStroke(lines: string[], path: PlotPath, pen: PenProfile, settings: GCodeSettings, pageHeight: number) {
  const style = settings.handDrawn;
  if (!style?.enabled || !(style.liftMm > 0) || (pen.mediaType ?? 'pen') !== 'pen') return false;
  const lift = Math.min(0.5, style.liftMm, Math.abs(pen.zUp - pen.zDown) / 2) * Math.sign(pen.zUp - pen.zDown);
  if (!lift || !Number.isFinite(style.scaleMm)) return false;
  const scale = Math.max(3, Math.min(60, style.scaleMm));
  const seed = strokeSeed(path, style.seed) ^ 0x2abb;
  const points = path.closed ? [...path.points, path.points[0]!] : path.points;
  const total = pathLength({ ...path, points });
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const count = Math.max(1, Math.min(4096, Math.ceil(length / Math.min(scale / 4, Math.max(0.75, total / 4)))));
    for (let j = 1; j <= count; j++) {
      const t = j / count;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const d = distance + t * length;
      const fade = Math.max(0, Math.min(1, d / 3, (total - d) / 3));
      const z = pen.zDown + lift * fade * (1 + strokeNoise(seed, d / scale)) / 2;
      lines.push(`G1 X${n(x)} Y${n(settings.origin === 'bottom-left' ? pageHeight - y : y)} Z${n(z)} F${n(pen.xyFeed)}`);
    }
    distance += length;
  }
  return true;
}

function passGCode(pass: PlotPass, pen: PenProfile, geometry: PlotGeometry, settings: GCodeSettings, pageHeight: number, completedBefore: number, totalPaths: number, onProgress?: GCodeProgress): string[] {
  if (pen.mediaType === 'blade') return straightBladePassGCode(pass, pen, geometry, settings, pageHeight, completedBefore, totalPaths, onProgress);
  const lines: string[] = [];
  const zUpFeed = pen.zUpFeed ?? pen.zFeed ?? 600;
  const zDownFeed = pen.zDownFeed ?? pen.zFeed ?? 600;
  const isRotary = pen.mediaType === 'rotary';
  if (isRotary) {
    if (!Number.isFinite(pen.zUp) || !Number.isFinite(pen.zDown) || pen.zUp <= pen.zDown) throw new Error(`${pen.name} needs a clearance Z above its engraving Z.`);
    if (![pen.xyFeed, zUpFeed, zDownFeed].every(value => Number.isFinite(value) && value > 0)) throw new Error(`${pen.name} needs positive XY, lift and plunge feeds.`);
    if (pen.rotaryControl === 'gcode' && (!Number.isFinite(pen.rotaryRpm) || (pen.rotaryRpm ?? 0) <= 0)) throw new Error(`${pen.name} needs a positive spindle speed.`);
  }
  if (settings.includeComments) lines.push(`; ${pass.name} — ${pen.name}`);
  lines.push(`G0 Z${n(pen.zUp)} F${n(zUpFeed)}`);
  if (isRotary) {
    if (pen.rotaryControl === 'gcode') {
      lines.push(`M3 S${n(pen.rotaryRpm!)}`);
      if ((pen.rotarySpinupSeconds ?? 0) > 0) lines.push(`G4 P${n(pen.rotarySpinupSeconds!)}`);
    } else {
      if (settings.includeComments) lines.push('; Switch on rotary tool, then resume');
      lines.push(settings.pauseCommand || 'M0');
    }
  }
  const passPaths = geometry.paths.filter((path) => path.passId === pass.id && path.points.length > 1);
  const ordered = pass.pathOrder === 'asDrawn' ? passPaths : optimisePathOrder(passPaths, { x: 0, y: 0 }, (completed) => {
    onProgress?.(0.08 + 0.62 * ((completedBefore + completed) / Math.max(1, totalPaths)), `Optimising ${Math.min(totalPaths, completedBefore + completed).toLocaleString()} of ${totalPaths.toLocaleString()} paths`);
  });
  const paths = joinContinuousPaths(ordered, settings.pathJoinTolerance ?? DEFAULT_PATH_JOIN_TOLERANCE);
  const isPaint = pen.mediaType === 'paint';
  const scheduled = isPaint
    ? schedulePaintPaths(paths, Math.max(0, pen.paintReloadDistanceMm ?? 0))
    : paths.map((path) => ({ path, reloadBefore: false }));
  for (let pathIndex = 0; pathIndex < scheduled.length; pathIndex += 1) {
    const { path, reloadBefore } = scheduled[pathIndex]!;
    if (isPaint && reloadBefore) appendLines(lines, paintDipGCode(pen, settings, zUpFeed, zDownFeed));
    const first = path.points[0]!;
    const y = settings.origin === 'bottom-left' ? pageHeight - first.y : first.y;
    lines.push(`G0 X${n(first.x)} Y${n(y)} F${n(settings.travelFeed)}`);
    lines.push(`G1 Z${n(isPaint ? paintZ(pen, first) : pen.zDown)} F${n(zDownFeed)}`);
    if (!writeLightenedStroke(lines, path, pen, settings, pageHeight)) {
      for (const point of path.points.slice(1)) {
        const pointY = settings.origin === 'bottom-left' ? pageHeight - point.y : point.y;
        const z = isPaint && pen.paintUsePressure !== false && point.pressure !== undefined ? ` Z${n(paintZ(pen, point))}` : '';
        lines.push(`G1 X${n(point.x)} Y${n(pointY)}${z} F${n(pen.xyFeed)}`);
      }
      if (path.closed) lines.push(`G1 X${n(first.x)} Y${n(y)} F${n(pen.xyFeed)}`);
    }
    lines.push(`G0 Z${n(pen.zUp)} F${n(zUpFeed)}`);
    if (onProgress && (pathIndex % 512 === 0 || pathIndex === scheduled.length - 1)) {
      const passProgress = (pathIndex + 1) / Math.max(1, scheduled.length);
      onProgress(0.7 + 0.27 * ((completedBefore + passProgress * passPaths.length) / Math.max(1, totalPaths)), `Writing ${Math.min(totalPaths, Math.round(completedBefore + passProgress * passPaths.length)).toLocaleString()} of ${totalPaths.toLocaleString()} paths`);
    }
  }
  lines.push(`G0 Z${n(pen.zUp)} F${n(zUpFeed)}`);
  if (isRotary) {
    if (pen.rotaryControl === 'gcode') lines.push('M5');
    else {
      if (settings.includeComments) lines.push('; Switch off rotary tool, then resume');
      lines.push(settings.pauseCommand || 'M0');
    }
  }
  lines.push(`G0 X${n(settings.parkX)} Y${n(settings.parkY)} F${n(settings.travelFeed)}`);
  return lines;
}

// Only explicit merges collapse into a single tool run. Older projects can
// intentionally use the same tool in multiple independent passes.
export function mergedPenPaths(paths: PlotPath[], passes: PlotPass[]): PlotPath[] {
  const groups = new Set(passes.filter(pass => pass.separatePenId).map(pass => pass.penId));
  if (!groups.size) return paths;
  const targets = new Map<string, string>();
  for (const penId of groups) {
    const members = passes.filter(pass => pass.penId === penId && pass.enabled);
    const target = members.find(pass => !pass.separatePenId) ?? members[0];
    if (target) for (const pass of members) targets.set(pass.id, target.id);
  }
  return paths.map(path => {
    const id = targets.get(path.passId);
    return id && id !== path.passId ? { ...path, passId: id, preserveGaps: true } : path;
  });
}

export function generateGCode(projectName: string, geometry: PlotGeometry, passes: PlotPass[], pens: PenProfile[], settings: GCodeSettings, page: number | OutputPage, split = false, onProgress?: GCodeProgress): GCodeDocument[] {
  const sourceHeight = typeof page === 'number' ? page : page.heightMm;
  const sourceWidth = typeof page === 'number' ? undefined : page.widthMm;
  const card = typeof page === 'number' ? undefined : greetingCardLayout(page);
  const sheetWidth = card?.widthMm ?? sourceWidth;
  const sheetHeight = card?.heightMm ?? sourceHeight;
  const clockwise = settings.rotation === 90;
  const counterclockwise = settings.rotation === 270;
  const rotate = clockwise || counterclockwise;
  if (rotate && !Number.isFinite(sheetWidth)) throw new Error('Rotation requires the page width.');
  if (settings.flipHorizontal && !Number.isFinite(sourceWidth)) throw new Error('Horizontal flipping requires the page width.');
  const pageHeight = rotate ? sheetWidth! : sheetHeight;
  // Saved geometry may contain null coordinates because JSON serialises NaN
  // and Infinity as null. Split at those points instead of joining across an
  // invalid span or failing the entire export in number formatting.
  const paths = mergedPenPaths(geometry.paths, passes).flatMap(finitePathSegments);
  // Flip the design on the front, place it on the card sheet, then rotate the sheet for plotting.
  const safeGeometry = {
    ...geometry,
    paths: card || rotate || settings.flipHorizontal || settings.flipVertical ? paths.map((path) => ({
      ...path,
      points: path.points.map((point) => {
        const flipped = {
          ...point,
          x: settings.flipHorizontal ? sourceWidth! - point.x : point.x,
          y: settings.flipVertical ? sourceHeight - point.y : point.y,
        };
        const placed = card?.place(flipped) ?? flipped;
        if (clockwise) return { ...placed, x: sheetHeight - placed.y, y: placed.x };
        if (counterclockwise) return { ...placed, x: placed.y, y: sheetWidth! - placed.x };
        return placed;
      }),
    })) : paths,
  };
  const active = passes.filter((pass) => pass.enabled && safeGeometry.paths.some((path) => path.passId === pass.id));
  const pathCounts = active.map((pass) => safeGeometry.paths.filter((path) => path.passId === pass.id).length);
  const totalPaths = pathCounts.reduce((total, count) => total + count, 0);
  let completedBefore = 0;
  const header = ['G21', 'G90'];
  const safeName = projectName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plot';
  if (split) {
    const documents = active.map((pass, index) => {
      const pen = pens.find((item) => item.id === pass.penId);
      if (!pen) throw new Error(`Missing pen for ${pass.name}`);
      const lines = [...header];
      appendLines(lines, passGCode(pass, pen, safeGeometry, settings, pageHeight, completedBefore, totalPaths, onProgress));
      lines.push('M2', '');
      const safePassName = pass.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pass';
      const document = { filename: `${index + 1}-${safePassName}-${safeName}.gcode`, passId: pass.id, content: lines.join('\n') };
      completedBefore += pathCounts[index] ?? 0;
      return document;
    });
    onProgress?.(1, 'G-code ready');
    return documents;
  }
  const body: string[] = [...header];
  active.forEach((pass, index) => {
    const pen = pens.find((item) => item.id === pass.penId);
    if (!pen) throw new Error(`Missing pen for ${pass.name}`);
    appendLines(body, passGCode(pass, pen, safeGeometry, settings, pageHeight, completedBefore, totalPaths, onProgress));
    completedBefore += pathCounts[index] ?? 0;
    if (settings.pauseBetweenPasses && index < active.length - 1) {
      if (settings.includeComments) body.push(pen.mediaType === 'blade' ? '; Change or reset cutting tool' : pen.mediaType === 'rotary' ? '; Change or reset engraving tool' : '; Change pen');
      body.push(settings.pauseCommand || 'M0');
    }
  });
  body.push('M2', '');
  onProgress?.(1, 'G-code ready');
  return [{ filename: `${safeName}.gcode`, content: body.join('\n') }];
}
