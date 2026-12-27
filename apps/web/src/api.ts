import type { DrawlandRequest, CanvasSettings, Project, ProjectMode, ProjectState, ProjectSummary } from '@plotter/core';
import type { ImportedMap, MapSearchResult } from './vectorSources';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  // A bodyless DELETE must not advertise an empty JSON payload: Fastify treats
  // that combination as malformed JSON and returns 400 before routing.
  if (options?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(path, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText })) as { error?: string };
    throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

export const api = {
  listProjects: () => request<ProjectSummary[]>('/api/projects'),
  getProject: (id: string) => request<Project>(`/api/projects/${id}`),
  getChanges: (id: string, since: string) => request<Project | undefined>(`/api/projects/${id}?since=${encodeURIComponent(since)}`, { cache: 'no-store' }),
  createProject: (input: { name: string; mode: ProjectMode; canvas: Partial<CanvasSettings> }) => request<Project>('/api/projects', { method: 'POST', body: JSON.stringify(input) }),
  saveProject: (id: string, name: string, state: ProjectState, expectedVersion?: string) => request<ProjectSummary>(`/api/projects/${id}?summary=true`, { method: 'PUT', body: JSON.stringify({ name, state, expectedVersion }) }),
  deleteProject: (id: string) => request<void>(`/api/projects/${id}`, { method: 'DELETE' }),
  searchMaps: (query: string) => request<MapSearchResult[]>(`/api/maps/search?q=${encodeURIComponent(query)}`),
  async drawland(input: DrawlandRequest, signal: AbortSignal, progress: (line: string) => void) {
    const response = await fetch('/api/maps/drawland', {
      signal, method: 'POST', body: JSON.stringify(input),
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    });
    if (!response.ok) throw new Error((await response.json()).error ?? response.statusText);
    if (!response.body) throw new Error('No map response.');
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error('Map connection interrupted. Try again.');
      // Only scan new data. The final SVG can span hundreds of chunks.
      const parts = value.split('\n');
      pending += parts.shift();
      for (const part of parts) {
        const event = JSON.parse(pending);
        if (event.error) throw new Error(event.error);
        if (event.svg) return event.svg as string;
        progress(event.progress);
        pending = part;
      }
    }
  },
  deoverlap: (strokes: number[][], tolerance: number) => request<{ index: number; coords: number[] }[]>('/api/deoverlap', { method: 'POST', body: JSON.stringify({ strokes, tolerance }) }),
  importMap: (input: { north: number; south: number; east: number; west: number; name: string; dataSource: 'openstreetmap' | 'terrain' | 'both'; contourInterval?: number; relief?: boolean }) => request<ImportedMap>('/api/maps/import', { method: 'POST', body: JSON.stringify(input) }),
  uploadFluidNCFile: (input: { address: string; projectName: string; filename: string; content: string }) => request<{ path: string }>('/api/fluidnc/upload', { method: 'POST', body: JSON.stringify(input) }),
  runFluidNCFile: (input: { address: string; path: string }) => request<{ ok: true }>('/api/fluidnc/run', { method: 'POST', body: JSON.stringify(input) }),
};
