import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PenProfile, PlotPass } from '@plotter/core';

export function MosaicPassMenu({ tileId, x, y, passes, pens, selectedPassId, automaticPassId, automatic = false, onAssign, onClose }: {
  tileId: number; x: number; y: number; passes: PlotPass[]; pens: PenProfile[]; selectedPassId?: string;
  automaticPassId?: string; automatic?: boolean;
  onAssign: (passId?: string) => void; onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [position, setPosition] = useState({ x, y });
  useLayoutEffect(() => {
    const rect = menuRef.current?.getBoundingClientRect();
    setPosition({ x: Math.max(8, Math.min(x, window.innerWidth - (rect?.width ?? 240) - 8)), y: Math.max(8, Math.min(y, window.innerHeight - (rect?.height ?? 200) - 8)) });
    menuRef.current?.querySelector('button')?.focus();
  }, [x, y]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) closeRef.current(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    const close = () => closeRef.current();
    window.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('keydown', escape);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', close, true);
    return () => { window.removeEventListener('pointerdown', dismiss, true); window.removeEventListener('keydown', escape); window.removeEventListener('resize', close); window.removeEventListener('wheel', close, true); };
  }, []);
  const explicit = passes.some(pass => pass.id === selectedPassId) ? selectedPassId : undefined;
  const automaticName = passes.find(pass => pass.id === automaticPassId)?.name ?? passes[0]?.name ?? 'first pass';
  return createPortal(<div ref={menuRef} className="mosaic-pass-menu" role="menu" aria-label={`Pen pass for section ${tileId + 1}`} style={{ left: position.x, top: position.y }} onPointerDown={event => event.stopPropagation()} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}>
    <strong>Section {tileId + 1} · Pen pass</strong>
    <button role="menuitemradio" aria-checked={!explicit} onClick={() => onAssign()}><span>{!explicit ? '✓' : ''}</span>{automatic ? 'Use automatic' : 'Default'} — {automaticName}</button>
    {passes.map(pass => <button key={pass.id} role="menuitemradio" aria-checked={explicit === pass.id} onClick={() => onAssign(pass.id)}><span>{explicit === pass.id ? '✓' : ''}</span><i style={{ backgroundColor: pens.find(pen => pen.id === pass.penId)?.color ?? '#333' }} />{pass.name}{pass.enabled ? '' : ' (disabled)'}</button>)}
    {passes.length < 2 && <small>Add more pens under Pens &amp; passes.</small>}
    <button className="mosaic-menu-close" role="menuitem" onClick={onClose}>Close</button>
  </div>, document.body);
}
