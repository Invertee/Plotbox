import type { ProjectState } from '@plotter/core';

const accents = [
  { id: 'london-brick', name: 'Oxide brick', color: '#91392b' },
  { id: 'london-lamp', name: 'Gaslight', color: '#c58a22' },
];

export const isLondonPass = (id: string) => accents.some((ink) => ink.id === id);

// Keep any existing calibration when changing the palette or the street layout.
// Generated passes belong to this style only.
export function londonPens(
  { pens, passes }: Pick<ProjectState, 'passes' | 'pens'>,
  settings: ProjectState['algorithmSettings']
) {
  const manual = passes.filter((p) => !isLondonPass(p.id));
  const tools = pens.filter((p) => !isLondonPass(p.id));
  const first = manual[0];
  const base = tools.find((p) => p.id === (first?.separatePenId ?? first?.penId));
  if (settings.blockStyle === 'victorian' && base) {
    const count = settings.buildingInks === 'both' ? 2 : settings.buildingInks === 'brick' ? 1 : 0;
    accents.forEach((ink, index) => {
      const existing = passes.find((p) => p.id === ink.id);
      if (index >= count && !existing) return;
      tools.push(pens.find((p) => p.id === ink.id) ?? { ...base, ...ink, mediaType: 'pen' });
      manual.push(existing ?? { id: ink.id, name: ink.name, penId: ink.id, enabled: true });
    });
  }
  return { pens: tools, passes: manual };
}
