export const ARCHETYPES: Record<string, unknown>;
export const PALETTES: Record<string, [string, string][]>;
export function newSpecimenName(): string;
export function generate(options: {
  seed: string;
  arch?: string;
  weird: number;
  spacing: number;
  pens: number;
  dimensions: [number, number];
  orient: 'portrait';
  margin: number;
  label: boolean;
  sort: boolean;
}): { strokes: { pen: number; pts: [number, number][] }[] };
