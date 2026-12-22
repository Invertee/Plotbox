import { useRef, useState } from 'react';

export const starterScript = `title("City sketch")
output(region)
const city = view({ id: "city" }, "city-grain")
const label = { at: page.center, text: "CITY", size: 6 }
compose.mask({ from: areas.grow(areas.text(label), 1), occludes: [city] })
draw({ id: "title", from: lines.text(label) })`;

type Props = { script: string; busy: boolean; change: (s: string) => void; run: () => void };

export function DrawlandScript({ script, busy, change, run }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  async function load(input: HTMLInputElement) {
    const item = input.files?.[0];
    input.value = '';
    if (!item) return;
    try {
      const source = await item.text();
      if (source.length > 64000) throw new Error('Scripts can contain up to 64,000 characters.');
      change(source);
      setError('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  function save() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    link.download = 'plotbox-map.js';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const panel = (expanded: boolean) => <div className="stack drawland-script">
    <div className="script-actions">
      <button className="button" type="button" disabled={busy} onClick={() => file.current?.click()}>Load</button>
      <button className="button" type="button" onClick={save}>Save</button>
      <button className="button" type="button" onClick={() => expanded ? dialog.current?.close() : dialog.current?.showModal()}>{expanded ? 'Collapse' : 'Expand'}</button>
      <button className="button primary" type="button" disabled={busy || !script.trim()} onClick={() => { dialog.current?.close(); run(); }}>Regen</button>
    </div>
    <div className="script-source">
      <pre aria-hidden="true">{script.split('\n').map((_, i) => i + 1).join('\n')}</pre>
      <textarea aria-label="Drawland script" value={script} wrap="off" spellCheck={false} disabled={busy} maxLength={64000}
        onScroll={event => { event.currentTarget.previousElementSibling!.scrollTop = event.currentTarget.scrollTop; }}
        onChange={event => change(event.target.value)} />
    </div>
    {error && <div className="notice error">{error}</div>}
    <small>Use <code>output(region)</code> for the picker or specify coordinates in <code>output</code>. Supports built-in views, inline GeoJSON FeatureCollections and array <code>map</code> and <code>forEach</code> with arrow functions (1,000 total iterations). File reads and external URLs are unavailable.</small>
  </div>;
  return <>
    <input hidden type="file" accept=".js,.txt" ref={file} onChange={e => void load(e.currentTarget)} />
    {panel(false)}
    <dialog aria-label="Edit Drawland script" className="script-dialog" ref={dialog}>{panel(true)}</dialog>
  </>;
}
