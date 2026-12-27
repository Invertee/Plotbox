import type { CanvasSettings, PlotPath, ProjectState } from './index';

export function fitsCanvas(canvas: CanvasSettings, paths: PlotPath[]) {
  const { widthMm, heightMm, marginMm: m } = canvas;
  return m >= 0 && widthMm > 2 * m && heightMm > 2 * m && paths.every(path =>
    path.points.every(({ x, y }) => x >= m && x <= widthMm - m && y >= m && y <= heightMm - m));
}

// Paths belong to the pass. Removing an occupied pass must never silently lose artwork.
export function removeMcpPass(state: ProjectState, passId: string): ProjectState {
  const pass = state.passes.find(item => item.id === passId);
  if (!pass) throw new Error('Unknown pass.');
  if (state.passes.length === 1) throw new Error('Keep at least one pass.');
  if (state.geometry.paths.some(path => path.passId === passId)) throw new Error('Move or delete the shapes on this pass first.');
  const passes = state.passes.filter(item => item !== pass);
  if (pass.separatePenId || passes.some(item => item.penId === pass.penId)) throw new Error('Separate merged pens in Plotbox first.');
  const reassign = <T extends { passId: string }>(item: T) => item.passId === passId ? { ...item, passId: passes[0]!.id } : item;
  return {
    ...state, passes, pens: state.pens.filter(pen => pen.id !== pass.penId),
    layers: state.layers.map(reassign),
    border: state.border && reassign(state.border),
    mapTitle: state.mapTitle && reassign(state.mapTitle),
  };
}
