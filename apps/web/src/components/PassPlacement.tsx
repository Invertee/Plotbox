import type { PassTransform } from '@plotter/core';
import { NumberInput } from './NumberInput';

export const aligned: PassTransform = { scalePercent: 100, rotationDegrees: 0, offsetXmm: 0, offsetYmm: 0 };

export function PassSlider({ name, angle, value, change }: { name: string; angle?: boolean; value: number; change: (v: number) => void }) {
  const label = name + (angle ? ' rotation' : ' scale');
  const min = angle ? -180 : 1, max = angle ? 180 : 300;
  return <div className="range-field">
    <span>{label} ({angle ? '°' : '%'})<NumberInput aria-label={label} min={min} max={max} step="0.1" value={value}
      onValueChange={n => change(Math.max(min, Math.min(max, n)))} /></span>
    <input type="range" aria-label={label} min={min} max={max} step={0.1} value={value}
      onChange={event => change(Number(event.target.value))} />
  </div>;
}

export function PassPlacement({ name, value, change }: { name: string; value: PassTransform; change: (patch: Partial<PassTransform>) => void }) {
  return <>
    <PassSlider name={name} value={value.scalePercent} change={scalePercent => change({ scalePercent })} />
    <PassSlider name={name} angle value={value.rotationDegrees ?? 0} change={rotationDegrees => change({ rotationDegrees })} />
    <div className="field-row compact">
      <label>X (mm)<NumberInput step="0.1" value={value.offsetXmm} onValueChange={offsetXmm => change({ offsetXmm })} /></label>
      <label>Y (mm)<NumberInput step="0.1" value={value.offsetYmm} onValueChange={offsetYmm => change({ offsetYmm })} /></label>
    </div>
  </>;
}
