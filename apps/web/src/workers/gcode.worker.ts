/// <reference lib="webworker" />
import type { GCodeSettings, PenProfile, PlotGeometry, PlotPass } from '@plotter/core';
import type { OutputPage } from '@plotter/geometry';
import { api } from '../api';
import { generateGCode, finitePathSegments, mergedPenPaths } from '@plotter/gcode';

type GCodeJob = {
  jobId: number;
  projectName: string;
  geometry: PlotGeometry;
  passes: PlotPass[];
  pens: PenProfile[];
  settings: GCodeSettings;
  page: OutputPage;
  split: boolean;
  visibleLayerIds: string[];
};

const scope = self as unknown as DedicatedWorkerGlobalScope;

async function cleanPenPasses(job: GCodeJob, paths: PlotGeometry['paths']) {
  const result: PlotGeometry['paths'] = [];
  for (const pass of job.passes) {
    if (!pass.enabled) continue;
    const source = paths.filter(path => path.passId === pass.id);
    const pen = job.pens.find(item => item.id === pass.penId);
    if (!source.length || (pen?.mediaType && pen.mediaType !== 'pen')) {
      for (const path of source) result.push(path);
      continue;
    }
    const segments = source.flatMap(finitePathSegments);
    const strokes = segments.map(({ points, closed }) => {
      const coords = points.flatMap(point => [point.x, point.y]);
      if (closed) coords.push(points[0]!.x, points[0]!.y);
      return coords;
    });
    const kept = await api.deoverlap(strokes, job.settings.deoverlapToleranceMm ?? 0.1);
    for (const { index, coords } of kept) {
      const path = segments[index]!;
      const points = [];
      for (let i = 0; i < coords.length; i += 2) points.push({ x: coords[i]!, y: coords[i + 1]! });
      // The engine returns explicit closure points or separate open fragments.
      result.push({ ...path, id: `${path.id}-kept-${result.length}`, closed: false, preserveGaps: true, points });
    }
  }
  return result;
}

scope.onmessage = async (event: MessageEvent<GCodeJob>) => {
  const job = event.data;
  try {
    const visibleLayers = new Set(job.visibleLayerIds);
    const geometry = { ...job.geometry, paths: job.geometry.paths.filter((path) => visibleLayers.has(path.layerId)) };
    scope.postMessage({ type: 'progress', jobId: job.jobId, value: 0.03, message: `Preparing ${geometry.paths.length.toLocaleString()} paths` });
    if (job.settings.deoverlap) {
      scope.postMessage({ type: 'progress', jobId: job.jobId, value: 0.05, message: 'Removing overlapping pen strokes' });
      geometry.paths = await cleanPenPasses(job, mergedPenPaths(geometry.paths, job.passes));
    }
    const documents = generateGCode(job.projectName, geometry, job.passes, job.pens, job.settings, job.page, job.split, (value, message) => {
      scope.postMessage({ type: 'progress', jobId: job.jobId, value, message });
    });
    scope.postMessage({ type: 'complete', jobId: job.jobId, documents });
  } catch (error) {
    scope.postMessage({ type: 'error', jobId: job.jobId, message: error instanceof Error ? error.message : 'G-code generation failed.' });
  }
};
