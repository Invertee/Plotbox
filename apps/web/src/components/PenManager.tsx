import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Eye, EyeOff, Gauge, Link2, Merge, Plus, Search, Trash2, X } from 'lucide-react';
import { makeId, removeMcpPass, turtleDrawings, type PenProfile, type PlotPass, type PlotPath, type ProjectState } from '@plotter/core';
import { GLYPHSCAPE } from '@plotter/algorithms';
import { applyFeeds, cloneTool, mergePens, separatePen, type Feeds } from '../penManagement';
import { PenSettings } from './PenSettings';
import { isFacePass } from './facePens';
import { isLondonPass } from './londonPens';
import './PenManager.css';

interface Props {
  title: string;
  state: ProjectState;
  paths: PlotPath[];
  updateState: (update: Partial<ProjectState> | ((state: ProjectState) => ProjectState)) => void;
  cutting?: boolean;
  engraving?: boolean;
  suspended: boolean;
  onClose: () => void;
  onCapturePaintWell: (penId: string, passName: string) => void;
}

const count = (n: number, noun = 'pen') => n + ' ' + noun + (n === 1 ? '' : noun === 'pass' ? 'es' : 's');
const protectedPass = (id: string) =>
  isFacePass(id) || isLondonPass(id) || id.startsWith('colour-pass-') || id.startsWith('scribble-colour-pass-');

export function PenSummary({ state, open }: { state: ProjectState; open: () => void }) {
  const ids = new Set(state.passes.map((p) => p.penId));
  return (
    <button className="button full pen-summary" onClick={open}>
      <span>
        {state.pens
          .filter((p) => ids.has(p.id))
          .slice(0, 6)
          .map((p) => (
            <i key={p.id} style={{ background: p.color }} />
          ))}
      </span>
      Manage {count(ids.size, state.pens.some((p) => p.mediaType === 'rotary' || p.mediaType === 'blade') ? 'tool' : 'pen')}{' '}
      · {count(state.passes.length, 'pass')}
    </button>
  );
}

function FeedEditor({
  pens,
  selected,
  apply,
  cancel,
}: {
  pens: PenProfile[];
  selected: boolean;
  apply: (rates: Feeds) => void;
  cancel: () => void;
}) {
  const [values, setValues] = useState({ xyFeed: '', zUpFeed: '', zDownFeed: '' });
  const fields = [
    ['xyFeed', 'Drawing XY'],
    ['zUpFeed', 'Lift Z'],
    ['zDownFeed', 'Lower Z'],
  ] as const;
  const edits = Object.entries(values).filter(([, v]) => v !== '');
  const valid = pens.length > 0 && edits.length > 0 && edits.every(([, v]) => Number.isFinite(Number(v)) && Number(v) >= 1);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) apply(Object.fromEntries(edits.map(([k, v]) => [k, Number(v)])));
      }}
    >
      <h3>Feed speeds</h3>
      <p>
        {selected ? count(pens.length) + ' selected' : 'All ' + count(pens.length) + ' in this project'}. Disabled passes are
        included.
      </p>
      <p className="panel-copy">
        Enter speeds in mm/min. Leave a field blank to keep its current values. Travel speed stays unchanged.
      </p>
      {fields.map(([key, label]) => {
        const existing = new Set(pens.map((p) => p[key] ?? p.zFeed ?? 600));
        return (
          <label key={key}>
            {label} (mm/min)
            <input
              type="number"
              min="1"
              step="any"
              value={values[key]}
              placeholder={existing.size === 1 ? 'Current · ' + [...existing][0] : 'Mixed speeds'}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
            />
          </label>
        );
      })}
      <div className="pen-actions">
        <button className="button primary" type="submit" disabled={!valid}>
          Apply to {count(pens.length)}
        </button>
        <button type="button" className="button quiet" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function PenManager({
  title,
  state,
  paths,
  updateState,
  cutting,
  engraving,
  suspended,
  onClose,
  onCapturePaintWell,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState(new Set<string>());
  const [mode, setMode] = useState<'edit' | 'merge' | 'feed' | 'remove'>('edit');
  const [keep, setKeep] = useState('');
  const [message, setMessage] = useState('');
  const pathCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of paths) counts.set(p.passId, (counts.get(p.passId) ?? 0) + 1);
    return counts;
  }, [paths]);
  const [active, setActive] = useState(() => state.passes.find((p) => pathCounts.has(p.id))?.id ?? '');
  const byId = new Map(state.pens.map((p) => [p.id, p]));
  const ids = new Set(state.passes.map((p) => p.penId));
  const tools = state.pens.filter((p) => ids.has(p.id));
  const chosen = tools.filter((p) => selected.has(p.id));
  const matching = state.passes.flatMap((pass, i) => {
    const pen = byId.get(pass.penId);
    const n = pathCounts.get(pass.id) ?? 0;
    if (
      !pen ||
      (filter === 'used' && !n) ||
      (filter === 'enabled' && !pass.enabled) ||
      (filter === 'disabled' && pass.enabled)
    )
      return [];
    if (
      ![pass.name, pen.name, pen.color, pen.mediaType ?? 'pen', i + 1]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      return [];
    return [{ pass, pen, n }];
  });
  const pass = state.passes.find((p) => p.id === active) ?? state.passes[0];
  const pen = pass && byId.get(pass.penId);
  const matches = new Set(matching.map((m) => m.pen.id));
  const checked = chosen.filter((p) => matches.has(p.id)).length;
  const clear = () => {
    setSelected(new Set());
    setMode('edit');
    setMessage('');
  };
  const mark = (group: Set<string>, on: boolean) => {
    const next = new Set(selected);
    for (const id of group)
      if (on) next.add(id);
      else next.delete(id);
    setSelected(next);
    setMessage('');
    if (mode !== 'feed' || (chosen.length && !next.size)) setMode('edit');
  };
  const focusPass = (id: string) => {
    setActive(id);
    setMode('edit');
    setMessage('');
  };
  useEffect(() => {
    const dialog = modal.current!;
    if (!suspended) {
      dialog.showModal();
      dialog.querySelector<HTMLInputElement>('input[type=search]')?.focus();
    }
    return () => dialog.close();
  }, [suspended]);
  useEffect(() => {
    list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active, suspended]);
  const updatePen = (id: string, patch: Partial<PenProfile>) =>
    updateState((s) => ({ ...s, pens: s.pens.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const updatePass = (id: string, patch: Partial<PlotPass>) =>
    updateState((s) => ({ ...s, passes: s.passes.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const append = ({ pen, pass }: { pen: PenProfile; pass: PlotPass }) => {
    updateState((s) => ({ ...s, pens: [...s.pens, pen], passes: [...s.passes, pass] }));
    setQuery('');
    setFilter('all');
    clear();
    focusPass(pass.id);
  };
  const addPass = () => {
    const index = state.passes.length + 1;
    const penId = makeId('pen');
    const tool: PenProfile = cutting
      ? {
          id: penId,
          name: `Straight blade ${index}`,
          color: '#9b3125',
          widthMm: 1,
          zUp: 0,
          zDown: -1,
          xyFeed: 500,
          zUpFeed: 600,
          zDownFeed: 150,
          mediaType: 'blade',
          bladeAngleStep: 15,
        }
      : engraving
        ? {
            id: penId,
            name: `Rotary bit ${index}`,
            color: '#547d91',
            widthMm: 0.5,
            zUp: 3,
            zDown: -0.1,
            xyFeed: 300,
            zUpFeed: 600,
            zDownFeed: 100,
            mediaType: 'rotary',
            rotaryControl: 'manual',
            rotaryRpm: 12000,
            rotarySpinupSeconds: 2,
          }
        : {
            id: penId,
            name: `Pen ${index}`,
            color: '#d84a35',
            widthMm: 0.3,
            zUp: 0,
            zDown: -10,
            xyFeed: 2500,
            zUpFeed: 600,
            zDownFeed: 600,
            mediaType: 'pen',
          };

    append({
      pen: tool,
      pass: {
        id: makeId('pass'),
        name: (cutting ? 'Cut pass ' : engraving ? 'Engrave pass ' : 'Pass ') + index,
        penId,
        enabled: true,
      },
    });
  };
  if (!pass || !pen) return (
    <dialog ref={modal} className="pen-manager" aria-label={title} onCancel={onClose}>
      <header>
        <div><h2>{title}</h2><small>No tool assigned. Add a pass to start.</small></div>
        <button className="button primary" onClick={addPass}>Add pass</button>
        <button className="icon-button" onClick={onClose} aria-label="Close"><X /></button>
      </header>
    </dialog>
  );
  const members = state.passes.filter((p) => p.penId === pen.id);
  const linked = members.some((p) => p.separatePenId);
  const drawings = turtleDrawings(state.turtlePlacement, state.passes[1]?.id);
  const turtleBase =
    state.algorithmId === 'generative.turtle' && pass === state.passes[0] && Object.keys(drawings).length > 0;
  const removable =
    !(state.algorithmId === 'mcp' && state.geometry.paths.some(path => path.passId === pass.id)) &&
    !linked && !turtleBase && !protectedPass(pass.id) && state.passes.some((p) => p !== pass && !protectedPass(p.id));
  const remove = () => {
    const passes = state.passes.filter((p) => p.id !== pass.id);
    updateState(state.algorithmId === 'mcp' ? removeMcpPass(state, pass.id) : {
      passes,
      pens: members.length === 1 ? state.pens.filter((p) => p.id !== pen.id) : state.pens,
      ...(drawings[pass.id]
        ? {
            turtlePlacement: {
              ...state.turtlePlacement,
              secondPass: false,
              drawings: Object.fromEntries(Object.entries(drawings).filter(([id]) => id !== pass.id)),
            },
          }
        : {}),
      ...(state.algorithmId === GLYPHSCAPE.id
        ? {
            algorithmSettings: {
              ...state.algorithmSettings,
              colourCount: Math.min(Number(state.algorithmSettings.colourCount), passes.length),
            },
          }
        : {}),
    });
    clear();
    setActive(passes[0]?.id ?? '');
  };
  const retained = chosen.find((p) => p.id === keep) ?? chosen[0];
  const sameMedia = new Set(chosen.map((p) => p.mediaType ?? 'pen')).size === 1;
  const scope = chosen.length ? chosen : tools;

  return (
    <dialog
      ref={modal}
      className="pen-manager"
      aria-labelledby="pen-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <h2 id="pen-title">{title}</h2>
          <small>
            {count(tools.length)} · {count(state.passes.length, 'pass')} · {state.passes.filter((p) => p.enabled).length}{' '}
            enabled
          </small>
        </div>
        <button className="button quiet" onClick={addPass}>
          <Plus size={15} /> Add pass
        </button>
        <button
          className="button quiet"
          onClick={() => {
            setMode('feed');
            setMessage('');
          }}
        >
          <Gauge size={16} /> Feed speeds
        </button>
        <button className="icon-button" onClick={onClose} aria-label="Close">
          <X />
        </button>
      </header>
      <div className="pen-body">
        <section className="pen-browse">
          <div className="pen-search">
            <div>
              <Search size={15} />
              <input
                type="search"
                aria-label="Find pens or passes"
                placeholder="Find pen, pass or colour"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select aria-label="Filter passes" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All passes</option>
              <option value="used">With paths</option>
              <option value="enabled">Enabled</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
          <div className="pen-select">
            <label className="check-field">
              <input
                type="checkbox"
                disabled={!matches.size}
                ref={(el) => {
                  if (el) el.indeterminate = checked > 0 && checked < matches.size;
                }}
                checked={!!matches.size && checked === matches.size}
                onChange={(e) => mark(matches, e.target.checked)}
              />
              {chosen.length ? chosen.length + ' selected' : 'Select all (' + matches.size + ')'}
            </label>
            {chosen.length > 0 && (
              <button className="pen-clear" onClick={clear}>
                Clear
              </button>
            )}
            <button
              className="button quiet"
              disabled={chosen.length < 2}
              title="Select two or more pens to merge"
              onClick={() => {
                setKeep(selected.has(pen.id) ? pen.id : chosen[0]!.id);
                setMode('merge');
                setMessage('');
              }}
            >
              <Merge size={14} /> Merge pens
            </button>
          </div>
          <div className="pen-rows scroll-panel" ref={list}>
            {!matching.length && <p>No matching passes.</p>}
            {matching.map(({ pen: p, pass: item, n }) => (
              <div className="pen-row" key={item.id} aria-current={pass.id === item.id && mode === 'edit'}>
                <input
                  type="checkbox"
                  aria-label={'Select ' + p.name + ' for ' + item.name}
                  checked={selected.has(p.id)}
                  onChange={(e) => mark(new Set([p.id]), e.target.checked)}
                />
                <button className="pen-pick" onClick={() => focusPass(item.id)}>
                  <i style={{ background: p.color }} />
                  <span>
                    <strong>
                      {item.name}
                      {item.separatePenId && <Link2 size={13} />}
                    </strong>
                    <small>
                      {p.name} · {p.widthMm} mm
                    </small>
                  </span>
                  <small>{n.toLocaleString()} paths</small>
                </button>
                <button
                  className="icon-button small"
                  title={(item.enabled ? 'Disable ' : 'Enable ') + item.name}
                  aria-label={(item.enabled ? 'Disable ' : 'Enable ') + item.name}
                  onClick={() => updatePass(item.id, { enabled: !item.enabled })}
                >
                  {item.enabled ? <Eye /> : <EyeOff />}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="pen-detail scroll-panel" key={mode + pass.id}>
          {mode === 'feed' ? (
            <FeedEditor
              pens={scope}
              selected={!!chosen.length}
              cancel={() => setMode('edit')}
              apply={(rates) => {
                updateState((s) => ({ ...s, pens: applyFeeds(s.pens, new Set(scope.map((p) => p.id)), rates) }));
                setMode('edit');
                setMessage('Updated speeds for ' + count(scope.length) + '.');
              }}
            />
          ) : mode === 'merge' && retained ? (
            <div className="stack">
              <h3>Merge {count(chosen.length)}</h3>
              <p>
                Keep one pen’s colour, width, speeds and Z settings. Enabled passes will export together. You can still edit
                their placements and separate them later.
              </p>
              <label>
                Pen to keep
                <select value={retained.id} onChange={(e) => setKeep(e.target.value)}>
                  {chosen.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name} · {p.color} · {p.widthMm} mm
                    </option>
                  ))}
                </select>
              </label>
              <div className="pen-actions">
                <i style={{ background: retained.color }} /> {retained.name} · {retained.xyFeed} mm/min
              </div>
              {!sameMedia && <p role="alert">Choose pens of the same media type.</p>}
              <div className="pen-actions">
                <button
                  className="button primary"
                  disabled={!sameMedia || chosen.length < 2}
                  onClick={() => {
                    updateState((s) => ({ ...s, passes: mergePens(s, new Set(chosen.map((p) => p.id)), retained.id) }));
                    clear();
                    setQuery('');
                    setFilter('all');
                    setActive(state.passes.find((p) => p.penId === retained.id && !p.separatePenId)?.id ?? '');
                    setMessage('Merged ' + count(chosen.length) + '.');
                  }}
                >
                  Merge into one pen
                </button>
                <button className="button quiet" onClick={() => setMode('edit')}>
                  Cancel
                </button>
              </div>
            </div>
          ) : mode === 'remove' && removable ? (
            <div className="stack">
              <h3>Remove {pass.name}?</h3>
              <p>
                This removes the pass and its settings from the project.
                {drawings[pass.id] ? ' Its TurtleToy drawing will also be removed.' : ''}
              </p>
              <div className="pen-actions">
                <button className="button danger" onClick={remove}>
                  Remove pass
                </button>
                <button className="button quiet" onClick={() => setMode('edit')}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="pass-card stack">
              <div className="pen-actions">
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={pass.enabled}
                    onChange={(e) => updatePass(pass.id, { enabled: e.target.checked })}
                  />{' '}
                  Enable pass
                </label>
                <button
                  className="button quiet"
                  title="Copy these tool settings to a new pass"
                  onClick={() => append(cloneTool(pen, pass))}
                >
                  <Copy size={14} /> Clone pen
                </button>
                {removable && (
                  <button
                    className="icon-button small"
                    aria-label="Delete pass"
                    title="Delete pass"
                    onClick={() => setMode('remove')}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
              {linked && (
                <div className="pen-linked">
                  This pen is shared by {count(members.length, 'pass')}. Edits to the pen apply to all of them.
                  <button
                    className="pen-clear"
                    onClick={() => {
                      updateState((s) => ({
                        ...s,
                        passes: s.passes.map((p) =>
                          p.penId === pen.id && p.separatePenId && (!pass.separatePenId || p.id === pass.id)
                            ? separatePen(p)
                            : p
                        ),
                      }));
                      clear();
                    }}
                  >
                    {pass.separatePenId ? 'Restore original pen' : 'Separate all pens'}
                  </button>
                </div>
              )}
              {state.algorithmId === 'mcp' && state.passes.length > 1 && <label>Plot position
                <select value={state.passes.indexOf(pass)} onChange={event => {
                  const passes = state.passes.filter(item => item !== pass);
                  passes.splice(Number(event.target.value), 0, pass);
                  updateState({ passes });
                }}>
                  {state.passes.map((item, i) => <option key={item.id} value={i}>
                    {i + 1}{i === 0 ? ' (first)' : i === state.passes.length - 1 ? ' (last, on top)' : ''}
                  </option>)}
                </select>
              </label>}
              <PenSettings
                algorithmId={state.algorithmId}
                pen={pen}
                pass={pass}
                updatePass={updatePass}
                updatePen={updatePen}
                onCapturePaintWell={onCapturePaintWell}
              />
            </div>
          )}
        </section>
      </div>
      <footer>
        <span role="status">{message || 'Select pens to merge them or apply shared feed speeds.'}</span>
        <button className="button primary" onClick={onClose}>
          Done
        </button>
      </footer>
    </dialog>
  );
}
