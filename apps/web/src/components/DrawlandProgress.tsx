import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export function DrawlandProgress({ name, lines, stop }: { name: string; lines: string[]; stop: () => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => setSeconds((performance.now() - start) / 1000), 250);
    return () => clearInterval(timer);
  }, []);
  const importing = lines.at(-1) === 'Importing pen layers';
  return createPortal(<aside className="drawland-progress" aria-label="Drawing progress">
    <header><strong>Drawing · {name}</strong>
      <div>
        <button type="button" className="button" onClick={stop}>■ Stop</button>
        <button type="button" className="button" aria-expanded={!collapsed}
          aria-label={collapsed ? 'Show progress details' : 'Hide progress details'}
          onClick={() => setCollapsed(value => !value)}>{collapsed ? '+' : '−'}</button>
      </div>
    </header>
    <progress aria-label="Drawing map" />
    <div hidden={collapsed} role="log">{lines.filter(line => line !== 'Preparing map' && line !== 'Importing pen layers')
      .slice(-6).map((line, i) => <div key={i}>✓ {line}</div>)}</div>
    <footer><span role="status">{importing ? 'Importing pen layers' : lines.length < 2 ? 'Preparing map' :
      lines.some(line => line.startsWith('download')) ? 'Drawing map' : 'Fetching map data'}…</span>
      <span>{seconds.toFixed(1)} s</span></footer>
  </aside>, document.body);
}
