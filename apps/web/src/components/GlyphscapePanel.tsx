import { memo, useState } from 'react';
import { MapPin, RefreshCw, Shuffle, Trash2, X } from 'lucide-react';
import { makeId, type ProjectState, type Point } from '@plotter/core';
import {
  GLYPHSCAPE,
  algorithmDefaults,
  glyphThemes,
  glyphThemeNames,
  glyphPreview,
  glyphPins,
  type GlyphPin,
} from '@plotter/algorithms';
import { NumberInput } from './NumberInput';

type Settings = ProjectState['algorithmSettings'];
type Theme = (typeof glyphThemeNames)[number];
type Pens = Pick<ProjectState, 'passes' | 'pens'>;
const defaults = algorithmDefaults(GLYPHSCAPE.id);
const colours = ['#17203a', '#3185ac', '#ca334c', '#88a629', '#6752a0', '#e59c1a', '#087e73', '#ae5d34'];
const palettes = [
  { name: 'Metro', inks: colours },
  { name: 'Lido', inks: ['#18284f', '#ef6045', '#008a9a', '#f1aa17', '#c44272', '#5842a5', '#498034', '#ae5d34'] },
  { name: 'Forest', inks: ['#153a39', '#558446', '#bd5726', '#a59128', '#6e91aa', '#563834', '#983e5d', '#494893'] },
  { name: 'Neon', inks: ['#181946', '#ec2863', '#028dea', '#8524be', '#fb7b02', '#20ac8e', '#a3b21c', '#a42e34'] },
];
const scenes: { label: string; themes: Theme[]; settings: Settings }[] = [
  { label: 'Downtown', themes: ['city'], settings: { layout: 'river', coverage: 39, spread: 6, spacing: 3.8, seed: 169 } },
  { label: 'Boardwalk', themes: ['beach', 'people', 'city'], settings: { coverage: 38, turns: 20, seed: 472 } },
  { label: 'Wild trails', themes: ['nature', 'people'], settings: { coverage: 43, style: 'pipes', roads: false, seed: 53 } },
  {
    label: 'Big top',
    themes: ['circus', 'people', 'abstract'],
    settings: { layout: 'scatter', coverage: 41, style: 'springs', roads: false, seed: 57 },
  },
  {
    label: 'Switchboard',
    themes: ['industry', 'abstract'],
    settings: { coverage: 16, length: 62, turns: 19, tracks: 4, seed: 187 },
  },
  { label: 'All together', themes: glyphThemeNames, settings: { coverage: 40, seed: 672 } },
];
const newSeed = () => Math.floor(Math.random() * 999999) + 1;
const title = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);

// Keep existing pens and their calibration, including any temporarily unused passes.
export function ensureGlyphscapePens({ pens, passes }: Pens, count: number): Pens {
  const next = { pens: [...pens], passes: [...passes] };
  const base = pens.find((pen) => (pen.mediaType ?? 'pen') === 'pen');
  for (let index = passes.length; index < Math.min(count, colours.length); index++) {
    const penId = makeId('pen');
    next.pens.push({
      zUp: 0,
      zDown: -10,
      xyFeed: 2500,
      zUpFeed: 600,
      zDownFeed: 600,
      ...base,
      id: penId,
      name: `Glyphscape ${index + 1}`,
      color: colours[index]!,
      widthMm: 0.5,
      mediaType: 'pen',
    });
    next.passes.push({ id: makeId('pass'), name: `Pass ${index + 1}`, penId, enabled: true });
  }
  return next;
}

export type Stamp = { name: string; scale: number; index?: number };

export function stampGlyph(state: ProjectState, stamp: Stamp, point: Point) {
  const pins = glyphPins(state.algorithmSettings);
  const { marginMm, widthMm, heightMm } = state.canvas;
  const position = (v: number, size: number) => Math.min(1, Math.max(0, (v - marginMm) / Math.max(1, size - 2 * marginMm)));
  const pin: GlyphPin = {
    name: stamp.name,
    scale: stamp.scale,
    x: position(point.x, widthMm),
    y: position(point.y, heightMm),
  };
  pins[stamp.index ?? pins.length] = pin;
  return { ...state.algorithmSettings, pins: JSON.stringify(pins) };
}

const SymbolDrawing = memo(function SymbolDrawing({ name, w, h }: { name: string; w: number; h: number }) {
  return (
    <svg viewBox="-0.65 -0.65 13.3 13.3" style={{ aspectRatio: w / h }} preserveAspectRatio="none" aria-hidden>
      {glyphPreview(name).map((p) => (
        <path
          key={p.id}
          d={'M' + p.points.map((pt) => pt.x + ',' + pt.y).join(' ') + (p.closed ? 'Z' : '')}
          fill="none"
          stroke={colours[Number(p.passId)]}
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
});

export function GlyphscapePanel({
  state,
  change,
  updateState,
  stamp,
  setStamp,
}: {
  state: ProjectState;
  change: (settings: Settings) => void;
  updateState: (patch: Partial<ProjectState>) => void;
  stamp?: Stamp;
  setStamp: (stamp?: Stamp) => void;
}) {
  const settings = { ...defaults, ...state.algorithmSettings };
  const [category, setCategory] = useState<Theme>('city');
  const [scale, setScale] = useState(1);
  const pins = glyphPins(settings);
  const count = Math.min(Number(settings.colourCount), state.passes.length);
  const patch = (update: Settings) => change({ ...settings, colourCount: count, ...update });
  const active = state.passes.slice(0, count);
  const penFor = (id: string) => state.pens.find((p) => p.id === id);
  const apply = (inks: string[]) =>
    updateState({
      pens: state.pens.map((p) => {
        const i = active.findIndex((pass) => pass.penId === p.id);
        return i < 0 ? p : { ...p, color: inks[i]! };
      }),
    });
  const field = (key: string) => {
    const control = GLYPHSCAPE.controls.find((c) => c.key === key)!;
    const { label, min, max, step = 1, unit } = control;
    const value = key === 'colourCount' ? count : settings[key]!;
    if (control.type === 'boolean')
      return (
        <label className="check-field" key={key}>
          <input type="checkbox" checked={Boolean(value)} onChange={(event) => patch({ [key]: event.target.checked })} />
          {label}
        </label>
      );
    if (control.type === 'select')
      return (
        <label key={key}>
          {label}
          <select value={String(value)} onChange={(event) => patch({ [key]: event.target.value })}>
            {control.options!.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      );
    if (control.type === 'number')
      return (
        <label key={key}>
          {label}
          <NumberInput
            min={min}
            max={max}
            value={Number(value)}
            onValueChange={(v) => patch({ [key]: Math.max(min!, Math.min(max!, Math.round(v))) })}
          />
        </label>
      );
    return (
      <label className="range-field" key={key}>
        <span>
          <span>{label}</span>
          <output>
            {value}
            {unit}
          </output>
        </span>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={Number(value)}
          onChange={(event) => patch({ [key]: Number(event.target.value) })}
        />
      </label>
    );
  };
  const selectedThemes = glyphThemeNames.filter((key) => settings[key]);
  return (
    <div className="glyphscape stack">
      <label>
        Scene preset
        <select
          value=""
          onChange={(event) => {
            const preset = scenes.find((p) => p.label === event.target.value);
            if (!preset) return;
            const enabled = Object.fromEntries(glyphThemeNames.map((k) => [k, preset.themes.includes(k)]));
            change({ ...defaults, ...enabled, ...preset.settings, colourCount: count, pins: JSON.stringify(pins) });
          }}
        >
          <option value="" disabled>
            Load a starting layout…
          </option>
          {scenes.map((s) => (
            <option key={s.label}>{s.label}</option>
          ))}
        </select>
      </label>
      <div className="field-row compact">
        {field('seed')}
        <button className="button quiet" onClick={() => patch({ seed: newSeed() })}>
          <Shuffle size={14} /> New scene
        </button>
      </div>
      <strong>Mix themes</strong>
      <div className="gs-themes">{glyphThemeNames.map(field)}</div>
      {!selectedThemes.length && <small>Only pinned glyphs and connectors will be drawn.</small>}
      {field('colourCount')}
      <div className="gs-inks">
        {active.map((pass) => {
          const pen = penFor(pass.penId);
          return (
            pen && (
              <input
                key={pass.id}
                aria-label={pass.name + ' colour'}
                title={pass.name + (pass.enabled ? '' : ' (disabled)')}
                type="color"
                value={pen.color}
                onChange={(e) =>
                  updateState({ pens: state.pens.map((p) => (p === pen ? { ...p, color: e.target.value } : p)) })
                }
              />
            )
          );
        })}
      </div>
      <small>
        Uses the first {count} {count === 1 ? 'pass' : 'passes'} in Pens &amp; passes.{' '}
        {active.some((p) => !p.enabled) && 'Some are disabled.'}
      </small>
      <details>
        <summary>Pen palettes</summary>
        <div className="stack">
          {palettes.map((p) => (
            <button className="button quiet" key={p.name} onClick={() => apply(p.inks)}>
              {p.name}
              {p.inks.slice(0, count).map((ink) => (
                <span key={ink} className="gs-swatch" style={{ background: ink }} />
              ))}
            </button>
          ))}
        </div>
      </details>
      <details open>
        <summary>Layout</summary>
        <div className="stack">
          {field('layout')}
          {field('spacing')}
          {field('coverage')}
          {settings.layout !== 'scatter' && field('spread')}
          {field('variation')}
          <small>Spacing expands for wider pens. A smaller grid packs in more detail.</small>
        </div>
      </details>
      <details>
        <summary>Pin glyphs on paper ({pins.length})</summary>
        <div className="stack">
          <small>Choose a glyph, then click the paper. Pins snap to free space and stay when you shuffle.</small>
          <div className="field-row compact">
            <label>
              Library
              <select value={category} onChange={(event) => setCategory(event.target.value as Theme)}>
                {glyphThemeNames.map((k) => (
                  <option key={k} value={k}>
                    {title(k)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Size
              <select
                value={scale}
                onChange={(event) => {
                  const size = Number(event.target.value);
                  setScale(size);
                  if (stamp) setStamp({ ...stamp, scale: size });
                }}
              >
                {[1, 1.5, 2, 2.5, 3].map((n) => (
                  <option value={n} key={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="gs-library">
            {glyphThemes[category].map((g) => (
              <button
                key={g.name}
                disabled={pins.length >= 64}
                aria-pressed={stamp?.name === g.name && stamp.index === undefined}
                onClick={() => setStamp({ name: g.name, scale })}
              >
                <SymbolDrawing {...g} />
                {g.name}
              </button>
            ))}
          </div>
          {stamp && (
            <button className="button quiet" onClick={() => setStamp(undefined)}>
              <X size={14} /> Cancel placing {stamp.name}
            </button>
          )}
          {pins.map((pin, index) => (
            <div className="gs-pin" key={index}>
              <button
                className="button quiet"
                onClick={() => {
                  setScale(pin.scale);
                  setStamp({ ...pin, index });
                }}
              >
                <MapPin size={13} /> Move {pin.name} · {pin.scale}×
              </button>
              <button
                className="icon-button small"
                aria-label={'Remove ' + pin.name}
                onClick={() => {
                  setStamp(undefined);
                  patch({ pins: JSON.stringify(pins.filter((_, i) => i !== index)) });
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      </details>
      <details>
        <summary>Connectors &amp; fillers</summary>
        <div className="stack">
          {field('style')}
          {field('fill')}
          {field('length')}
          {field('turns')}
          {!['wire', 'pipes'].includes(String(settings.style)) && field('tracks')}
          {field('decoration')}
          {field('specks')}
          {field('roads')}
          <div className="field-row compact">
            {field('routeSeed')}
            <button className="button quiet" onClick={() => patch({ routeSeed: newSeed() })}>
              <RefreshCw size={14} /> Reroute
            </button>
          </div>
        </div>
      </details>
    </div>
  );
}
