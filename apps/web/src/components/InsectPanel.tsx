import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { insectPalettes, newSpecimenName } from '@plotter/algorithms';
import { makeId, type ProjectState } from '@plotter/core';

export function InsectPanel({ state, updateState }: {
  state: ProjectState;
  updateState: (update: Partial<ProjectState>) => void;
}) {
  const [palette, setPalette] = useState(String(state.algorithmSettings.insectPalette ?? 'jewel'));
  const [count, setCount] = useState(Number(state.algorithmSettings.colourCount ?? 3));
  const colours = insectPalettes[palette]!.slice(0, count);
  const applyPalette = () => {
    const pens = [...state.pens];
    const passes = [...state.passes];
    for (const [index, [color, name]] of colours.entries()) {
      const pass = passes[index + 1];
      if (pass) {
        const penIndex = pens.findIndex(pen => pen.id === pass.penId);
        if (penIndex >= 0) pens[penIndex] = { ...pens[penIndex]!, color, name };
      } else {
        const penId = makeId('pen');
        pens.push({ id: penId, color, name, mediaType: 'pen', widthMm: 0.3, xyFeed: 2500, zUp: 0, zDown: -10, zUpFeed: 600, zDownFeed: 600 });
        passes.push({ id: makeId('pass'), penId, name: `Colour ${index + 1}`, enabled: true });
      }
    }
    updateState({ passes, pens, algorithmSettings: { ...state.algorithmSettings, colourCount: count, insectPalette: palette, monochrome: false } });
  };
  return <>
    <button className="button quiet full" onClick={() => updateState({ algorithmSettings: { ...state.algorithmSettings, specimen: newSpecimenName() } })}>
      <RefreshCw size={15} /> New specimen
    </button>
    <p className="panel-copy">The name seeds the drawing. Increase weirdness to mix parts from other insects. The first pass draws the outlines and label.</p>
    <details>
      <summary>Insectdraw pen palettes</summary>
      <div className="stack">
        <label>Palette<select value={palette} onChange={event => setPalette(event.target.value)}>
          {Object.keys(insectPalettes).map(key => <option value={key} key={key}>{key[0]!.toUpperCase() + key.slice(1)}</option>)}
        </select></label>
        <label>Colour passes<select value={count} onChange={event => setCount(Number(event.target.value))}>
          {[1, 2, 3].map(value => <option key={value}>{value}</option>)}
        </select></label>
        <small>Sets pen colours and names for {count === 1 ? 'pass 2' : `passes 2–${count + 1}`} and adds any missing passes.</small>
        <button className="button quiet full" onClick={applyPalette}>
          {colours.map(([color, name]) => <span key={name} title={name} style={{ background: color, width: 12, height: 12, borderRadius: '50%' }} />)}
          Apply palette
        </button>
      </div>
    </details>
  </>;
}
