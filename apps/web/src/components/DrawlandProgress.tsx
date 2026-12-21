import { RenderProgress } from './RenderProgress';

export function DrawlandProgress({ name, lines, stop }: { name: string; lines: string[]; stop: () => void }) {
  const stage = lines.at(-1) === 'Importing pen layers' ? 'Importing pen layers' : lines.length < 2 ? 'Preparing map' :
    lines.some(line => line.startsWith('download')) ? 'Drawing map' : 'Fetching map data';
  return <RenderProgress title={'Drawing · ' + name} stage={stage} stop={stop} immediate
    lines={lines.filter(line => line !== 'Preparing map' && line !== 'Importing pen layers')} />;
}
