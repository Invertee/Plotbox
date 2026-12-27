import { useEffect, useRef, useState } from 'react';
import type { Project } from '@plotter/core';
import { api, ApiError } from './api';
import { useEditorStore } from './store';

export type SaveState = 'saved' | 'saving' | 'error' | 'conflict';

export function useMcpSync(project: Project | undefined, dirty: boolean, setSaveState: (state: SaveState) => void) {
  const [syncError, setSyncError] = useState('');
  const pending = useRef<Promise<void> | undefined>(undefined);
  useEffect(() => {
    if (project?.mode !== 'mcp') return;
    let stopped = false;
    let timeout: number;
    const current = () => !stopped && useEditorStore.getState().project === project;
    const refresh = async () => {
      try {
        const next = await api.getChanges(project.id, project.updatedAt);
        if (!current()) return;
        setSyncError('');
        if (next) useEditorStore.getState().setProject(next);
      } catch (error) {
        if (!current()) return;
        if (error instanceof ApiError && error.status === 404) {
          setSyncError('Project deleted. Return to projects.');
          return;
        }
        setSyncError('Reconnecting to Plotbox…');
      }
      if (current()) timeout = window.setTimeout(refresh, 1500);
    };
    if (dirty) {
      setSaveState('saving');
      timeout = window.setTimeout(async () => {
        // If a previous edit is still saving, wait for its new revision.
        await pending.current;
        if (!current()) return;
        pending.current = api.saveProject(project.id, project.name, project.state, project.updatedAt)
          .then(summary => {
            const store = useEditorStore.getState();
            if (current()) {
              store.markSaved(summary, project);
              setSaveState('saved');
            } else if (store.dirty && store.project?.id === project.id && store.project.updatedAt === project.updatedAt) {
              // Preserve edits made while the previous save was in flight.
              useEditorStore.setState({ project: { ...store.project, updatedAt: summary.updatedAt } });
            }
          }).catch(error => {
            if (current()) setSaveState(error instanceof ApiError && error.status === 409 ? 'conflict' : 'error');
          });
      }, 750);
    } else {
      timeout = window.setTimeout(refresh, 1500);
    }
    return () => { stopped = true; window.clearTimeout(timeout); };
  }, [project, dirty, setSaveState]);
  return syncError;
}
