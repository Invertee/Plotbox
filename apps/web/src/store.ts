import { create } from 'zustand';
import { restoreMissingPens } from './penManagement';
import type { PlotGeometry, Project, ProjectState, ProjectSummary } from '@plotter/core';

type EditorStore = {
  project?: Project;
  dirty: boolean;
  setProject: (project?: Project) => void;
  updateState: (update: Partial<ProjectState> | ((state: ProjectState) => ProjectState)) => void;
  updateName: (name: string) => void;
  setGeometry: (geometry: PlotGeometry) => void;
  markSaved: (summary?: ProjectSummary, snapshot?: Project) => void;
};

export const useEditorStore = create<EditorStore>((set) => ({
  dirty: false,
  setProject: (project) => set({
    project: project?.state.passes.some(pass => pass.separatePenId) ? { ...project, state: restoreMissingPens(project.state) } : project,
    dirty: false,
  }),
  updateState: (update) => set((current) => {
    if (!current.project) return current;
    const state = typeof update === 'function' ? update(current.project.state) : { ...current.project.state, ...update };
    return { project: { ...current.project, state: restoreMissingPens(state) }, dirty: true };
  }),
  updateName: (name) => set((current) => current.project ? ({ project: { ...current.project, name }, dirty: true }) : current),
  setGeometry: (geometry) => set((current) => current.project ? ({ project: { ...current.project, state: { ...current.project.state, geometry } }, dirty: true }) : current),
  markSaved: (summary, snapshot) => set((current) => {
    if (!current.project || (snapshot && current.project !== snapshot) || (summary && summary.id !== current.project.id)) return current;
    // The server acknowledges this snapshot. Keep its immutable state (and all
    // preview caches) rather than installing a parsed copy of the same drawing.
    return { project: summary ? { ...current.project, widthMm: summary.widthMm, heightMm: summary.heightMm, updatedAt: summary.updatedAt } : current.project, dirty: false };
  }),
}));
