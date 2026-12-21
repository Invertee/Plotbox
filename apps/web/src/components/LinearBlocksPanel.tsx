import { RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { linearBlockSections, linearMosaicTileStyle, linearMosaicOverrides, linearMosaicAutomaticPassId, buildLinearMosaic, type LinearMosaicOverride } from '@plotter/algorithms';
import { calculateImagePlacement, drawableBounds } from '@plotter/geometry';
import type { CanvasSettings, RasterPlacementSettings, PlotPass } from '@plotter/core';

type Settings = Record<string, number | string | boolean>;
type ImageContext = { canvas: CanvasSettings; placement: RasterPlacementSettings; sourceImage?: string; passes: PlotPass[] };
export const LINEAR_LAYOUT_KEYS = new Set(['sectionCount', 'sectionAxis', 'angleMode', 'angle', 'angleVariation', 'seed', 'breakpoints', 'sectionAngles', 'mosaicCount', 'mosaicSeed', 'mosaicIrregularity', 'mosaicGap', 'mosaicAngleSpread', 'mosaicVariation', 'mosaicMixStyles', 'mosaicOverrides', 'mosaicPenMode', 'mosaicPenSeed', 'sectionShape', 'shapePacking', 'shapeSize', 'shapeGap']);

export function LinearBlocksPanel({ settings, onChange, ...imageContext }: { settings: Settings; onChange: (settings: Settings) => void } & ImageContext) {
  const { breaks, angles } = linearBlockSections(settings);
  const count = angles.length;
  const mode = String(settings.angleMode ?? 'alternating');
  const horizontal = settings.sectionAxis === 'horizontal';
  const change = (patch: Settings) => onChange({ ...settings, ...patch });
  const layout = <label>Section layout<select value={String(settings.sectionAxis ?? 'vertical')} onChange={event => change({ sectionAxis: event.target.value, ...(event.target.value === 'shapes' ? { style: 'waves', mosaicMixStyles: false } : {}) })}><option value="vertical">Columns — lines across image</option><option value="horizontal">Rows — lines down image</option><option value="mosaic">Mosaic — irregular tiles</option><option value="shapes">Shapes — circles, triangles, hexagons or squares</option></select></label>;
  if (settings.sectionAxis === 'mosaic' || settings.sectionAxis === 'shapes') return <div className="source-placement">{layout}<LinearMosaicPanel settings={settings} onChange={onChange} {...imageContext} /></div>;
  return <div className="source-placement">
    {layout}
    <p className="panel-copy">Lines fold at each breakpoint. Darker image tones widen the blocks or waves. Spacing is measured across the sheet; width is limited to keep the requested gap at every angle.</p>
    <label>Sections<input type="number" min={1} max={12} step={1} value={count} onChange={event => change({ sectionCount: Math.max(1, Math.min(12, Math.round(Number(event.target.value)) || 1)), breakpoints: '', sectionAngles: '' })} /></label>
    <label>Section angles<select value={mode} onChange={event => change({ angleMode: event.target.value, ...(event.target.value === 'custom' ? { sectionAngles: angles.join(',') } : {}) })}><option value="alternating">Alternating</option><option value="same">Same angle</option><option value="random">Randomised</option><option value="custom">Individual angles</option></select></label>
    {mode !== 'custom' && <label className="range-field"><span><span>Base angle</span><output>{Number(settings.angle ?? -18)}°</output></span><input type="range" min={-75} max={75} step={1} value={Number(settings.angle ?? -18)} onChange={event => change({ angle: Number(event.target.value) })} /></label>}
    {mode === 'random' && <>
      <label className="range-field"><span><span>Random angle variation</span><output>±{Number(settings.angleVariation ?? 25)}°</output></span><input type="range" min={0} max={75} step={1} value={Number(settings.angleVariation ?? 25)} onChange={event => change({ angleVariation: Number(event.target.value) })} /></label>
      <p className="panel-copy">Adds variation around alternating base angles. Zero keeps the regular folds; higher values make the image more dynamic. Angles stay within ±75°.</p>
      <div className="field-row compact"><label>Angle seed<input type="number" min={1} max={999999} step={1} value={Number(settings.seed ?? 482923)} onChange={event => change({ seed: Number(event.target.value) })} /></label><button className="button quiet" onClick={() => change({ seed: Math.floor(Math.random() * 999999) + 1 })}><RefreshCw size={15} /> New angles</button></div>
    </>}
    {count > 1 && <>
      <p className="panel-copy">Breakpoint positions are percentages of the visible image, measured from the {horizontal ? 'top' : 'left'}.</p>
      {breaks.slice(1, -1).map((position, index) => <label className="range-field" key={index}><span><span>Breakpoint {index + 1} (%)</span><output>{Number(position.toFixed(2))}%</output></span><input type="range" min={Number((breaks[index]! + 0.5).toFixed(2))} max={Number((breaks[index + 2]! - 0.5).toFixed(2))} step={0.1} value={position} onChange={event => {
        const next = breaks.slice(1, -1);
        next[index] = Number(event.target.value);
        change({ breakpoints: next.join(',') });
      }} /><input type="number" aria-label={`Breakpoint ${index + 1} position`} min={breaks[index]! + 0.5} max={breaks[index + 2]! - 0.5} step={0.1} value={Number(position.toFixed(2))} onChange={event => {
        const next = breaks.slice(1, -1);
        next[index] = Math.max(breaks[index]! + 0.5, Math.min(breaks[index + 2]! - 0.5, Number(event.target.value)));
        change({ breakpoints: next.join(',') });
      }} /></label>)}
      <button className="button quiet full" onClick={() => change({ breakpoints: '' })}>Space breakpoints evenly</button>
    </>}
    {mode === 'custom' ? angles.map((angle, index) => <label className="range-field" key={index}><span><span>Section {index + 1} angle</span><output>{angle}°</output></span><input type="range" min={-75} max={75} step={1} value={angle} onChange={event => {
      const next = [...angles];
      next[index] = Number(event.target.value);
      change({ sectionAngles: next.join(',') });
    }} /></label>) : <p className="panel-copy">Section angles: {angles.map(angle => `${Number(angle.toFixed(1))}°`).join(', ')}.</p>}
    <p className="panel-copy">{horizontal ? 'Angles are measured from vertical.' : 'Angles are measured from horizontal.'}</p>
  </div>;
}

function Slider({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  return <label className="range-field"><span><span>{label}</span><output>{Number(value.toFixed(2))}{unit}</output></span><input type="range" min={min} max={max} step={step} value={value} onChange={event => onChange(Number(event.target.value))} /></label>;
}

function LinearMosaicPanel({ settings, onChange, canvas, placement, sourceImage, passes }: { settings: Settings; onChange: (settings: Settings) => void } & ImageContext) {
  const [selection, setSelection] = useState(0);
  const [imageSize, setImageSize] = useState<{ source: string; width: number; height: number }>();
  useEffect(() => {
    if (!sourceImage) return;
    const image = new Image();
    image.onload = () => {
      // Match the raster worker's processing dimensions, including rounding.
      const scale = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight));
      setImageSize({ source: sourceImage, width: Math.max(1, Math.round(image.naturalWidth * scale)), height: Math.max(1, Math.round(image.naturalHeight * scale)) });
    };
    image.src = sourceImage;
    return () => { image.onload = null; };
  }, [sourceImage]);
  const map = useMemo(() => {
    if (!imageSize || imageSize.source !== sourceImage) return;
    const safe = drawableBounds(canvas.widthMm, canvas.heightMm, canvas.marginMm);
    const image = calculateImagePlacement(imageSize.width, imageSize.height, safe, placement);
    const bounds = { minX: Math.max(safe.minX, image.x), minY: Math.max(safe.minY, image.y), maxX: Math.min(safe.maxX, image.x + image.width), maxY: Math.min(safe.maxY, image.y + image.height) };
    try {
      const tiles = buildLinearMosaic(bounds, settings);
      return tiles.length ? { bounds, tiles } : undefined;
    } catch { return undefined; } // The render status shows shape-count errors.
  }, [imageSize, sourceImage, canvas, placement, settings]);
  const shapes = settings.sectionAxis === 'shapes';
  const count = shapes ? Math.max(1, map?.tiles.length ?? 1) : Math.max(2, Math.min(100, Math.round(Number(settings.mosaicCount ?? 24)) || 24));
  const selected = Math.min(selection, count - 1);
  const style = linearMosaicTileStyle(settings, selected);
  const overrides = linearMosaicOverrides(settings);
  const penMode = String(settings.mosaicPenMode ?? 'default');
  const automaticPass = linearMosaicAutomaticPassId(settings, selected, passes.map(pass => pass.id), passes.filter(pass => pass.enabled).map(pass => pass.id));
  const automaticLabel = `${penMode === 'default' ? 'Default' : 'Use automatic'} — ${passes.find(pass => pass.id === automaticPass)?.name ?? 'first pass'}`;
  const change = (patch: Settings) => onChange({ ...settings, ...patch });
  const editTile = (patch: LinearMosaicOverride) => {
    const next = { ...overrides[selected], ...patch };
    if (next.passId === '') delete next.passId;
    const updated = { ...overrides };
    if (Object.keys(next).length) updated[selected] = next; else delete updated[selected];
    change({ mosaicOverrides: JSON.stringify(updated) });
  };
  const newSeed = () => Math.floor(Math.random() * 999999) + 1;
  return <>
    <p className="panel-copy">{shapes ? 'Circles, triangles, hexagons or squares draw the image in repeated sections. Staggered rows use closer circles, interlocking triangles, honeycomb hexagons or brick-pattern squares. Shape size is the circle diameter, triangle or square side length, or hexagon width across flats.' : 'Irregular tiles each draw the same source image at their own angle. Tile layout and line variation have separate seeds.'} The shared tone controls below apply to every section; individual settings take priority. Right-click a section in the plot preview to assign its pen pass.</p>
    {shapes ? <>
      <label>Section shape<select value={String(settings.sectionShape ?? 'circle')} onChange={event => change({ sectionShape: event.target.value })}><option value="circle">Circles</option><option value="triangle">Triangles</option><option value="hexagon">Hexagons</option><option value="square">Squares</option></select></label>
      <label>Shape arrangement<select value={String(settings.shapePacking ?? 'staggered')} onChange={event => change({ shapePacking: event.target.value })}><option value="aligned">Aligned columns</option><option value="staggered">{settings.sectionShape === 'square' ? 'Staggered — brick pattern' : settings.sectionShape === 'hexagon' ? 'Staggered — honeycomb' : 'Staggered — close packed'}</option></select></label>
      <Slider label="Shape size" value={Number(settings.shapeSize ?? 30)} min={5} max={100} unit=" mm" onChange={value => change({ shapeSize: value })} />
      <Slider label="Gap between shapes" value={Number(settings.shapeGap ?? 0.6)} min={0} max={5} step={0.1} unit=" mm" onChange={value => change({ shapeGap: value })} />
      {map && <p className="panel-copy">{map.tiles.length} sections, including partial shapes at the image edges.</p>}
    </> : <>
    <label>Mosaic tiles<input type="number" min={2} max={100} step={1} value={count} onChange={event => change({ mosaicCount: Math.max(2, Math.min(100, Math.round(Number(event.target.value)) || 2)) })} /></label>
    <Slider label="Tile irregularity" value={Number(settings.mosaicIrregularity ?? 0.85) * 100} min={0} max={100} step={5} unit="%" onChange={value => change({ mosaicIrregularity: value / 100 })} />
    <Slider label="Gap between tiles" value={Number(settings.mosaicGap ?? 0.4)} min={0} max={5} step={0.1} unit=" mm" onChange={value => change({ mosaicGap: value })} />
    <div className="field-row compact"><label>Tile layout seed<input type="number" min={1} max={999999} step={1} value={Number(settings.mosaicSeed ?? 82311)} onChange={event => change({ mosaicSeed: Number(event.target.value) })} /></label><button className="button quiet" onClick={() => change({ mosaicSeed: newSeed() })}><RefreshCw size={15} /> New tiles</button></div>
    </>}
    <label>Section pen assignment<select value={penMode} onChange={event => change({ mosaicPenMode: event.target.value })}><option value="default">Default pass</option><option value="alternating">Alternating passes</option><option value="random">Randomised passes</option></select></label>
    <p className="panel-copy">Alternating cycles through enabled passes in their Pens &amp; passes order. Randomised chooses a pass for each section. Right-click overrides stay pinned; choose Use automatic to return a section to the pattern.</p>
    {penMode !== 'default' && passes.filter(pass => pass.enabled).length < 2 && <p className="panel-copy">Enable at least two pen passes to see different colours across sections.</p>}
    {penMode === 'random' && <div className="field-row compact"><label>Pen pattern seed<input type="number" min={1} max={999999} step={1} value={Number(settings.mosaicPenSeed ?? 579331)} onChange={event => change({ mosaicPenSeed: Number(event.target.value) })} /></label><button className="button quiet" onClick={() => change({ mosaicPenSeed: newSeed() })}><RefreshCw size={15} /> Shuffle pens</button></div>}
    <Slider label="Base angle" value={Number(settings.angle ?? -18)} min={-180} max={180} unit="°" onChange={value => change({ angle: value })} />
    <Slider label="Tile angle spread" value={Number(settings.mosaicAngleSpread ?? 180)} min={0} max={180} unit="°" onChange={value => change({ mosaicAngleSpread: value })} />
    <Slider label="Tile setting variation" value={Number(settings.mosaicVariation ?? 0.2) * 100} min={0} max={100} step={5} unit="%" onChange={value => change({ mosaicVariation: value / 100 })} />
    <p className="panel-copy">Zero variation uses shared spacing, frequency and width. Increase it for a patchwork of fine and bold marks. Angle spread controls direction separately; 180° uses the full range.</p>
    <label className="check-field"><input type="checkbox" checked={settings.mosaicMixStyles === true} onChange={event => change({ mosaicMixStyles: event.target.checked })} /> Mix blocks and waves across tiles</label>
    <div className="field-row compact"><label>Line variation seed<input type="number" min={1} max={999999} step={1} value={Number(settings.seed ?? 482923)} onChange={event => change({ seed: Number(event.target.value) })} /></label><button className="button quiet" onClick={() => change({ seed: newSeed() })}><RefreshCw size={15} /> New variations</button></div>
    <details><summary>Individual tile settings</summary>
      <p className="panel-copy">Tiles are numbered from left to right, row by row. Overrides stay with the tile number when you regenerate the layout.</p>
      {map && <svg aria-label="Select a mosaic tile" viewBox={`${map.bounds.minX} ${map.bounds.minY} ${map.bounds.maxX - map.bounds.minX} ${map.bounds.maxY - map.bounds.minY}`} style={{ width: '100%', height: 220, display: 'block', margin: '10px 0' }}>
        {map.tiles.filter(tile => tile.polygon.length > 2).map(tile => <g key={tile.id}>
          <polygon points={tile.polygon.map(point => `${point.x},${point.y}`).join(' ')} fill={tile.id === selected ? '#abc5a7' : '#eeeae0'} stroke="#60715c" strokeWidth={Math.min(map.bounds.maxX - map.bounds.minX, map.bounds.maxY - map.bounds.minY) / 350} role="button" tabIndex={0} aria-label={`Select tile ${tile.id + 1}`} aria-pressed={tile.id === selected} style={{ cursor: 'pointer' }} onClick={() => setSelection(tile.id)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelection(tile.id); } }} />
          <text x={tile.polygon.reduce((sum, point) => sum + point.x, 0) / tile.polygon.length} y={tile.polygon.reduce((sum, point) => sum + point.y, 0) / tile.polygon.length} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(map.bounds.maxX - map.bounds.minX, map.bounds.maxY - map.bounds.minY) / 28} fill="#263b25" pointerEvents="none">{tile.id + 1}</text>
        </g>)}
      </svg>}
      <label>Tile<select value={selected} onChange={event => setSelection(Number(event.target.value))}>{Array.from({ length: count }, (_, index) => <option key={index} value={index}>Tile {index + 1}{overrides[index] ? ' · customised' : ''}</option>)}</select></label>
      <label>Section pen pass<select value={passes.some(pass => pass.id === overrides[selected]?.passId) ? overrides[selected]!.passId : ''} onChange={event => editTile({ passId: event.target.value })}><option value="">{automaticLabel}</option>{passes.map(pass => <option key={pass.id} value={pass.id}>{pass.name}{pass.enabled ? '' : ' (disabled)'}</option>)}</select></label>
      <Slider label="Tile angle" value={style.angle} min={0} max={179} unit="°" onChange={angle => editTile({ angle })} />
      <label>Tile tone style<select value={style.style} onChange={event => editTile({ style: event.target.value as 'blocks' | 'waves' })}><option value="blocks">Blocks</option><option value="waves">Waves</option></select></label>
      <Slider label="Tile line spacing" value={style.lineSpacing} min={0.5} max={8} step={0.05} unit=" mm" onChange={lineSpacing => editTile({ lineSpacing })} />
      <Slider label="Tile frequency (cycles / 10 mm)" value={style.frequency} min={1} max={60} onChange={frequency => editTile({ frequency })} />
      <Slider label="Tile block width" value={style.blockWidth} min={0} max={7} step={0.05} unit=" mm" onChange={blockWidth => editTile({ blockWidth })} />
      <button className="button quiet full" disabled={!overrides[selected]} onClick={() => { const next = { ...overrides }; delete next[selected]; change({ mosaicOverrides: JSON.stringify(next) }); }}>Reset this tile to shared settings</button>
      <button className="button quiet full" disabled={!Object.keys(overrides).length} onClick={() => change({ mosaicOverrides: '{}' })}>Reset all tile overrides</button>
    </details>
  </>;
}
