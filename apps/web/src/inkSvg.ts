import type { CanvasSettings, PenProfile, PlotPath } from '@plotter/core';
import { greetingCardLayout } from '@plotter/geometry';

// Export the trace alone, in physical units. In pen mode every pen lift is
// an independent polyline. In artwork mode all rings share one even-odd
// fill so paper cuts, islands and counters survive in vector editors.
export function inkSvg(paths: PlotPath[], canvas: CanvasSettings, pen: PenProfile, filled: boolean): string {
  const card = greetingCardLayout(canvas);
  const { widthMm: w, heightMm: h } = card ?? canvas;
  const colour = /^#[0-9a-f]{6}$/i.test(pen.color) ? pen.color : '#000000';
  const lines = paths.map((path) => {
    const coords = path.points
      .map((point) => {
        const { x, y } = card ? card.place(point) : point;
        return Number(x.toFixed(3)) + ',' + Number(y.toFixed(3));
      })
      .join(' ');
    if (filled) {
      if (!path.closed) throw new Error('Fit the entire image inside the margins to export filled regions.');
      return 'M' + coords + 'Z';
    }
    return '<' + (path.closed ? 'polygon' : 'polyline') + ' points="' + coords + '"/>';
  });
  const body = filled
    ? '<path fill="' + colour + '" fill-rule="evenodd" d="' + lines.join(' ') + '"/>'
    : '<g id="Ink" stroke="' +
      colour +
      '" stroke-width="' +
      Number(pen.widthMm) +
      '" stroke-linecap="round" stroke-linejoin="round" fill="none">\n' +
      lines.join('\n') +
      '\n</g>';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" data-plotbox="ink-trace" width="' +
    w +
    'mm" height="' +
    h +
    'mm" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '">\n' +
    body +
    '\n</svg>'
  );
}
