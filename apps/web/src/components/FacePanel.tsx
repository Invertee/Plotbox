import { memo, useState } from 'react';
import { Ban, Shuffle } from 'lucide-react';
import type { ProjectState } from '@plotter/core';
import { FACE_GENERATOR, FACE_PIECES, algorithmDefaults, faceEdits, faceLayout, facePiecePreview, type FaceEdit, type FaceTile } from '@plotter/algorithms';
import { NumberInput } from './NumberInput';
import { FACE_INKS, faceAccents } from '@plotter/algorithms';

type Settings = ProjectState['algorithmSettings'];
type Piece = typeof FACE_PIECES[number]['key'];
const defaults = algorithmDefaults(FACE_GENERATOR.id);
const controls = Object.fromEntries(FACE_GENERATOR.controls.map(control => [control.key, control]));
const newSeed = () => Math.floor(Math.random() * 999999) + 1;

const PieceDrawing = memo(function PieceDrawing({ part, name }: { part: Piece; name: string }) {
  if (name === 'mix') return <Shuffle size={16} aria-hidden />;
  if (name === 'none') return <Ban size={16} aria-hidden />;
  const strokes = facePiecePreview(part, name);
  const points = strokes.flatMap(stroke => stroke.points);
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  const pad = Math.max(width, height) * 0.08;
  const d = strokes.map(stroke => 'M' + stroke.points.map(point => point.x + ',' + point.y).join(' ') + (stroke.closed ? 'Z' : '')).join(' ');
  return <svg width="46" height="32" viewBox={[left - pad, top - pad, width + 2 * pad, height + 2 * pad].join(' ')} aria-hidden>
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.35" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
});

function PiecePicker({ settings, change, face, single }: {
  settings: Settings; change: (patch: Settings) => void; face?: FaceTile; single: boolean;
}) {
  const [part, setPart] = useState<Piece>('hair');
  const { options: choices, label } = FACE_PIECES.find(piece => piece.key === part)!;
  const options = face && (part === 'glasses' || part === 'cheeks') ? [...choices, { value: 'none', label: 'None' }] : choices;
  const locked = FACE_PIECES.filter(({ key }) => settings[key] !== 'mix');
  const names = face?.pieces ?? settings;
  const display = (key: Piece) => names[key] === 'mix' ? 'Mix' : names[key] === 'none' ? 'None' : names[key];
  const select = (value: string) => {
    if (face) {
      const edits = faceEdits(settings);
      const edit: FaceEdit = { ...edits[face.id] };
      if (value === 'mix') delete edit[part];
      else {
        edit[part] = value;
        if (part === 'hair') delete edit.hat;
        if (part === 'hat') delete edit.hair;
      }
      if (Object.keys(edit).length) edits[face.id] = edit;
      else delete edits[face.id];
      change({ faceEdits: JSON.stringify(edits) });
      return;
    }
    const patch: Settings = { [part]: value };
    if (value !== 'mix') {
      if (part === 'hat' && (single || settings.hatChance === 0)) patch.hatChance = 100;
      if (part === 'hair' && (single || settings.hatChance === 100)) patch.hatChance = 0;
      if (part === 'glasses' && (single || settings.glassesChance === 0)) patch.glassesChance = 100;
      if (part === 'cheeks' && (single || settings.cheekChance === 0)) patch.cheekChance = 100;
    }
    change(patch);
  };
  return <div className="face-pieces stack">
    <div className="face-caption">
      <strong>Face pieces</strong>
      {!face && <button disabled={!locked.length} onClick={() => change(Object.fromEntries(locked.map(({ key }) => [key, 'mix'])))}>Mix all</button>}
    </div>
    <select aria-label="Face piece" value={part} onChange={event => setPart(event.target.value as Piece)}>
      {FACE_PIECES.map(({ key, label }) => <option key={key} value={key}>{label} · {display(key)}</option>)}
    </select>
    <div className="piece-grid" role="group" aria-label={label}>
      {options.map(({ value, label }) => <button key={value} title={label} aria-label={label} aria-pressed={value === names[part]} onClick={() => select(value)}>
        <PieceDrawing part={part} name={value} />
      </button>)}
    </div>
    <p className="panel-copy">{face ? 'Choose a piece for this face. Mix restores the sheet setting for that piece.' : 'Choose one style to repeat it, or mix styles across the page.'}</p>
  </div>;
}

export function FacePanel({ state, onChange, face, onDone }: {
  state: ProjectState; onChange: (settings: Settings) => void; face?: FaceTile; onDone: () => void;
}) {
  const settings = { ...defaults, ...state.algorithmSettings };
  const change = (patch: Settings) => onChange({ ...settings, ...patch });
  const { columns, rows, headWidthMm } = faceLayout(state.canvas, settings);
  const count = rows * columns;
  const edits = faceEdits(settings);
  if (face) {
    const resetFace = () => {
      delete edits[face.id];
      change({ faceEdits: JSON.stringify(edits) });
    };
    const shuffleFace = () => change({ faceEdits: JSON.stringify({
      ...edits, [face.id]: { ...edits[face.id], seed: newSeed() },
    }) });
    return <>
      <div className="face-caption">
        <strong>Column {face.column + 1} · Row {face.row + 1}</strong>
        <button onClick={onDone}>Done</button>
      </div>
      <button className="button primary" onClick={shuffleFace}><Shuffle size={14} /> Shuffle this face</button>
      <PiecePicker settings={settings} change={change} face={face} single />
      <button className="button quiet" disabled={!edits[face.id]} onClick={resetFace}>Reset this face</button>
    </>;
  }
  const coloured = faceAccents(settings);
  const passes = coloured ? state.passes.filter(pass => pass.id === 'face-outline')
    : settings.colourMode === 'single' ? state.passes.slice(0, 1) : state.passes;
  const width = passes.length ? Math.max(...passes.map(pass => state.pens.find(pen => pen.id === pass.penId)?.widthMm ?? 0.3)) : 0.3;
  const crowd = Math.round((state.canvas.widthMm - 2 * state.canvas.marginMm) / Math.max(24, width * 60));
  const numberInput = (key: string, value: number) => {
    const { min, max, label } = controls[key]!;
    return <label>{label}<NumberInput min={min} max={max} step={1} value={value}
      onValueChange={next => change({ [key]: Math.max(min!, Math.min(max!, Math.round(next))), ...(key === 'rows' ? { autoRows: false } : {}) })} /></label>;
  };
  return <>
    <div className="face-seed">
      {numberInput('seed', Number(settings.seed))}
      <button className="button primary" onClick={() => change({ seed: newSeed() })}>
        <Shuffle size={14} /> Shuffle faces
      </button>
    </div>
    <p className="panel-copy">Click a face in the preview to edit just that face.</p>
    {Object.keys(edits).length > 0 && <button className="button quiet compact-button" onClick={() => change({ faceEdits: '' })}>Clear individual edits ({Object.keys(edits).length})</button>}
    <div className="source-placement face-layout">
      <div className="face-caption">
        <strong>{count} {count === 1 ? 'face' : 'faces'}</strong>
        <span>{headWidthMm.toFixed(1)} mm head width</span>
      </div>
      <div className="face-presets">
        <button className="button" onClick={() => change({ columns: 1, rows: 1, autoRows: false })}>1 face</button>
        <button className="button" onClick={() => change({ columns: 3, rows: 2, autoRows: false })}>6 faces</button>
        <button className="button" onClick={() => change({ columns: Math.min(controls.columns!.max!, Math.max(1, crowd)), autoRows: true })}>Crowd</button>
      </div>
      <div className="field-row">{numberInput('columns', columns)}{numberInput('rows', rows)}</div>
      <label className="check-field"><input type="checkbox" checked={Boolean(settings.autoRows)} onChange={event => change({ autoRows: event.target.checked, rows })} /> Fit rows to paper</label>
      {headWidthMm < width * 26 && <p className="panel-copy">Small details may merge with a {width} mm pen. Try fewer faces or a finer pen.</p>}
    </div>
    {FACE_GENERATOR.controls.filter(control => control.type === 'range' && !['columns', 'rows'].includes(control.key)).map(({ key, label, unit, min, max, step }) =>
      <label key={key} className="range-field">
        <span><span>{label}</span><output>{settings[key]}{unit}</output></span>
        <input type="range" aria-label={label} min={min} max={max} step={step} value={Number(settings[key])} onChange={event => change({ [key]: Number(event.target.value) })} />
      </label>)}
    <fieldset className="source-placement">
      <legend>Bold accents</legend>
      <div className="face-caption">
        <button className="button quiet compact-button" onClick={() => change({ colourHats: !coloured, colourEyes: !coloured, colourAccessories: !coloured })}>
          {coloured ? 'Clear colours' : 'Colour all'}
        </button>
        <div className="face-inks">{FACE_INKS.map(ink => {
          const penId = state.passes.find(p => p.id === ink.id)?.penId ?? ink.id;
          const pen = state.pens.find(p => p.id === penId) ?? ink;
          return <span key={ink.id} title={pen.name} style={{ background: pen.color }} />;
        })}</div>
      </div>
      {['colourHats', 'colourEyes', 'colourAccessories'].map(key =>
        <label key={key} className="check-field"><input type="checkbox" checked={!!settings[key]}
          onChange={event => change({ [key]: event.target.checked })} /> {controls[key]!.label}</label>)}
      <small>Fill hats, eyes, glasses, earrings and cheek details. Black outlines plot last. Edit inks in Pens &amp; passes.</small>
    </fieldset>
    <PiecePicker settings={settings} change={change} single={count === 1} />
    {!coloured && <label>Pen passes<select value={String(settings.colourMode)} onChange={event => change({ colourMode: event.target.value })}>
      {controls.colourMode!.options!.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select></label>}
    <p className="panel-copy">Use a 0.2–0.5 mm fineliner. Fine details adapt to the width set in Pens &amp; passes.</p>
  </>;
}
