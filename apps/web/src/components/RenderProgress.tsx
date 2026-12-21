import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

type Props = {
  title: string;
  stage: string;
  value?: number;
  lines?: string[];
  stop?: () => void;
  immediate?: boolean;
};

export function RenderProgress({ title, stage, value, lines, stop, immediate }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => setSeconds((performance.now() - start) / 1000), 250);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!lines) setHistory(previous => [...previous.slice(-6), stage]);
  }, [stage, lines]);

  // Skip the flash on quick previews while retaining their initial stages.
  if (!immediate && !seconds) return null;
  const fraction = value && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : undefined;
  const completed = lines ?? history.slice(0, -1);
  return createPortal(<aside className="render-progress" aria-label={title}>
    <header><strong>{title}</strong>
      <div>
        {stop && <button type="button" className="button" onClick={stop}>■ Stop</button>}
        <button type="button" className="button" aria-expanded={!collapsed}
          aria-label={collapsed ? 'Show progress details' : 'Hide progress details'}
          onClick={() => setCollapsed(value => !value)}>{collapsed ? '+' : '−'}</button>
      </div>
    </header>
    <progress aria-label={stage} max={1} value={fraction} />
    <div hidden={collapsed} role="log">{completed.slice(-6).map((line, i) => <div key={i}>✓ {line}</div>)}</div>
    <footer><span role="status">{stage}…</span>
      <span>{fraction !== undefined && Math.round(fraction * 100) + '% · '}{seconds.toFixed(1)} s</span></footer>
  </aside>, document.body);
}
