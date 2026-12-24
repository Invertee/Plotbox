import { makeId, type PenProfile, type PlotPass, type ProjectState } from '@plotter/core';

type Tools = Pick<ProjectState, 'passes' | 'pens'>;
export type Feeds = Partial<Pick<PenProfile, 'xyFeed' | 'zUpFeed' | 'zDownFeed'>>;

export function cloneTool(pen: PenProfile, pass: PlotPass) {
  const copy = { ...pen, id: makeId('pen'), name: pen.name + ' copy' };
  const newPass: PlotPass = { id: makeId('pass'), penId: copy.id, name: pass.name + ' copy', enabled: true };
  return { pen: copy, pass: newPass };
}

export function applyFeeds(pens: PenProfile[], ids: Set<string>, feeds: Feeds) {
  const rates = Object.values(feeds);
  if (!rates.length || !rates.every((rate) => Number.isFinite(rate) && rate >= 1)) return pens;
  return pens.map((pen) => (ids.has(pen.id) ? { ...pen, ...feeds } : pen));
}

// All members refer directly to the retained pen, even after multiple
// merges. Artwork, selections and per-pass placement keep their own IDs.
export function mergePens({ passes, pens }: Tools, ids: Set<string>, keep: string) {
  const tools = pens.filter((p) => ids.has(p.id));
  if (
    !ids.has(keep) ||
    tools.length !== ids.size ||
    ids.size < 2 ||
    tools.some((t) => (t.mediaType ?? 'pen') !== (tools[0]!.mediaType ?? 'pen'))
  )
    return passes;
  return passes.map((p) =>
    !ids.has(p.penId) || p.penId === keep
      ? p
      : {
          ...p,
          penId: keep,
          separatePenId: p.separatePenId ?? p.penId,
        }
  );
}

export function separatePen({ separatePenId, ...pass }: PlotPass): PlotPass {
  return { ...pass, penId: separatePenId ?? pass.penId };
}

// A generated palette (face inks, raster colours, etc.) can disappear
// when the algorithm changes. Restore any persistent passes it hosted.
export function restoreMissingPens(state: ProjectState): ProjectState {
  if (!state.passes.some((p) => p.separatePenId)) return state;
  const available = new Set(state.pens.map((p) => p.id));
  const owners = new Set(state.passes.filter((p) => !p.separatePenId && available.has(p.penId)).map((p) => p.penId));
  if (!state.passes.some((p) => p.separatePenId && !owners.has(p.penId))) return state;
  return { ...state, passes: state.passes.map((p) => (p.separatePenId && !owners.has(p.penId) ? separatePen(p) : p)) };
}
