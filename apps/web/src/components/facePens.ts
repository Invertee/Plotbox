import type { ProjectState } from '@plotter/core';
import { FACE_INKS, faceAccents } from '@plotter/algorithms';

export const isFacePass = (id: string) => FACE_INKS.some((ink) => ink.id === id);

export function facePens(
  { passes, pens }: Pick<ProjectState, 'passes' | 'pens'>,
  settings: ProjectState['algorithmSettings']
) {
  const other = {
    passes: passes.filter((p) => !isFacePass(p.id)),
    pens: pens.filter((p) => !isFacePass(p.id)),
  };
  const first = other.passes[0];
  const base = other.pens.find((p) => p.id === (first?.separatePenId ?? first?.penId));
  if (!faceAccents(settings) || !base) return other;
  // Keep the project's existing pens (and their calibrations) intact.
  // Active passes are plotted in array order, so outlines go on last.
  return {
    passes: [
      ...other.passes,
      ...FACE_INKS.map(({ id, name }) => passes.find((p) => p.id === id) ?? { id, name, penId: id, enabled: true }),
    ],
    pens: [
      ...other.pens,
      ...FACE_INKS.map(
        (ink) =>
          pens.find((p) => p.id === ink.id) ?? {
            ...base,
            ...ink,
            mediaType: 'pen' as const,
            widthMm: ink.id === 'face-outline' ? base.widthMm : 0.45,
          }
      ),
    ],
  };
}
