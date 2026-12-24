import type { AlgorithmDefinition, ControlDefinition } from './index';

const variants = new Set([
  'tonal-area-fill',
  'colour-tonal-area-fill',
  'hatch',
  'crosshatch',
  'adaptive-crosshatch',
  'dither',
  'stipple',
  'tonal-dashes',
  'scanlines',
]);
export const isColourVariant = (id: string) =>
  id.startsWith('raster.') && id.endsWith('-v2') && variants.has(id.slice(7, -3));

// Reuse the originals' style controls so both versions stay comparable.
export function colourVariants(originals: AlgorithmDefinition[]): AlgorithmDefinition[] {
  const controls = (id: string) => originals.find((a) => a.id === 'raster.' + id)!.controls;
  const palette = controls('colour-separation').map((c) => ({
    ...c,
    default: c.key === 'colourCount' ? 5 : c.key === 'minRegionPixels' ? 3 : c.default,
  }));
  const dots = controls('stipple')
    .filter((c) => c.key !== 'distribution' && c.visibleWhen?.value !== 'scatter')
    .map(({ visibleWhen, ...control }) => control);
  const spacing: Record<string, number> = {
    hatch: 1.25,
    crosshatch: 1.5,
    'adaptive-crosshatch': 1.5,
    dither: 1,
    'tonal-dashes': 1.2,
  };
  return [...variants].map((style) => {
    const source = originals.find((a) => a.id === 'raster.' + style)!;
    const pure = style === 'stipple';
    const common: ControlDefinition[] = [
      ...palette,
      { key: 'colourStrength', label: 'Boost bright colours', type: 'range', min: 0, max: 100, unit: '%', default: 65 },
    ];
    const pattern = pure
      ? []
      : source.controls
          .filter((c) => !palette.some((p) => p.key === c.key))
          .map((c) => ({
            ...c,
            default: c.key === 'spacing' ? (spacing[style] ?? c.default) : c.key === 'skipWhiteAreas' ? true : c.default,
          }));
    if (!pure) common.push({ key: 'addStipple', label: 'Add tonal stippling', type: 'boolean', default: true });
    const detail: ControlDefinition[] = dots
      .filter((c) => !pattern.some((p) => p.key === c.key))
      .map((c) =>
        pure
          ? c
          : {
              ...c,
              visibleWhen: { key: 'addStipple', value: true },
              label: c.key === 'inkCoverage' ? 'Stipple density' : c.label,
              default: c.key === 'inkCoverage' ? 25 : c.key === 'shadowDot' ? 0.65 : c.default,
            }
      );
    return { ...source, id: source.id + '-v2', name: source.name + ' v2', controls: [...common, ...detail, ...pattern] };
  });
}
