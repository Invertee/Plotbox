import { NumberInput } from './NumberInput';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Cable, ChevronDown, ChevronUp, Download, FileImage, ImageDown, LocateFixed, Maximize2, Play, Plus, RefreshCw, Save, Terminal, Trash2, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import { BLADE_ANGLE_STEPS, isometricLayers, DEFAULT_BORDER, DEFAULT_HAND_DRAWN, DEFAULT_PREPROCESS, DEFAULT_RASTER_PLACEMENT, DEFAULT_TURTLE_PLACEMENT, PAPER_COLOURS, type BorderPattern, type PaperColour, type PenProfile, type PlotGeometry, type PlotPass, type PlotPath, type ProjectState } from '@plotter/core';
import { ALGORITHMS, GLYPHSCAPE, FACE_GENERATOR, faceTiles, type FaceTile, algorithmDefaults, generateMapAnnotations, generateVectorLayers, maskPathsBehindMapAnnotations, maskPathsBehindMapTitle, ensureColourPasses, ensureScribbleColourPasses } from '@plotter/algorithms';
import type { GCodeDocument } from '@plotter/gcode';
import { greetingCardLayout, handDrawnGeometry, applyPlotBorder, BORDER_LAYER_ID, pathLength } from '@plotter/geometry';
import { RenderProgress } from './RenderProgress';
import { api } from '../api';
import { glyphSvgToPaths } from '../vectorSources';
import { useEditorStore } from '../store';
import { geometryPenKey, previewStyleKey, mosaicGeometryKey, reassignMosaicPasses } from '../renderKeys';
import { groupPreviewPaths, PreviewStrokeCache } from '../previewRenderer';
import { previewDetailZoom, ViewportNavigation } from '../viewportNavigation';
import { MapAnnotationPanel, MapSourcePanel, MapTitlePanel, SvgSourcePanel, VectorLayerEditor } from './VectorModePanels';
import { loadGlyphLibrary } from './Glyphbox';
import { FluidNCControlDialog } from './FluidNC';
import { ReliefPanel } from './ReliefPanel';
import { IsometricPanel } from './IsometricPanel';
import { IsometricCanvasEditor } from './IsometricCanvasEditor';
import { InsectPanel } from './InsectPanel';
import { ensureGlyphscapePens, GlyphscapePanel, stampGlyph, type Stamp } from './GlyphscapePanel';
import { FacePanel } from './FacePanel';
import { facePens, isFacePass } from './facePens';
import { isColourVariant } from '@plotter/algorithms';
import { turtleDrawings, type TurtlePassDrawing, type PassTransform } from '@plotter/core';
import { ColourSeparationPanel } from './ColourSeparationPanel';
import { LinearBlocksPanel, LINEAR_LAYOUT_KEYS } from './LinearBlocksPanel';
import { MosaicPassMenu } from './MosaicPassMenu';
import { hitLinearMosaicTile, linearMosaicOverrides, linearMosaicAutomaticPassId } from '@plotter/algorithms';
import { loadFluidNCSettings, type FluidNCPosition } from '../fluidnc';

type RenderStatus = { active: boolean; value: number; message: string; stopped?: boolean; error?: string };
type PreviewQuality = 'standard' | 'high' | 'ultra';

const PREVIEW_QUALITY: Record<PreviewQuality, { label: string; scale: number; maxPixels: number; maxDimension: number }> = {
  standard: { label: 'Standard', scale: 1, maxPixels: 12_000_000, maxDimension: 4_096 },
  high: { label: 'High', scale: 2, maxPixels: 24_000_000, maxDimension: 8_192 },
  ultra: { label: 'Ultra', scale: 4, maxPixels: 40_000_000, maxDimension: 12_000 },
};

const PNG_EXPORT_DPI = 300;
const PNG_EXPORT_MAX_PIXELS = 64_000_000;
const PNG_EXPORT_MAX_DIMENSION = 16_384;

function pngDimensions(widthMm: number, heightMm: number) {
  return {
    width: Math.max(1, Math.round(widthMm / 25.4 * PNG_EXPORT_DPI)),
    height: Math.max(1, Math.round(heightMm / 25.4 * PNG_EXPORT_DPI)),
  };
}

function isPlotPathVisible(plotPath: PlotPath, state: ProjectState) {
  if (plotPath.layerId === BORDER_LAYER_ID) return true;
  if (plotPath.layerId.startsWith('annotation:')) {
    const annotationId = plotPath.layerId.slice('annotation:'.length);
    return Boolean(state.mapAnnotations?.find((annotation) => annotation.id === annotationId)?.visible);
  }
  return plotPath.layerId === 'map-title' || Boolean(state.layers.find((layer) => layer.id === plotPath.layerId)?.visible);
}

function drawPlotPath(context: CanvasRenderingContext2D, plotPath: PlotPath, paperColour: PaperColour) {
  if (plotPath.channel === 'annotation-background') {
    const fillPath = new Path2D();
    const first = plotPath.points[0]!;
    fillPath.moveTo(first.x, first.y);
    for (let index = 1; index < plotPath.points.length; index++) {
      const point = plotPath.points[index]!;
      fillPath.lineTo(point.x, point.y);
    }
    fillPath.closePath();
    context.save();
    context.globalAlpha = 1;
    context.fillStyle = PAPER_COLOURS[paperColour];
    context.fill(fillPath);
    context.restore();
  }

  // Bounded chunks keep very dense raster-derived paths from creating one
  // enormous browser path while retaining continuous, round-ended strokes.
  for (let start = 0; start < plotPath.points.length - 1; start += 4096) {
    context.beginPath();
    const first = plotPath.points[start]!;
    context.moveTo(first.x, first.y);
    const last = Math.min(plotPath.points.length - 1, start + 4096);
    for (let index = start + 1; index <= last; index++) {
      const point = plotPath.points[index]!;
      context.lineTo(point.x, point.y);
    }
    if (plotPath.closed && last === plotPath.points.length - 1) context.lineTo(plotPath.points[0]!.x, plotPath.points[0]!.y);
    context.stroke();
  }
}

function renderPngCanvas(state: ProjectState, outputGeometry: PlotGeometry) {
  const card = greetingCardLayout(state.canvas);
  const { widthMm, heightMm } = card ?? state.canvas;
  const dimensions = pngDimensions(widthMm, heightMm);
  if (dimensions.width > PNG_EXPORT_MAX_DIMENSION || dimensions.height > PNG_EXPORT_MAX_DIMENSION || dimensions.width * dimensions.height > PNG_EXPORT_MAX_PIXELS) {
    throw new Error(`This paper would create a ${dimensions.width.toLocaleString()} × ${dimensions.height.toLocaleString()} PNG. Reduce the paper size before exporting at ${PNG_EXPORT_DPI} DPI.`);
  }

  const output = document.createElement('canvas');
  output.width = dimensions.width;
  output.height = dimensions.height;
  const context = output.getContext('2d');
  if (!context) throw new Error('PNG rendering is unavailable in this browser.');

  const paperColour = state.canvas.paperColour ?? 'white';
  context.fillStyle = PAPER_COLOURS[paperColour];
  context.fillRect(0, 0, output.width, output.height);
  context.setTransform(output.width / widthMm, 0, 0, output.height / heightMm, 0, 0);
  context.beginPath();
  context.rect(0, 0, widthMm, heightMm);
  context.clip();
  context.lineCap = 'round';
  context.lineJoin = 'round';

  for (const plotPath of outputGeometry.paths) {
    if (!isPlotPathVisible(plotPath, state) || plotPath.points.length < 2) continue;
    const plotPass = state.passes.find((pass) => pass.id === plotPath.passId);
    if (!plotPass?.enabled) continue;
    const pen = state.pens.find((item) => item.id === plotPass.penId);
    if (!pen) continue;
    context.globalAlpha = 1;
    context.strokeStyle = pen.color;
    context.lineWidth = Math.max(0.01, pen.widthMm);
    const placed = card ? { ...plotPath, points: plotPath.points.map(card.place) } : plotPath;
    drawPlotPath(context, placed, paperColour);
  }
  return output;
}

function safePngName(projectName: string) {
  const stem = projectName.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
  return `${stem || 'plot'}-${PNG_EXPORT_DPI}dpi.png`;
}

function exportPng(projectName: string, state: ProjectState, geometry: PlotGeometry) {
  const output = renderPngCanvas(state, geometry);
  return new Promise<void>((resolve, reject) => output.toBlob((blob) => {
    if (!blob) { reject(new Error('The browser could not encode the PNG.')); return; }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safePngName(projectName);
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    resolve();
  }, 'image/png'));
}

async function imageDataFromUrl(url: string, maximum = 1000): Promise<ImageData> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const scale = Math.min(1, maximum / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas image processing is unavailable.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export function Editor({ projectId, onBack }: { projectId: string; onBack: () => void }) {
  const { project, dirty, setProject, updateState, updateName, setGeometry, markSaved } = useEditorStore();
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [render, setRender] = useState<RenderStatus>({ active: false, value: 0, message: '' });
  const [gcodeOpen, setGcodeOpen] = useState(false);
  const [pngExporting, setPngExporting] = useState(false);
  const [controlOpen, setControlOpen] = useState(false);
  const [paintCapture, setPaintCapture] = useState<{ penId: string; passName: string }>();
  const [selectedRegion, setSelectedRegion] = useState('');
  const [stamp, setStamp] = useState<Stamp>();
  const [faceId, setFaceId] = useState<string>();
  const [redrawNonce, setRedrawNonce] = useState(0);
  const renderJob = useRef(0);
  const workerRef = useRef<Worker | null>(null);
  const saveRevision = useRef(0);
  const renderedMosaic = useRef<{ projectId: string; key: string; geometry: PlotGeometry } | undefined>(undefined);

  useEffect(() => {
    const { body, documentElement } = document;
    body.classList.add('editor-active');
    documentElement.classList.add('editor-active');
    return () => {
      body.classList.remove('editor-active');
      documentElement.classList.remove('editor-active');
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    api.getProject(projectId).then((loaded) => {
      if (!Object.keys(loaded.state.algorithmSettings).length) loaded.state.algorithmSettings = algorithmDefaults(loaded.state.algorithmId);
      loaded.state.rasterPlacement = { ...DEFAULT_RASTER_PLACEMENT, ...loaded.state.rasterPlacement };
      loaded.state.turtlePlacement = { ...DEFAULT_TURTLE_PLACEMENT, ...loaded.state.turtlePlacement };
      loaded.state.canvas.paperColour = loaded.state.canvas.paperColour ?? 'white';
      loaded.state.border = { ...DEFAULT_BORDER, passId: loaded.state.passes[0]?.id ?? DEFAULT_BORDER.passId, ...loaded.state.border };
      loaded.state.pens = loaded.state.pens.map((pen) => ({ ...pen, mediaType: pen.mediaType ?? 'pen', zUpFeed: pen.zUpFeed ?? pen.zFeed ?? 600, zDownFeed: pen.zDownFeed ?? pen.zFeed ?? 600 }));
      const savedMapSettings = loaded.state.mapSettings as Partial<ProjectState['mapSettings']> | undefined;
      const dataSource = savedMapSettings?.dataSource ?? (savedMapSettings?.includeTopography ? 'both' : 'openstreetmap');
      const legacyMapCentre = loaded.state.sourceName && savedMapSettings?.latitude !== undefined && savedMapSettings.longitude !== undefined
        ? { north: savedMapSettings.latitude, south: savedMapSettings.latitude, east: savedMapSettings.longitude, west: savedMapSettings.longitude }
        : undefined;
      loaded.state.mapSettings = { drawlandCustom: savedMapSettings?.drawlandCustom, drawlandOriginal: savedMapSettings?.drawlandOriginal, drawlandScript: savedMapSettings?.drawlandScript, drawlandSettings: savedMapSettings?.drawlandSettings, drawlandStyle: savedMapSettings?.drawlandStyle, drawlandSpacingMm: savedMapSettings?.drawlandSpacingMm, bearing: savedMapSettings?.bearing, shape: savedMapSettings?.shape, importedShape: savedMapSettings?.importedShape, relief: savedMapSettings?.relief, terrain: savedMapSettings?.terrain, query: savedMapSettings?.query ?? '', radiusKm: savedMapSettings?.radiusKm ?? 1, dataSource, includeTopography: dataSource !== 'openstreetmap', contourInterval: savedMapSettings?.contourInterval ?? 10, latitude: savedMapSettings?.latitude, longitude: savedMapSettings?.longitude, zoom: savedMapSettings?.zoom ?? 14, bounds: savedMapSettings?.bounds ?? legacyMapCentre };
      loaded.state.mapTitle = { enabled: false, text: '', position: 'top', font: 'single-line', titleSizeMm: 8, showCoordinates: false, subtitleSizeMm: 3, passId: loaded.state.passes[0]?.id ?? '', ...loaded.state.mapTitle };
      const mapGlyphs = loadGlyphLibrary().assets.filter((asset) => asset.kind === 'map');
      const defaultGlyph = mapGlyphs.find((asset) => asset.id === 'starter-map-pin') ?? mapGlyphs[0];
      loaded.state.mapAnnotations = (loaded.state.mapAnnotations ?? []).map((annotation) => {
        if (annotation.glyphPaths?.length || !defaultGlyph) return annotation;
        const glyph = mapGlyphs.find((asset) => asset.id === annotation.glyphId) ?? defaultGlyph;
        try { return { ...annotation, markerType: 'glyphbox', glyphId: glyph.id, glyphName: glyph.name, glyphPaths: glyphSvgToPaths(glyph.svg) }; }
        catch { return annotation; }
      });
      if (loaded.mode === 'isometric') loaded.state.layers = [...loaded.state.layers, ...isometricLayers().filter(layer => !loaded.state.layers.some(existing => existing.id === layer.id))];
      setProject(loaded);
    }).catch((error: Error) => setRender({ active: false, value: 0, message: '', error: error.message })).finally(() => setLoading(false));
    return () => setProject(undefined);
  }, [projectId, setProject]);

  useEffect(() => {
    const revision = ++saveRevision.current;
    if (!project || !dirty) return;
    setSaveState('saving');
    const timeout = window.setTimeout(() => {
      api.saveProject(project.id, project.name, project.state).then((saved) => {
        // A delayed response must not restore an earlier algorithm/settings snapshot.
        if (revision !== saveRevision.current) return;
        markSaved(saved, project);
        setSaveState('saved');
      }).catch(() => {
        if (revision === saveRevision.current) setSaveState('error');
      });
    }, 750);
    return () => window.clearTimeout(timeout);
  }, [project, dirty, markSaved]);

  const algorithmId = project?.state.algorithmId;
  const tiles = useMemo(() => algorithmId === FACE_GENERATOR.id && project
    ? faceTiles(project.state.canvas, project.state.algorithmSettings) : undefined,
    [algorithmId, project?.state.canvas, project?.state.algorithmSettings]);
  const selectedFace = tiles?.find(tile => tile.id === faceId);
  useEffect(() => { setStamp(undefined); setFaceId(undefined); }, [projectId, algorithmId]);
  const settingsKey = JSON.stringify(project?.state.algorithmSettings ?? {});
  const preprocessKey = JSON.stringify(project?.state.preprocess ?? {});
  const placementKey = JSON.stringify(project?.state.rasterPlacement ?? DEFAULT_RASTER_PLACEMENT);
  const turtlePlacementKey = JSON.stringify(project?.state.turtlePlacement ?? DEFAULT_TURTLE_PLACEMENT);
  const sourceImage = project?.state.sourceImage;
  const canvasKey = JSON.stringify(project ? [project.state.canvas.widthMm, project.state.canvas.heightMm, project.state.canvas.marginMm] : []);
  // The v2 sampler creates its own colour IDs. Adding the resulting pens to
  // the project should not trigger a second render of the same image.
  const passIds = algorithmId && isColourVariant(algorithmId) ? '' : project?.state.passes.map((pass) => pass.id).join(',') ?? '';
  const mosaicPenPassesKey = algorithmId === 'raster.linear-blocks' && ['mosaic', 'shapes'].includes(String(project?.state.algorithmSettings.sectionAxis)) && ['alternating', 'random'].includes(String(project?.state.algorithmSettings.mosaicPenMode))
    ? project?.state.passes.filter(pass => pass.enabled && !pass.id.startsWith('scribble-colour-pass-')).map(pass => pass.id).join(',') ?? '' : '';
  const layersKey = JSON.stringify(project?.state.layers ?? []);
  const isometricKey = JSON.stringify({ settings: project?.state.isometric, glyphs: project?.state.isometricGlyphs });
  const annotationsKey = JSON.stringify(project?.state.mapAnnotations ?? []);
  const mapTitleKey = JSON.stringify({ title: project?.state.mapTitle, bounds: project?.state.mapSettings.bounds, shape: project?.state.mapSettings.importedShape, relief: project?.state.mapSettings.relief, terrain: project?.state.mapSettings.terrain });
  const colourKey = JSON.stringify(project?.state.colourSeparation ?? {});
  const colourPensKey = project ? geometryPenKey(project.state) : '';
  const projectMode = project?.mode;
  const isMap = projectMode === 'map' || projectMode === 'drawland';
  const renderSignature = useMemo(() => JSON.stringify({ projectId, algorithmId, settingsKey, preprocessKey, placementKey, turtlePlacementKey, sourceImage, canvasKey, passIds, mosaicPenPassesKey, layersKey, annotationsKey, mapTitleKey, isometricKey, projectMode, redrawNonce, colourKey, colourPensKey }), [projectId, algorithmId, settingsKey, preprocessKey, placementKey, turtlePlacementKey, sourceImage, canvasKey, passIds, mosaicPenPassesKey, layersKey, annotationsKey, mapTitleKey, isometricKey, projectMode, redrawNonce, colourKey, colourPensKey]);
  const outputGeometry = useMemo(() => {
    if (!project) return undefined;
    const { geometry, canvas, border, passes, pens, gcode } = project.state;
    const penPasses = new Set(passes.filter(pass => (pens.find(pen => pen.id === pass.penId)?.mediaType ?? 'pen') === 'pen').map(pass => pass.id));
    const artwork = project.mode === 'linocut' || project.mode === 'engraving' ? geometry
      : handDrawnGeometry(geometry, canvas, gcode.handDrawn, penPasses);
    return applyPlotBorder(artwork, canvas, border);
  }, [projectMode, project?.state.geometry, canvasKey, project?.state.border, project?.state.gcode.handDrawn, project?.state.passes, project?.state.pens]);
  const drawingLength = useMemo(() => outputGeometry?.paths.reduce((total, item) => total + pathLength(item), 0) ?? 0, [outputGeometry]);
  const latestRenderSignature = useRef(renderSignature);

  // Update before paint so a worker that finishes between a state commit and effect
  // cleanup cannot replace the new preview with an older algorithm's geometry.
  useLayoutEffect(() => {
    latestRenderSignature.current = renderSignature;
  }, [renderSignature]);

  useEffect(() => {
    if (!project || !algorithmId) return;
    workerRef.current?.terminate();
    workerRef.current = null;
    setRender(previous => previous.active ? { active: false, value: 0, message: '' } : previous);
    const jobId = ++renderJob.current;
    const isCurrentRender = () => jobId === renderJob.current && latestRenderSignature.current === renderSignature;
    const timer = window.setTimeout(async () => {
      const state = project.state;
      const mosaicKey = mosaicGeometryKey(state);
      const cached = renderedMosaic.current;
      if (mosaicKey && cached?.projectId === projectId && cached.key === mosaicKey && cached.geometry === state.geometry && state.geometry.linearMosaic) {
        const result = reassignMosaicPasses(state);
        if (isCurrentRender()) {
          renderedMosaic.current = { projectId, key: mosaicKey, geometry: result };
          setGeometry(result);
          setRender({ active: false, value: 1, message: `${result.paths.length.toLocaleString()} paths` });
        }
        return;
      }
      if (project.mode === 'svg' || isMap || project.mode === 'linocut') {
        if (!state.layers.some((layer) => layer.sourcePaths?.length)) { setRender({ active: false, value: 0, message: isMap ? 'Search for a place and import map data.' : 'Import an SVG to create layers.' }); return; }
      }
      if (algorithmId.startsWith('raster.') && !state.sourceImage) { setRender({ active: false, value: 0, message: 'Import an image to render.' }); return; }
      if (project.mode === 'topography' && !state.mapSettings.terrain) { setRender({ active: false, value: 0, message: 'Select a region to download terrain.' }); return; }
      try {
        const worker = new Worker(new URL('../workers/render.worker.ts', import.meta.url), { type: 'module' });
        workerRef.current = worker;
        setRender({ active: true, value: 0, message: state.sourceImage && algorithmId.startsWith('raster.') ? 'Loading source image' : 'Starting render worker' });
        worker.onerror = event => { if (isCurrentRender()) setRender({ active: false, value: 0, message: '', error: event.message || 'The render worker could not start. Try redrawing.' }); worker.terminate(); if (workerRef.current === worker) workerRef.current = null; };
        worker.onmessage = (event: MessageEvent<{ type: string; jobId: number; value?: number; message?: string; result?: PlotGeometry }>) => {
          if (event.data.jobId !== renderJob.current || !isCurrentRender()) return;
          if (event.data.type === 'progress') setRender({ active: true, value: event.data.value ?? 0, message: event.data.message ?? 'Rendering' });
          if (event.data.type === 'complete' && event.data.result?.linearMosaic && mosaicKey) renderedMosaic.current = { projectId, key: mosaicKey, geometry: event.data.result };
          if (event.data.type === 'complete' && event.data.result) { const result = event.data.result; if (algorithmId === 'raster.continuous-scribble') { updateState(current => ({ ...current, geometry: result, ...ensureScribbleColourPasses(result.colourSeparation?.palette ?? [], current.passes, current.pens) })); } else if (result.colourSeparation) { updateState(current => ({ ...current, geometry: result, ...ensureColourPasses(result.colourSeparation!.palette, current.passes, current.pens) })); } else setGeometry(result); setRender({ active: false, value: 1, message: `${result.paths.length.toLocaleString()} paths` }); worker.terminate(); if (workerRef.current === worker) workerRef.current = null; }
          if (event.data.type === 'error') { setRender({ active: false, value: 0, message: '', error: event.data.message }); worker.terminate(); if (workerRef.current === worker) workerRef.current = null; }
        };
        const imageData = state.sourceImage && algorithmId.startsWith('raster.') ? await imageDataFromUrl(state.sourceImage, algorithmId === 'raster.continuous-scribble' || algorithmId === 'raster.paint-scribble' ? 2400 : 1000) : undefined;
        if (!isCurrentRender() || workerRef.current !== worker) { worker.terminate(); return; }
        if (imageData) setRender({ active: true, value: 0, message: 'Preparing image pixels' });
        worker.postMessage({ mapTitle: state.mapTitle, annotations: state.mapAnnotations, bounds: state.mapSettings.bounds, terrain: state.mapSettings.terrain, relief: { ...state.mapSettings.relief, shape: state.mapSettings.importedShape }, layers: state.layers, jobId, algorithmId, mode: project.mode, isometric: state.isometric, isometricGlyphs: state.isometricGlyphs, canvas: state.canvas, settings: state.algorithmSettings, preprocess: state.preprocess, rasterPlacement: state.rasterPlacement, turtlePlacement: state.turtlePlacement, passIds: state.passes.map((pass) => pass.id), colourSeparation: state.colourSeparation, passes: state.passes, pens: state.pens, imageData });
      } catch (error) {
        if (!isCurrentRender()) return;
        workerRef.current?.terminate();
        workerRef.current = null;
        setRender({ active: false, value: 0, message: '', error: error instanceof Error ? error.message : String(error) });
      }
    }, 180);
    return () => { window.clearTimeout(timer); renderJob.current += 1; workerRef.current?.terminate(); workerRef.current = null; };
  // Serialized settings are intentional: state objects are immutable and regenerate only for render-affecting changes.
  }, [algorithmId, settingsKey, preprocessKey, placementKey, turtlePlacementKey, sourceImage, canvasKey, passIds, mosaicPenPassesKey, layersKey, annotationsKey, mapTitleKey, isometricKey, projectMode, redrawNonce, renderSignature, colourKey, colourPensKey]);

  if (loading) return <div className="loading-screen"><RefreshCw className="spin" /> Loading plot…</div>;
  if (!project) return <div className="loading-screen"><p>{render.error ?? 'Project not found.'}</p><button className="button" onClick={onBack}>Back to projects</button></div>;
  const state = project.state;
  const definitionPasses = state.passes.filter(pass => pass.id !== state.passes[0]?.id && !pass.id.startsWith('scribble-colour-pass-'));
  const definitionPassId = definitionPasses.find(pass => pass.id === state.algorithmSettings.definitionPassId)?.id ?? definitionPasses[0]?.id ?? '';
  const algorithms = ALGORITHMS.filter((algorithm) => project.mode === 'engraving'
    ? ['raster.tonal-area-fill', 'raster.colour-tonal-area-fill', 'raster.colour-separation'].includes(algorithm.id)
    : project.mode === 'raster' ? algorithm.group === 'raster' : algorithm.group !== 'raster');
  const definition = ALGORITHMS.find((item) => item.id === state.algorithmId);
  const colourVariant = isColourVariant(state.algorithmId);
  const automaticColours = colourVariant || state.algorithmId === 'raster.colour-separation' || state.algorithmId === 'raster.colour-tonal-area-fill';
  const paletteKeys = ['colourCount', 'minRegionPixels', 'skipPaper', 'paperCutoff', 'cleanEdges'];
  const updateAlgorithm = (nextId: string) => {
    const algorithmSettings = algorithmDefaults(nextId);
    const nextVariant = isColourVariant(nextId);
    if (nextVariant && colourVariant) {
      for (const key of paletteKeys) algorithmSettings[key] = state.algorithmSettings[key] ?? algorithmSettings[key]!;
    }
    const base = state.algorithmId === FACE_GENERATOR.id ? facePens(state, {})
      : colourVariant !== nextVariant ? resetColours() : state;
    const tools = nextId === 'raster.continuous-scribble' ? { passes: base.passes, pens: base.pens } : ensureScribbleColourPasses([], base.passes, base.pens);
    updateState({
      algorithmId: nextId, algorithmSettings,
      layers: state.layers.map(layer => ({ ...layer, algorithmId: nextId })),
      ...(nextId === GLYPHSCAPE.id ? ensureGlyphscapePens(base, Number(algorithmSettings.colourCount)) : tools),
    });
  };
  const resetColours = () => ({ colourSeparation: { colours: {}, regions: {} }, passes: state.passes.filter(p => !p.id.startsWith('colour-pass-')), pens: state.pens.filter(p => !p.id.startsWith('colour-pen-')) });
  const changeAlgorithmSettings = (algorithmSettings: ProjectState['algorithmSettings']) => {
    if (state.algorithmId === FACE_GENERATOR.id) {
      updateState({ algorithmSettings, ...facePens(state, algorithmSettings) });
      return;
    }
    if (state.algorithmId === GLYPHSCAPE.id) {
      const count = Number(algorithmSettings.colourCount);
      updateState({ algorithmSettings, ...(count > state.passes.length ? ensureGlyphscapePens(state, count) : {}) });
      return;
    }
    const changesPalette = paletteKeys.some(key => state.algorithmSettings[key] !== algorithmSettings[key]);
    updateState({ algorithmSettings, ...(automaticColours && changesPalette ? resetColours() : {}) });
  };
  const importImage = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => updateState({ sourceImage: String(reader.result), ...resetColours() });
    reader.readAsDataURL(file);
  };
  const downloadPng = async () => {
    setPngExporting(true);
    try {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await exportPng(project.name, state, outputGeometry!);
    } catch (error) {
      setRender({ active: false, value: 0, message: '', error: error instanceof Error ? error.message : 'PNG export failed.' });
    } finally {
      setPngExporting(false);
    }
  };
  const stopRender = () => {
    renderJob.current += 1;
    workerRef.current?.terminate();
    workerRef.current = null;
    setRender({ active: false, value: 0, message: 'Render stopped', stopped: true });
  };
  const pngSize = pngDimensions(state.canvas.widthMm, state.canvas.heightMm);
  return <div className="editor-shell">
    {render.active && !pngExporting && !gcodeOpen && <RenderProgress title={'Drawing · ' + (definition?.name ?? project.mode)}
      stage={render.message} value={render.value} stop={stopRender} />}
    {pngExporting && <RenderProgress immediate title="Export PNG" stage="Creating high-resolution image" />}
    <header className="editor-header">
      <button className="icon-button" onClick={onBack} title="Back to projects"><ArrowLeft /></button>
      <div className="editor-title"><input value={project.name} onChange={(event) => updateName(event.target.value)} /><span>{project.mode} · {state.canvas.widthMm} × {state.canvas.heightMm} mm</span></div>
      <div className={`save-state ${saveState}`}><Save size={14} /> {saveState === 'saved' ? 'Saved locally' : saveState === 'saving' ? 'Saving…' : 'Save failed'}</div>
      <button className="button quiet" onClick={() => { setPaintCapture(undefined); setControlOpen(true); }}><Cable size={16} /> Control</button>
      <button className="button quiet" disabled={pngExporting || render.active || render.stopped} title={`Export ${pngSize.width.toLocaleString()} × ${pngSize.height.toLocaleString()} pixels at ${PNG_EXPORT_DPI} DPI`} onClick={() => void downloadPng()}><ImageDown size={16} /> {pngExporting ? 'Exporting…' : 'Export PNG'}</button>
      <button className="button secondary" disabled={pngExporting || render.active || render.stopped} onClick={() => setGcodeOpen(true)}><Download size={16} /> Export G-code</button>
    </header>
    <aside className="left-panel scroll-panel">
      <Panel title="Source" open>
        {(project.mode === 'raster' || project.mode === 'engraving') && <div className="stack">
          <label className="file-drop"><FileImage /><span><strong>{state.sourceImage ? 'Replace image' : 'Import raster image'}</strong><small>PNG, JPEG or WebP</small></span><input type="file" accept="image/*" onChange={(event) => importImage(event.target.files?.[0])} /></label>
          {state.sourceImage && <><img className="source-thumb" style={automaticColours ? { filter: 'none' } : undefined} src={state.sourceImage} alt="Imported source" /><div className="source-placement">
            <label>Fit inside safe area<select value={state.rasterPlacement.fit} onChange={(event) => updateState({ rasterPlacement: { ...state.rasterPlacement, fit: event.target.value as ProjectState['rasterPlacement']['fit'] } })}><option value="contain">Contain — show all</option><option value="cover">Cover — crop to fill</option><option value="stretch">Stretch — fill exactly</option></select></label>
            <RangeField label="Image scale" unit="%" value={state.rasterPlacement.scalePercent} min={10} max={300} step={5} onChange={(value) => updateState({ rasterPlacement: { ...state.rasterPlacement, scalePercent: value } })} />
            <div className="field-row compact"><label>Offset X (mm)<NumberInput step="1" value={state.rasterPlacement.offsetXmm} onValueChange={nextValue => updateState({ rasterPlacement: { ...state.rasterPlacement, offsetXmm: nextValue } })} /></label><label>Offset Y (mm)<NumberInput step="1" value={state.rasterPlacement.offsetYmm} onValueChange={nextValue => updateState({ rasterPlacement: { ...state.rasterPlacement, offsetYmm: nextValue } })} /></label></div>
            <button className="button quiet full" onClick={() => updateState({ rasterPlacement: { ...DEFAULT_RASTER_PLACEMENT } })}>Reset image placement</button>
          </div></>}
        </div>}
        {project.mode === 'isometric' && <IsometricPanel state={state} updateState={updateState} onRedraw={() => setRedrawNonce(value => value + 1)} />}
        {project.mode === 'generative' && <p className="panel-copy">Seeded generators create reproducible vector paths directly in paper coordinates.</p>}
        {(project.mode === 'svg' || project.mode === 'linocut') && <SvgSourcePanel state={state} updateState={updateState} />}
        {project.mode === 'linocut' && <div className="notice">Use open SVG strokes where possible. The exporter lifts a straight blade, groups each cut by its nearest direction, parks, and pauses for manual blade rotation.</div>}
        {(isMap || project.mode === 'topography') && <MapSourcePanel drawland={project.mode === 'drawland'} state={state} updateState={updateState} relief={project.mode === 'topography'} />}
      </Panel>
      {project.mode === 'topography' && <Panel title="Terrain & colour passes" open><ReliefPanel state={state} updateState={updateState} /></Panel>}
      {(isMap || project.mode === 'topography' || project.mode === 'generative' || project.mode === 'raster') && <Panel title="Titles"><MapTitlePanel geographic={isMap || project.mode === 'topography'} state={state} updateState={updateState} /></Panel>}
      {isMap && <Panel title="Annotations" open><MapAnnotationPanel state={state} updateState={updateState} /></Panel>}
      {(project.mode === 'raster' || project.mode === 'engraving') && state.algorithmId !== 'raster.colour-separation' && <Panel title="Image preprocessing">
        <RangeField label="Brightness" value={state.preprocess.brightness} min={-100} max={100} onChange={(value) => updateState({ preprocess: { ...state.preprocess, brightness: value } })} />
        <RangeField label="Contrast" value={state.preprocess.contrast} min={-100} max={100} onChange={(value) => updateState({ preprocess: { ...state.preprocess, contrast: value } })} />
        <RangeField label="Gamma" value={state.preprocess.gamma} min={0.2} max={3} step={0.1} onChange={(value) => updateState({ preprocess: { ...state.preprocess, gamma: value } })} />
        <RangeField label="Blur" value={state.preprocess.blur} min={0} max={5} step={1} onChange={(value) => updateState({ preprocess: { ...state.preprocess, blur: value } })} />
        <RangeField label="Tone threshold" value={state.preprocess.threshold} min={10} max={245} onChange={(value) => updateState({ preprocess: { ...state.preprocess, threshold: value } })} />
        <label className="check-field"><input type="checkbox" checked={state.preprocess.invert} onChange={(event) => updateState({ preprocess: { ...state.preprocess, invert: event.target.checked } })} /> Invert tones</label>
        <button className="button quiet full" onClick={() => updateState({ preprocess: { ...DEFAULT_PREPROCESS } })}><RefreshCw size={15} /> Reset preprocessing</button>
      </Panel>}
      {(project.mode === 'raster' || project.mode === 'engraving' || project.mode === 'generative') && <Panel title={project.mode === 'engraving' ? 'Engraving pattern' : project.mode === 'raster' ? 'Vectorisation' : 'Generator'} open>
        <label>Algorithm<select value={state.algorithmId} onChange={(event) => updateAlgorithm(event.target.value)}>{algorithms.filter(algorithm => algorithm.id !== GLYPHSCAPE.id && !isColourVariant(algorithm.id)).map((algorithm) => <option value={algorithm.id} key={algorithm.id}>{algorithm.name}</option>)}
          {project.mode === 'raster' && <optgroup label="Colour separation &amp; stippling">{algorithms.filter(a => isColourVariant(a.id)).map(a => <option value={a.id} key={a.id}>{a.name}</option>)}</optgroup>}
          {project.mode === 'generative' && <optgroup label="Illustrated scenes"><option value={GLYPHSCAPE.id}>Glyphscape</option></optgroup>}</select></label>
        {state.algorithmId === 'generative.insectdraw' && <InsectPanel state={state} updateState={updateState} />}
        {colourVariant && <>
          <p className="panel-copy">Each detected colour gets a pen pass. Adjust inks here or rotate and scale each colour in Pens &amp; passes. The dot limit covers the whole image.</p>
          <div className="raster-inks">{state.passes.filter(pass => pass.id.startsWith('colour-pass-')).map(pass => {
            const pen = state.pens.find(p => p.id === pass.penId);
            return pen && <input key={pass.id} type="color" value={pen.color} title={pass.name} aria-label={pass.name + ' ink'}
              onChange={e => updateState({ pens: state.pens.map(p => p === pen ? { ...p, color: e.target.value } : p) })} />;
          })}</div>
        </>}
        {state.algorithmId === 'generative.truchet-v2' && <>
          <div className="field-row compact">
            <button className="button quiet" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings, loopEdges: false,
              tileSize: 20, lineCount: 12, bandWidth: 88, variation: 1, density: 1, weave: 'random' })}>Dense coils</button>
            <button className="button quiet" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings, loopEdges: true,
              tileSize: 27, lineCount: 9, bandWidth: 61, variation: 0.8, density: 1, weave: 'random' })}>Looped ribbons</button>
          </div>
          <p className="panel-copy">Wider bands overlap. Crossing clearance leaves a gap in the lower lines for the pen above. Use a width above 42% for crossings.</p>
          <button className="button quiet full" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings, seed: Math.floor(Math.random() * 999999) + 1 })}><RefreshCw size={15} /> Shuffle tiles</button>
        </>}
        {['raster.stipple', 'raster.stipple-v2'].includes(state.algorithmId) && state.algorithmSettings.distribution !== 'scatter' && <>
          <div className="field-row compact">
            <button className="button quiet" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings,
              liftPaper: false, shadowDot: 0.6, whitePoint: 238, blackPoint: 30, tonePower: 1.3, jitter: 78, edgeWeight: 42, inkCoverage: 100 })}>Portrait</button>
            <button className="button quiet" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings,
              liftPaper: true, shadowDot: 0.65, whitePoint: 246, blackPoint: 12, tonePower: 1, jitter: 56, edgeWeight: 42, inkCoverage: 100 })}>Ink drawing</button>
          </div>
          <p className="panel-copy">Try Portrait for fine shading or Ink drawing to clear uneven paper shadows. Dots grow from one to four pen widths. Lower the dot limit for a quicker plot.</p>
        </>}
        {state.algorithmId === 'generative.text' && <p className="panel-copy">Text wraps at the safe margins and scales down to fit the page when needed. Unsupported characters plot as question marks.</p>}
        {state.algorithmId === 'generative.isometric-maze' && <><p className="panel-copy">Connected terraces, stairways and tower rooftops form a seeded city maze. Gaps separate unconnected terraces; monuments mark dead ends. Start at S and reach E. Zero extra connections gives a single solution; increase it to add alternate routes.</p><p className="panel-copy">Rotation and viewing elevation preserve the map. Use 90° elevation for a plan view. The first pen draws architecture, the second draws landmarks, and the third draws the optional dashed solution (falling back to the available pens). Foreground buildings hide paths behind them in both preview and export.</p><button className="button quiet full" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings, seed: Math.floor(Math.random() * 999999) + 1 })}><RefreshCw size={15} /> New maze seed</button><div className="field-row compact"><button className="button quiet" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings, rotation: 45, elevation: 35 })}>Isometric view</button><button className="button quiet" onClick={() => changeAlgorithmSettings({ ...state.algorithmSettings, rotation: 0, elevation: 90 })}>Plan view</button></div></>}
        {state.algorithmId === 'raster.continuous-scribble' && <p className="panel-copy">One flowing line forms irregular, overlapping loops across the image, including highlights. Optional under-colour passes use solid colour-separated fills and are plotted before the main scribble; set their thicker pen widths and calibration under Pens &amp; passes. Lower Fine detail size preserves smaller features. Skip white / pale areas lifts the scribble pen across gaps.</p>}
        {state.algorithmId === 'raster.straight-lines' && <p className="panel-copy">Short straight strokes build tone in layers. Dark areas receive more lines, and strokes follow nearby edges to keep features defined. The optional definition pass adds lines in shadows and detailed areas; give it a different pen colour under Pens &amp; passes.</p>}
        {state.algorithmId === 'raster.tonal-area-fill' && <p className="panel-copy">Builds connected darkness masks, closes tiny breaks and clips dense fill strokes inside each tonal area. Darker areas receive additional fill angles; optional detail contours restore narrow edges that fall between the fill lines. For bold black artwork, use closely spaced fills and three or four tone levels.</p>}
        {state.algorithmId === 'raster.colour-tonal-area-fill' && <p className="panel-copy">Separates the source into a palette, then builds independent connected tonal fills inside every colour. Each palette colour creates an automatic tool pass below; darker tones receive additional fill angles without crossing into a neighbouring colour.</p>}
        {project.mode === 'engraving' && state.algorithmId === 'raster.colour-separation' && <p className="panel-copy">Enamel pockets: each detected colour becomes a separate engraving pass with a dense fill and boundary. Adjust colours and individual pieces below. Engrave one pass at a time, then apply enamel after machining.</p>}
        {state.algorithmId === 'raster.spiroglyph' && <p className="panel-copy">Image tone controls wave width. Choose two or more interleaved spirals for a multi-arm design; each arm uses the matching pen pass below, cycling through available passes.</p>}
        {state.algorithmId === 'raster.spiral-blocks' && <p className="panel-copy">Image tone controls dense radial blocks. Choose two or more interleaved spirals for a multi-arm design; each arm uses the matching pen pass below, cycling through available passes.</p>}
        {state.algorithmId === 'raster.scanlines' && <p className="panel-copy">Choose smooth waves or perpendicular blocks along each line. Image tone controls their width; line angle, spacing, thresholds and smoothing shape the result while the minimum gap prevents neighboring lines from merging. Enable Skip white / blank areas to lift the pen across pale regions.</p>}
        {state.algorithmId === 'generative.truchet' && <p className="panel-copy">Build classic Truchet curves as single strokes or parallel bands. Colour arrangements cycle through the pen passes below, so passes can use different colours and pen widths. Mirror symmetry repeats the seeded layout; orientation variation moves from an orderly weave to fully random tiles.</p>}
        {state.algorithmId === 'generative.guilloche' && <p className="panel-copy">Choose a rose, barleycorn, moiré, petal, spirograph or spiral design. Parallel passes draw closely spaced companion lines; colour arrangements assign your Pens &amp; passes palette to the curves or to sections of each curve.</p>}
        {state.algorithmId === 'generative.flow-field' && <p className="panel-copy">Shape the streamlines with rain, waterfall, radial, vortex, four-way, diamond or magnetic fields. Broken trails make the short plotted marks shown in the reference; colour cycling uses the Pens &amp; passes palette.</p>}
        {(state.algorithmId === 'raster.paint-scribble' || state.algorithmId === 'raster.paint-scanlines') && <p className="panel-copy">This paint-aware variant stores image tone as brush pressure. Assign the pass to Paint below and enable variable Z to map highlights and shadows across the configured contact range.</p>}
        {state.algorithmId === 'generative.turtle' && <TurtlePlacementPanel state={state} updateState={updateState} rendering={render.active} redraw={() => setRedrawNonce(value => value + 1)} />}
        {state.algorithmId === 'raster.linear-blocks' && <LinearBlocksPanel settings={state.algorithmSettings} onChange={changeAlgorithmSettings} canvas={state.canvas} placement={state.rasterPlacement} sourceImage={state.sourceImage} passes={state.passes.filter(pass => !pass.id.startsWith('scribble-colour-pass-'))} />}
        {state.algorithmId === GLYPHSCAPE.id ? <GlyphscapePanel state={state} change={changeAlgorithmSettings} updateState={updateState} stamp={stamp} setStamp={setStamp} /> :
          state.algorithmId === FACE_GENERATOR.id ? <FacePanel state={state} onChange={changeAlgorithmSettings} face={selectedFace} onDone={() => setFaceId(undefined)} /> :
          state.algorithmId === 'generative.turtle' ? null :
          definition?.controls.filter(control => (state.algorithmId !== 'raster.linear-blocks' || !LINEAR_LAYOUT_KEYS.has(control.key)) && (!control.key.startsWith('underlay') || Boolean(state.algorithmSettings.colourUnderlay)) && (!control.visibleWhen || (state.algorithmSettings[control.visibleWhen.key] ?? definition.controls.find(item => item.key === control.visibleWhen?.key)?.default) === control.visibleWhen.value)).map((control) => control.type === 'textarea' ? <label key={control.key}>{control.label}<textarea rows={control.rows ?? 10} maxLength={control.maxLength} spellCheck={control.spellCheck ?? false} value={String(state.algorithmSettings[control.key] ?? control.default)} onChange={(event) => changeAlgorithmSettings({ ...state.algorithmSettings, [control.key]: event.target.value })} /></label> : control.type === 'boolean' ? <label className="check-field" key={control.key}><input type="checkbox" checked={Boolean(state.algorithmSettings[control.key] ?? control.default)} onChange={(event) => changeAlgorithmSettings({ ...state.algorithmSettings, [control.key]: event.target.checked })} /> {control.label}</label> : control.type === 'select' ? <label key={control.key}>{control.label}<select value={String(state.algorithmSettings[control.key] ?? control.default)} onChange={(event) => changeAlgorithmSettings({ ...state.algorithmSettings, [control.key]: event.target.value })}>{control.options?.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}{control.optionGroups?.map((group) => <optgroup key={group.label} label={group.label}>{group.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</optgroup>)}</select></label> : <RangeField key={control.key} label={control.label} unit={control.unit} value={Number(state.algorithmSettings[control.key] ?? control.default)} min={control.min ?? 0} max={control.max ?? 100} step={control.step} numberOnly={control.type === 'number'} onChange={(value) => changeAlgorithmSettings({ ...state.algorithmSettings, [control.key]: value })} />)}
        {state.algorithmId === 'raster.straight-lines' && state.algorithmSettings.secondPass === true && <label>Definition pen pass<select value={definitionPassId} disabled={!definitionPasses.length} onChange={(event) => changeAlgorithmSettings({ ...state.algorithmSettings, definitionPassId: event.target.value })}>{definitionPasses.map(pass => <option value={pass.id} key={pass.id}>{pass.name}</option>)}</select>{!definitionPasses.length && <small>Add a second pass under Pens &amp; passes.</small>}</label>}
        {!selectedFace && <button className="button quiet full" onClick={() => { setStamp(undefined); changeAlgorithmSettings(algorithmDefaults(state.algorithmId)); }}><RefreshCw size={15} /> Reset {project.mode === 'raster' ? 'vectorisation' : 'generator'} settings</button>}
      </Panel>}
      {state.algorithmId === 'raster.colour-separation' && <Panel title="Colours & pieces" open><ColourSeparationPanel state={state} updateState={updateState} selected={selectedRegion} setSelected={setSelectedRegion} engraving={project.mode === 'engraving'} /></Panel>}
      {(project.mode === 'svg' || isMap || project.mode === 'linocut') && <Panel title="Layers & treatments" open><VectorLayerEditor state={state} updateState={updateState} /></Panel>}
      <Panel title="Paper & safe area">
        {state.canvas.preset === 'A5' && <>
          <label className="check-field"><input type="checkbox" checked={state.canvas.greetingCard ?? false} onChange={event => updateState({ canvas: { ...state.canvas, greetingCard: event.target.checked } })} /> Greeting card mode</label>
          {state.canvas.greetingCard && <p className="panel-copy">Edit the A5 front here. PNG and G-code place it on the lower half of A4. Fold across the middle of the sheet.{state.canvas.heightMm > state.canvas.widthMm ? ' Portrait artwork turns 90° clockwise to fit.' : ''}</p>}
        </>}
        <div className="field-row"><label>Width (mm)<NumberInput min="20" value={state.canvas.widthMm} onValueChange={nextValue => updateState({ canvas: { ...state.canvas, preset: 'custom', widthMm: nextValue } })} /></label><label>Height (mm)<NumberInput min="20" value={state.canvas.heightMm} onValueChange={nextValue => updateState({ canvas: { ...state.canvas, preset: 'custom', heightMm: nextValue } })} /></label></div>
        <label>Paper colour<select value={state.canvas.paperColour ?? 'white'} onChange={(event) => updateState({ canvas: { ...state.canvas, paperColour: event.target.value as PaperColour } })}><option value="white">White</option><option value="black">Black</option><option value="grey">Grey</option><option value="blue">Blue</option><option value="navy">Navy</option></select></label>
        <label>Safe margin (mm)<NumberInput min="0" value={state.canvas.marginMm} onValueChange={nextValue => updateState({ canvas: { ...state.canvas, marginMm: nextValue } })} /></label>
      </Panel>
      <Panel title="Borders">
        <BorderPanel state={state} updateState={updateState} />
      </Panel>
      {(project.mode === 'raster' || project.mode === 'engraving' || project.mode === 'generative' || project.mode === 'isometric') && <Panel title="Layers">
        {state.layers.map((layer) => <div className="layer-row" key={layer.id}><label className="check-field"><input type="checkbox" checked={layer.visible} onChange={(event) => updateState({ layers: state.layers.map((item) => item.id === layer.id ? { ...item, visible: event.target.checked } : item) })} /><span><strong>{layer.name}</strong><small>{definition?.name ?? layer.algorithmId}</small></span></label><span>{state.geometry.paths.filter((path) => path.layerId === layer.id).length.toLocaleString()}</span></div>)}
      </Panel>}
      <Panel title={project.mode === 'linocut' ? 'Tools & cutting passes' : project.mode === 'engraving' ? 'Rotary tool & passes' : 'Pens & passes'}>
        <PenPassEditor state={state} updateState={updateState} cutting={project.mode === 'linocut'} engraving={project.mode === 'engraving'} onCapturePaintWell={(penId, passName) => { setPaintCapture({ penId, passName }); setControlOpen(true); }} />
      </Panel>
      <Panel title="Post processing">
        {project.mode !== 'linocut' && project.mode !== 'engraving' && <HandDrawnPanel state={state} updateState={updateState} />}
        <p className="panel-copy">{project.mode === 'linocut' ? 'Geometry is clipped to the safe area. Straight-blade output is split into indexed direction groups, lifted between groups, and never joined across gaps.' : project.mode === 'engraving' ? 'Paths are clipped to the tile safe area, lifted to clearance Z between cuts, and ordered to reduce travel. Export separate files for each enamel colour if you want to inspect or machine them independently.' : 'Geometry is clipped to the safe area. G-code output uses nearest-neighbour path ordering and automatically chooses the shorter path direction.'}</p></Panel>
    </aside>
    <section className="workspace">
      <CanvasPreview state={state} placeGlyph={stamp && state.algorithmId === GLYPHSCAPE.id ? point => {
        changeAlgorithmSettings(stampGlyph(state, stamp, point));
        setStamp(undefined);
      } : undefined} faces={tiles} selectedFace={selectedFace} selectFace={setFaceId} geometry={outputGeometry!} updateState={updateState} selectedRegion={state.algorithmId === 'raster.colour-separation' && state.geometry.colourSeparation?.regions.some(r => r.id === selectedRegion) ? selectedRegion : undefined} />
      <div className={`render-status ${render.error ? 'failed' : ''}`}>
        {render.stopped && <button className="retry-render" onClick={() => setRedrawNonce(value => value + 1)}>Redraw</button>}
        <span>{render.error ?? render.message}</span><span>{(outputGeometry?.paths.length ?? state.geometry.paths.length).toLocaleString()} paths · {(drawingLength / 1000).toFixed(1)} m drawing</span>
      </div>
    </section>
    {gcodeOpen && <GCodeDrawer outputGeometry={outputGeometry!} projectName={project.name} state={state} updateState={updateState} onOpenControl={() => { setPaintCapture(undefined); setControlOpen(true); }} onClose={() => setGcodeOpen(false)} />}
    {controlOpen && <FluidNCControlDialog capture={paintCapture ? { label: `${paintCapture.passName} paint well`, onCapture: (position: FluidNCPosition) => { updateState((current) => ({ ...current, pens: current.pens.map((pen) => pen.id === paintCapture.penId ? { ...pen, paintWellX: position.x, paintWellY: position.y } : pen) })); setPaintCapture(undefined); setControlOpen(false); } } : undefined} onClose={() => { setPaintCapture(undefined); setControlOpen(false); }} />}
  </div>;
}

function Panel({ title, open = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return <details className="panel" open={open}><summary>{title}<span>⌄</span></summary><div className="panel-content">{children}</div></details>;
}

function RangeField({ label, value, min, max, step = 1, unit, onChange, numberOnly }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void; numberOnly?: boolean }) {
  return <label className="range-field"><span><span>{label}</span><output>{value}{unit ?? ''}</output></span>{!numberOnly && <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />}<NumberInput className={numberOnly ? '' : 'sr-only'} min={min} max={max} step={step} value={value} onValueChange={nextValue => onChange(nextValue)} /></label>;
}

function HandDrawnPanel({ state, updateState }: { state: ProjectState; updateState: (update: Partial<ProjectState>) => void }) {
  const style = { ...DEFAULT_HAND_DRAWN, ...state.gcode.handDrawn };
  const change = (patch: Partial<typeof style>) => updateState({ gcode: { ...state.gcode, handDrawn: { ...style, ...patch } } });
  return <>
    <label className="check-field"><input type="checkbox" checked={style.enabled} onChange={event => change({ enabled: event.target.checked })} /> Hand-drawn pen strokes</label>
    {style.enabled && <>
      <p className="panel-copy">Bow straight lines, add slow drift or mix in a fine tremor. Larger spacing gives longer, smoother variations. Set any amount to zero to remove it.</p>
      <RangeField label="Straight-line bow" value={style.bowMm} min={0} max={1} step={0.01} unit=" mm" onChange={bowMm => change({ bowMm })} />
      <RangeField label="Drift" value={style.driftMm} min={0} max={1} step={0.01} unit=" mm" onChange={driftMm => change({ driftMm })} />
      <RangeField label="Tremor" value={style.tremorMm} min={0} max={0.3} step={0.01} unit=" mm" onChange={tremorMm => change({ tremorMm })} />
      <RangeField label="Variation spacing" value={style.scaleMm} min={3} max={60} unit=" mm" onChange={scaleMm => change({ scaleMm })} />
      <RangeField label="Z lift variation" value={style.liftMm} min={0} max={0.5} step={0.01} unit=" mm" onChange={liftMm => change({ liftMm })} />
      <p className="panel-copy">Z affects pen G-code only. It eases pressure toward pen-up. Try 0.05 mm on scrap first. Too much lift can break the line.</p>
      <RangeField label="Seed" value={style.seed} min={1} max={9999} numberOnly onChange={seed => change({ seed })} />
      <button type="button" onClick={() => change({ seed: style.seed % 9999 + 1 })}>Try next seed</button>
      <button type="button" onClick={() => change({ ...DEFAULT_HAND_DRAWN, enabled: true })}>Reset variations</button>
    </>}
  </>;
}

function BorderPanel({ state, updateState }: { state: ProjectState; updateState: (update: Partial<ProjectState>) => void }) {
  const border = { ...DEFAULT_BORDER, passId: state.passes[0]?.id ?? DEFAULT_BORDER.passId, ...state.border };
  const change = (update: Partial<typeof border>) => updateState({ border: { ...border, ...update } });
  const maximumInset = Math.max(0, Math.floor(Math.min(state.canvas.widthMm, state.canvas.heightMm) / 2 - 2));
  return <>
    <p className="panel-copy">Add a plotted frame, an untouched paper band, or both. The whitespace option cuts every artwork path at the band so exported G-code lifts the pen across it.</p>
    <label className="check-field"><input type="checkbox" checked={border.enabled} onChange={(event) => change({ enabled: event.target.checked })} /> Draw border line</label>
    <label className="check-field"><input type="checkbox" checked={border.whitespace} onChange={(event) => change({ whitespace: event.target.checked })} /> Leave a whitespace frame</label>
    <label>Border pattern<select value={border.pattern} onChange={(event) => change({ pattern: event.target.value as BorderPattern })} disabled={!border.enabled}>
      <option value="straight">Straight line</option>
      <option value="double">Double line</option>
      <option value="scale">Map scale</option>
      <option value="sketch">Freehand sketch</option>
      <option value="loops">Cursive loops</option>
      <option value="signature">Signature flourish</option>
      <option value="braid">Woven braid</option>
      <option value="text">Wrapped text</option>
      <option value="waves">Waves</option>
      <option value="dotted">Dotted</option>
      <option value="stamp">Postage stamp</option>
      <option value="scallops">Curved scallops</option>
    </select></label>
    {border.enabled && border.pattern === 'stamp' && <p className="panel-copy">Round notches face inward. The radius shrinks where needed to keep flat tabs between notches and fit the whitespace band.</p>}
    {border.enabled && border.pattern === 'text' && <label>Repeating text<input value={border.text ?? ''} onChange={event => change({ text: event.target.value })} /></label>}
    <RangeField label="Inset from paper edge" unit=" mm" value={border.insetMm} min={0} max={maximumInset} step={1} onChange={(value) => change({ insetMm: value })} />
    {border.whitespace && <RangeField label="Whitespace width" unit=" mm" value={border.whitespaceWidthMm} min={1} max={Math.max(1, Math.min(40, maximumInset))} step={1} onChange={(value) => change({ whitespaceWidthMm: value })} />}
    {border.enabled && border.pattern !== 'straight' && <RangeField label={border.pattern === 'stamp' ? 'Perforation radius' : border.pattern === 'dotted' ? 'Dot diameter' : border.pattern === 'text' ? 'Letter height' : border.pattern === 'double' ? 'Line gap' : border.pattern === 'scale' ? 'Band width' : 'Curve depth'} unit=" mm" value={border.amplitudeMm} min={0.5} max={10} step={0.5} onChange={(value) => change({ amplitudeMm: value })} />}
    {border.enabled && border.pattern !== 'straight' && border.pattern !== 'double' && border.pattern !== 'text' && <RangeField label={border.pattern === 'stamp' ? 'Perforation spacing' : border.pattern === 'dotted' ? 'Dot spacing' : 'Pattern spacing'} unit=" mm" value={border.spacingMm} min={2} max={30} step={1} onChange={(value) => change({ spacingMm: value })} />}
    {border.enabled && border.pattern === 'text' && <RangeField label="Letter spacing" unit=" mm" value={border.letterSpacingMm ?? 0.8} min={0} max={5} step={0.1} onChange={letterSpacingMm => change({ letterSpacingMm })} />}
    {border.enabled && <label>Plot with pass<select value={border.passId} onChange={(event) => change({ passId: event.target.value })}>{state.passes.map((pass) => <option key={pass.id} value={pass.id}>{pass.name}</option>)}</select></label>}
    {(border.enabled || border.whitespace) && <button className="button quiet full" onClick={() => updateState({ border: { ...DEFAULT_BORDER, passId: state.passes[0]?.id ?? DEFAULT_BORDER.passId } })}><RefreshCw size={15} /> Reset border</button>}
  </>;
}

const aligned: PassTransform = { scalePercent: 100, rotationDegrees: 0, offsetXmm: 0, offsetYmm: 0 };

function PassSlider({ name, angle, value, change }: { name: string; angle?: boolean; value: number; change: (v: number) => void }) {
  const label = name + (angle ? ' rotation' : ' scale');
  const min = angle ? -180 : 1, max = angle ? 180 : 300;
  return <div className="range-field">
    <span>{label} ({angle ? '°' : '%'})<NumberInput aria-label={label} min={min} max={max} step="0.1" value={value}
      onValueChange={n => change(Math.max(min, Math.min(max, n)))} /></span>
    <input type="range" aria-label={label} min={min} max={max} step={0.1} value={value}
      onChange={event => change(Number(event.target.value))} />
  </div>;
}

function PassPlacement({ name, value, change }: { name: string; value: PassTransform; change: (patch: Partial<PassTransform>) => void }) {
  return <>
    <PassSlider name={name} value={value.scalePercent} change={scalePercent => change({ scalePercent })} />
    <PassSlider name={name} angle value={value.rotationDegrees ?? 0} change={rotationDegrees => change({ rotationDegrees })} />
    <div className="field-row compact">
      <label>X (mm)<NumberInput step="0.1" value={value.offsetXmm} onValueChange={offsetXmm => change({ offsetXmm })} /></label>
      <label>Y (mm)<NumberInput step="0.1" value={value.offsetYmm} onValueChange={offsetYmm => change({ offsetYmm })} /></label>
    </div>
  </>;
}

function TurtlePlacementPanel({ state, updateState, rendering, redraw }: { state: ProjectState; updateState: (update: Partial<ProjectState>) => void; rendering: boolean; redraw: () => void }) {
  const placement = state.turtlePlacement;
  const drawings = turtleDrawings(placement, state.passes[1]?.id);
  const change = (patch: Partial<typeof placement>) => updateState({ turtlePlacement: { ...placement, ...patch } });
  const script = String(state.algorithmSettings.script ?? '');
  const add = () => {
    const free = state.passes.slice(1).find(pass => !drawings[pass.id]);
    const primary = state.pens.find(pen => pen.id === state.passes[0]?.penId);
    if (!primary) return;
    const index = state.passes.length + 1;
    const id = free?.id ?? 'pass-' + crypto.randomUUID();
    const extra: Partial<ProjectState> = {};
    if (!free) {
      const pen = { ...primary, id: 'pen-' + crypto.randomUUID(), name: 'Pen ' + index, color: ['#e14633', '#059473', '#ffb61e'][index % 3]! };
      extra.pens = [...state.pens, pen];
      extra.passes = [...state.passes, { id, name: 'Pass ' + index, penId: pen.id, enabled: true }];
    }
    const drawing: TurtlePassDrawing = { source: 'copy', ...aligned };
    updateState({ ...extra, turtlePlacement: { ...placement, secondPass: false, drawings: { ...drawings, [id]: drawing } } });
  };
  return <>
    <p className="panel-copy">Runs standard TurtleToy code with <code>Canvas</code>, <code>new Turtle()</code> and optional <code>walk(i)</code>. <a href="https://turtletoy.net/syntax" target="_blank" rel="noreferrer">TurtleToy API reference</a>.</p>
    <button className="button quiet full" disabled={rendering} onClick={redraw}><RefreshCw size={15} className={rendering ? 'spin' : undefined} /> Redraw</button>
    <div className="source-placement">
      <label>Fit TurtleToy canvas<select value={placement.fit} onChange={event => change({ fit: event.target.value as typeof placement.fit })}>
        <option value="contain">Contain — preserve scale</option>
        <option value="cover">Cover — crop to fill</option>
        <option value="stretch">Stretch — fill exactly</option>
      </select></label>
      <RangeField label="Canvas scale" unit="%" value={placement.scalePercent} min={10} max={300} step={5} onChange={scalePercent => change({ scalePercent })} />
      <div className="field-row compact">
        <label>Offset X (mm)<NumberInput step="1" value={placement.offsetXmm} onValueChange={offsetXmm => change({ offsetXmm })} /></label>
        <label>Offset Y (mm)<NumberInput step="1" value={placement.offsetYmm} onValueChange={offsetYmm => change({ offsetYmm })} /></label>
      </div>
      <button className="button quiet full" onClick={() => change({ fit: DEFAULT_TURTLE_PLACEMENT.fit, scalePercent: DEFAULT_TURTLE_PLACEMENT.scalePercent, offsetXmm: 0, offsetYmm: 0 })}>Reset TurtleToy canvas</button>
    </div>
    <strong>{state.passes[0]?.name} · Main drawing</strong>
    <PassSlider name={state.passes[0]?.name ?? 'Main'} angle value={placement.mainRotationDegrees ?? 0}
      change={mainRotationDegrees => change({ mainRotationDegrees })} />
    <label>TurtleToy code<textarea rows={10} spellCheck={false} value={script}
      onChange={event => updateState({ algorithmSettings: { ...state.algorithmSettings, script: event.target.value } })} /></label>
    <label className="check-field"><input type="checkbox" checked={!!state.algorithmSettings.ignoreFirstDraw}
      onChange={event => updateState({ algorithmSettings: { ...state.algorithmSettings, ignoreFirstDraw: event.target.checked } })} /> Ignore first draw line</label>
    {state.passes.slice(1).map(pass => {
      const drawing = drawings[pass.id];
      if (!drawing) return null;
      const edit = (patch: Partial<TurtlePassDrawing>) => change({ secondPass: false, drawings: { ...drawings, [pass.id]: { ...drawing, ...patch } } });
      const remove = () => {
        const remaining = { ...drawings };
        delete remaining[pass.id];
        change({ secondPass: false, drawings: remaining });
      };
      return <fieldset className="source-placement" key={pass.id}>
        <legend>{pass.name}</legend>
        <label>Drawing source<select value={drawing.source}
          onChange={event => edit(event.target.value === 'copy' ? { source: 'copy' } : {
            source: 'script', script: drawing.script ?? script, ignoreFirstDraw: drawing.ignoreFirstDraw ?? !!state.algorithmSettings.ignoreFirstDraw,
          })}>
          <option value="copy">Linked copy of main drawing</option>
          <option value="script">Different TurtleToy script</option>
        </select></label>
        {drawing.source === 'script' && <>
          <label>{pass.name} code<textarea rows={10} spellCheck={false} value={drawing.script ?? ''}
            onChange={event => edit({ script: event.target.value })} /></label>
          <label className="check-field"><input type="checkbox" checked={!!drawing.ignoreFirstDraw}
            onChange={event => edit({ ignoreFirstDraw: event.target.checked })} /> Ignore first draw line</label>
        </>}
        <PassPlacement name={pass.name} value={drawing} change={edit} />
        <div className="field-row compact">
          <button className="button quiet" onClick={() => edit(aligned)}>Reset position</button>
          <button className="button quiet" onClick={remove}>Remove</button>
        </div>
        {!pass.enabled && <small>Enable {pass.name} in Pens &amp; passes to include this drawing.</small>}
      </fieldset>;
    })}
    <button className="button quiet full" onClick={add}>Add drawing pass</button>
    <p className="panel-copy">Each pass turns clockwise around the canvas centre before its offset is applied. Set pen colours in Pens &amp; passes.</p>
  </>;
}

function PenPassEditor({ state, updateState, cutting, engraving, onCapturePaintWell }: { state: ProjectState; updateState: (update: Partial<ProjectState> | ((state: ProjectState) => ProjectState)) => void; cutting?: boolean; engraving?: boolean; onCapturePaintWell: (penId: string, passName: string) => void }) {
  const updatePen = (id: string, update: Partial<PenProfile>) => updateState({ pens: state.pens.map((pen) => pen.id === id ? { ...pen, ...update } : pen) });
  const updatePass = (id: string, update: Partial<PlotPass>) => updateState({ passes: state.passes.map((pass) => pass.id === id ? { ...pass, ...update } : pass) });
  const addPass = () => {
    const index = state.passes.length + 1;
    const penId = `pen-${crypto.randomUUID()}`;
    const tool: PenProfile = cutting
      ? { id: penId, name: `Straight blade ${index}`, color: '#9b3125', widthMm: 1, zUp: 0, zDown: -1, xyFeed: 500, zUpFeed: 600, zDownFeed: 150, mediaType: 'blade', bladeAngleStep: 15 }
      : engraving ? { id: penId, name: `Rotary bit ${index}`, color: '#547d91', widthMm: 0.5, zUp: 3, zDown: -0.1, xyFeed: 300, zUpFeed: 600, zDownFeed: 100, mediaType: 'rotary', rotaryControl: 'manual', rotaryRpm: 12000, rotarySpinupSeconds: 2 }
      : { id: penId, name: `Pen ${index}`, color: '#d84a35', widthMm: 0.3, zUp: 0, zDown: -10, xyFeed: 2500, zUpFeed: 600, zDownFeed: 600, mediaType: 'pen' };
    updateState({ pens: [...state.pens, tool], passes: [...state.passes, { id: `pass-${crypto.randomUUID()}`, name: cutting ? `Cut pass ${index}` : engraving ? `Engrave pass ${index}` : `Pass ${index}`, penId, enabled: true }] });
  };
  const drawings = turtleDrawings(state.turtlePlacement, state.passes[1]?.id);
  const sparePass = state.passes.filter(p => !isFacePass(p.id)).length > 1;
  return <div className="pass-list">{state.passes.map((pass, index) => {
    const pen = state.pens.find((item) => item.id === pass.penId);
    if (!pen) return null;
    const turtleBase = !index && state.algorithmId === 'generative.turtle' && Object.keys(drawings).length > 0;
    const removable = sparePass && !turtleBase && !isFacePass(pass.id) && !pass.id.startsWith('colour-pass-') && !pass.id.startsWith('scribble-colour-pass-');
    return <div className="pass-card" key={pass.id}>
    <div className="pass-head"><label className="check-field"><input type="checkbox" checked={pass.enabled} onChange={(event) => updatePass(pass.id, { enabled: event.target.checked })} /><strong>{pass.name}</strong></label>{removable && <button className="icon-button small" onClick={() => updateState({
        passes: state.passes.filter(item => item.id !== pass.id), pens: state.pens.filter(item => item.id !== pen.id),
        ...(drawings[pass.id] ? { turtlePlacement: { ...state.turtlePlacement, secondPass: false,
          drawings: Object.fromEntries(Object.entries(drawings).filter(([id]) => id !== pass.id)) } } : {}),
        ...(state.algorithmId === GLYPHSCAPE.id ? { algorithmSettings: { ...state.algorithmSettings, colourCount: Math.min(Number(state.algorithmSettings.colourCount), state.passes.length - 1) } } : {}),
      })}><Trash2 /></button>}</div>
      <label>Pass name<input value={pass.name} onChange={(event) => updatePass(pass.id, { name: event.target.value })} /></label>
      {isColourVariant(state.algorithmId) && pass.id.startsWith('colour-pass-') && <details>
        <summary>Rotate, scale and offset</summary>
        <div className="stack">
          <PassPlacement name={pass.name} value={pass.rasterTransform ?? aligned}
            change={patch => updatePass(pass.id, { rasterTransform: { ...aligned, ...pass.rasterTransform, ...patch } })} />
          <button className="button quiet" onClick={() => updatePass(pass.id, { rasterTransform: undefined })}>Reset position</button>
        </div>
      </details>}
      <label>Media type<select value={pen.mediaType ?? 'pen'} onChange={(event) => { const mediaType = event.target.value as PenProfile['mediaType']; updatePen(pen.id, mediaType === 'paint' ? { mediaType, paintReloadDistanceMm: pen.paintReloadDistanceMm ?? 150, paintDipDwellSeconds: pen.paintDipDwellSeconds ?? 0.5, paintUsePressure: pen.paintUsePressure ?? true, paintMaxPressureZ: pen.paintMaxPressureZ ?? pen.zDown - 1 } : mediaType === 'blade' ? { mediaType, bladeAngleStep: pen.bladeAngleStep ?? 15 } : mediaType === 'rotary' ? { mediaType, rotaryControl: pen.rotaryControl ?? 'manual', rotaryRpm: pen.rotaryRpm ?? 12000, rotarySpinupSeconds: pen.rotarySpinupSeconds ?? 2 } : { mediaType }); }}><option value="pen">Pen</option><option value="paint">Paint / brush</option><option value="blade">Fixed straight blade</option><option value="rotary">Rotary engraver</option></select></label>
      <div className="pen-name"><input type="color" value={pen.color} onChange={(event) => updatePen(pen.id, { color: event.target.value })} /><input value={pen.name} onChange={(event) => updatePen(pen.id, { name: event.target.value })} /></div>
      <div className="field-row compact"><label>{pen.mediaType === 'paint' ? 'Brush width' : pen.mediaType === 'blade' ? 'Cut width' : pen.mediaType === 'rotary' ? 'Bit mark width' : 'Width'}<NumberInput min="0.01" step="0.1" value={pen.widthMm} onValueChange={nextValue => updatePen(pen.id, { widthMm: nextValue })} /></label><label>XY feed<NumberInput min="1" step="100" value={pen.xyFeed} onValueChange={nextValue => updatePen(pen.id, { xyFeed: nextValue })} /></label></div>
      <div className="field-row compact"><label>{pen.mediaType === 'rotary' ? 'Clearance Z' : 'Z up'}<NumberInput step="0.1" value={pen.zUp} onValueChange={nextValue => updatePen(pen.id, { zUp: nextValue })} /></label><label>{pen.mediaType === 'paint' ? 'Light contact Z' : pen.mediaType === 'blade' ? 'Cut depth Z' : pen.mediaType === 'rotary' ? 'Engraving Z' : 'Z down'}<NumberInput step="0.1" value={pen.zDown} onValueChange={nextValue => updatePen(pen.id, { zDown: nextValue })} /></label></div>
      <div className="field-row compact"><label>Z up feed<NumberInput min="1" step="50" value={pen.zUpFeed ?? pen.zFeed ?? 600} onValueChange={nextValue => updatePen(pen.id, { zUpFeed: nextValue })} /></label><label>Z down feed<NumberInput min="1" step="50" value={pen.zDownFeed ?? pen.zFeed ?? 600} onValueChange={nextValue => updatePen(pen.id, { zDownFeed: nextValue })} /></label></div>
      {pen.mediaType === 'paint' && <div className="paint-settings">
        <div className="paint-settings-head"><div><strong>Paint well</strong><small>Work coordinates used to reload this pass</small></div><button className="button quiet compact-button" type="button" onClick={() => onCapturePaintWell(pen.id, pass.name)}><LocateFixed size={14} /> Capture XY</button></div>
        <div className="field-row compact"><label>Well X<NumberInput step="0.1" value={pen.paintWellX ?? ''} placeholder="Capture" onValueChange={nextValue => updatePen(pen.id, { paintWellX: nextValue })} onClear={() => updatePen(pen.id, { paintWellX: undefined })} /></label><label>Well Y<NumberInput step="0.1" value={pen.paintWellY ?? ''} placeholder="Capture" onValueChange={nextValue => updatePen(pen.id, { paintWellY: nextValue })} onClear={() => updatePen(pen.id, { paintWellY: undefined })} /></label></div>
        <div className="field-row compact"><label>Dip Z<NumberInput step="0.1" value={pen.paintWellZ ?? ''} placeholder="Required" onValueChange={nextValue => updatePen(pen.id, { paintWellZ: nextValue })} onClear={() => updatePen(pen.id, { paintWellZ: undefined })} /></label><label>Dip dwell (s)<NumberInput min="0" step="0.1" value={pen.paintDipDwellSeconds ?? 0.5} onValueChange={nextValue => updatePen(pen.id, { paintDipDwellSeconds: Math.max(0, nextValue) })} /></label></div>
        <label>Reload every (mm)<NumberInput min="0" step="10" value={pen.paintReloadDistanceMm ?? 150} onValueChange={nextValue => updatePen(pen.id, { paintReloadDistanceMm: Math.max(0, nextValue) })} /><small>Set to 0 to dip only once at the start of the pass.</small></label>
        <label className="check-field"><input type="checkbox" checked={pen.paintUsePressure ?? true} onChange={(event) => updatePen(pen.id, { paintUsePressure: event.target.checked })} /> Variable Z pressure from paint-aware algorithms</label>
        {(pen.paintUsePressure ?? true) && <label>Full pressure Z<NumberInput step="0.1" value={pen.paintMaxPressureZ ?? pen.zDown - 1} onValueChange={nextValue => updatePen(pen.id, { paintMaxPressureZ: nextValue })} /></label>}
      </div>}
      {pen.mediaType === 'blade' && <div className="paint-settings">
        <div className="paint-settings-head"><div><strong>Straight-blade indexing</strong><small>Manual positions across a 180° cutting axis</small></div></div>
        <label>Direction step (°)<select value={pen.bladeAngleStep ?? 15} onChange={(event) => updatePen(pen.id, { bladeAngleStep: Number(event.target.value) })}>{BLADE_ANGLE_STEPS.map((step) => <option value={step} key={step}>{step}° · {180 / step} positions</option>)}</select><small>Maximum direction mismatch is about {((pen.bladeAngleStep ?? 15) / 2).toFixed(1)}°. Smaller steps are gentler but need more manual rotations.</small></label>
        <p className="panel-copy">The machine parks and pauses before every direction group. Rotate the blade to the angle in the G-code comment, then resume. Curves become short indexed cuts; test shallow cuts first.</p>
      </div>}
      {pen.mediaType === 'rotary' && <div className="paint-settings">
        <label>Rotary power<select value={pen.rotaryControl ?? 'manual'} onChange={(event) => updatePen(pen.id, { rotaryControl: event.target.value as 'manual' | 'gcode' })}><option value="manual">Manual switch with pause</option><option value="gcode">Controller M3 / M5</option></select></label>
        {pen.rotaryControl === 'gcode' && <div className="field-row compact"><label>Spindle speed (RPM)<NumberInput min="1" step="100" value={pen.rotaryRpm ?? 12000} onValueChange={nextValue => updatePen(pen.id, { rotaryRpm: nextValue })} /></label><label>Spin-up dwell (s)<NumberInput min="0" step="0.5" value={pen.rotarySpinupSeconds ?? 2} onValueChange={nextValue => updatePen(pen.id, { rotarySpinupSeconds: nextValue })} /></label></div>}
        <p className="panel-copy">Set Z zero on the tile surface. Test clearance and a shallow cut on scrap of the same material. Controller power requires a wired spindle relay or speed controller.</p>
      </div>}
      <small>{state.geometry.paths.filter((path) => path.passId === pass.id).length.toLocaleString()} paths</small>
    </div>;
  })}<button className="button quiet full" onClick={addPass}><Plus size={15} /> Add pass</button></div>;
}

function CanvasPreview({ state, placeGlyph, geometry, updateState, selectedRegion, faces, selectedFace, selectFace }: {
  state: ProjectState; geometry: PlotGeometry; updateState: (update: Partial<ProjectState>) => void; selectedRegion?: string;
  placeGlyph?: (point: { x: number; y: number }) => void;
  faces?: FaceTile[]; selectedFace?: FaceTile; selectFace: (id?: string) => void;
}) {
  const { canvas, pens, passes, viewport } = state;
  const fitPaper = state.algorithmId === GLYPHSCAPE.id || state.algorithmId.startsWith('isometric.');
  const previewPaths = geometry.generator === state.algorithmId ? geometry.paths : [];
  const pathChunkCache = useRef(new WeakMap<PlotPath['points'], { closed?: boolean; chunks: Path2D[] }>());
  // Cache bounded chunks: rebuilding and stroking a million-point path on every
  // resize/zoom can dominate generation time and stall the editor.
  const previewChunks = useMemo(() => previewPaths.map(plotPath => {
    const cached = pathChunkCache.current.get(plotPath.points);
    if (cached && cached.closed === plotPath.closed) return { plotPath, chunks: cached.chunks };
    const chunks: Path2D[] = [];
    for (let start = 0; start < plotPath.points.length - 1; start += 4096) {
      const chunk = new Path2D();
      const first = plotPath.points[start]!;
      chunk.moveTo(first.x, first.y);
      const last = Math.min(plotPath.points.length - 1, start + 4096);
      for (let index = start + 1; index <= last; index++) {
        const point = plotPath.points[index]!;
        chunk.lineTo(point.x, point.y);
      }
      if (plotPath.closed && last === plotPath.points.length - 1) chunk.lineTo(plotPath.points[0]!.x, plotPath.points[0]!.y);
      chunks.push(chunk);
    }
    pathChunkCache.current.set(plotPath.points, { closed: plotPath.closed, chunks });
    return { plotPath, chunks };
  }), [geometry, state.algorithmId]);
  const previewGroups = useMemo(() => groupPreviewPaths(previewChunks), [previewChunks]);
  const strokeCache = useMemo(() => new PreviewStrokeCache(), [previewGroups]);
  useEffect(() => () => strokeCache.dispose(), [strokeCache]);
  const styleKey = previewStyleKey(state);
  const visibilityKey = JSON.stringify([state.layers.map(layer => [layer.id, layer.visible]), state.mapAnnotations?.map(annotation => [annotation.id, annotation.visible])]);
  // Keep an unmasked source for annotation dragging. Recomputing all vector
  // treatments on every pointer event makes dense maps feel sticky.
  const unmaskedMapPaths = useMemo(() => state.mapAnnotations?.length ? generateVectorLayers(state.layers).paths : [], [state.layers, state.mapAnnotations?.length]);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | undefined>(undefined);
  const annotationDrag = useRef<{ id: string; offsetX: number; offsetY: number } | undefined>(undefined);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const zoomLabelRef = useRef<HTMLSpanElement>(null);
  const [navigation] = useState(() => new ViewportNavigation(viewport, view => {
    const transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
    if (previewRef.current) previewRef.current.style.transform = transform;
    const overlay = previewRef.current?.parentElement?.querySelector<SVGSVGElement>('[data-viewport-overlay]');
    if (overlay) overlay.style.transform = `translate(-50%, -50%) ${transform}`;
    if (zoomLabelRef.current) zoomLabelRef.current.textContent = `${Math.round(view.zoom * 100)}%`;
  }, view => updateState({ viewport: view })));
  useLayoutEffect(() => { navigation.sync(viewport); }, [navigation, viewport]);
  useEffect(() => () => navigation.dispose(), [navigation]);
  // Retain detail already rendered when zooming out. Nearby zoom levels share
  // a resolution bucket, so navigating does not repeatedly discard stroke masks.
  const [detailZoom, setDetailZoom] = useState(() => previewDetailZoom(viewport.zoom));
  useEffect(() => { setDetailZoom(current => Math.max(current, previewDetailZoom(viewport.zoom))); }, [viewport.zoom]);
  const [mosaicMenu, setMosaicMenu] = useState<{ tileId: number; x: number; y: number; settingsKey: string }>();
  const settingsKey = JSON.stringify(state.algorithmSettings);
  const mosaicPlacementKey = JSON.stringify(state.rasterPlacement);
  const mosaicSections = state.algorithmId === 'raster.linear-blocks' && (state.algorithmSettings.sectionAxis === 'mosaic' || state.algorithmSettings.sectionAxis === 'shapes') && geometry.linearMosaic?.settingsKey === settingsKey ? geometry.linearMosaic.tiles : undefined;
  const mosaicPasses = passes.filter(pass => !pass.id.startsWith('scribble-colour-pass-'));
  const mosaicAutomaticPass = mosaicMenu ? linearMosaicAutomaticPassId(state.algorithmSettings, mosaicMenu.tileId, mosaicPasses.map(pass => pass.id), mosaicPasses.filter(pass => pass.enabled).map(pass => pass.id)) : undefined;
  useEffect(() => { setMosaicMenu(undefined); }, [settingsKey, state.algorithmId, state.sourceImage, mosaicPlacementKey, canvas.widthMm, canvas.heightMm, canvas.marginMm]);
  const [hoveredAnnotationId, setHoveredAnnotationId] = useState<string>();
  const [draggingAnnotationId, setDraggingAnnotationId] = useState<string>();
  const annotationHitAreas = useMemo(() => {
    const bounds = new Map<string, { id: string; minX: number; minY: number; maxX: number; maxY: number }>();
    for (const path of geometry.paths) {
      if (!path.layerId.startsWith('annotation:')) continue;
      const id = path.layerId.slice('annotation:'.length);
      const annotation = state.mapAnnotations?.find((item) => item.id === id);
      if (!annotation?.visible) continue;
      const current = bounds.get(id) ?? { id, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      for (const point of path.points) {
        current.minX = Math.min(current.minX, point.x);
        current.minY = Math.min(current.minY, point.y);
        current.maxX = Math.max(current.maxX, point.x);
        current.maxY = Math.max(current.maxY, point.y);
      }
      bounds.set(id, current);
    }
    return [...bounds.values()].map((area) => ({ ...area, minX: area.minX - 3, minY: area.minY - 3, maxX: area.maxX + 3, maxY: area.maxY + 3 }));
  }, [geometry.paths, state.mapAnnotations]);
  const [quality, setQuality] = useState<PreviewQuality>(() => {
    const saved = window.localStorage.getItem('plotbox.previewQuality');
    return saved === 'standard' || saved === 'ultra' ? saved : 'high';
  });
  const zoom = (factor: number, anchor?: { x: number; y: number }) => navigation.zoom(factor, anchor);
  const paperPoint = (clientX: number, clientY: number) => {
    const preview = previewRef.current;
    if (!preview) return undefined;
    const rect = preview.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return undefined;
    return { x: (clientX - rect.left) / rect.width * canvas.widthMm, y: (clientY - rect.top) / rect.height * canvas.heightMm };
  };
  const hitAnnotation = (point?: { x: number; y: number }) => point ? [...annotationHitAreas].reverse().find((area) => point.x >= area.minX && point.x <= area.maxX && point.y >= area.minY && point.y <= area.maxY) : undefined;

  useEffect(() => {
    window.localStorage.setItem('plotbox.previewQuality', quality);
  }, [quality]);

  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return;

    const draw = () => {
      const cssWidth = preview.clientWidth;
      const cssHeight = preview.clientHeight;
      if (!cssWidth || !cssHeight) return;

      const setting = PREVIEW_QUALITY[quality];
      const requestedScale = window.devicePixelRatio * setting.scale * detailZoom;
      const dimensionScale = Math.min(setting.maxDimension / cssWidth, setting.maxDimension / cssHeight);
      const areaScale = Math.sqrt(setting.maxPixels / (cssWidth * cssHeight));
      const backingScale = Math.max(1, Math.min(requestedScale, dimensionScale, areaScale));
      const pixelWidth = Math.max(1, Math.round(cssWidth * backingScale));
      const pixelHeight = Math.max(1, Math.round(cssHeight * backingScale));
      if (preview.width !== pixelWidth) preview.width = pixelWidth;
      if (preview.height !== pixelHeight) preview.height = pixelHeight;

      const context = preview.getContext('2d');
      if (!context) return;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, pixelWidth, pixelHeight);
      const paperColour = canvas.paperColour ?? 'white';
      context.fillStyle = PAPER_COLOURS[paperColour];
      context.fillRect(0, 0, pixelWidth, pixelHeight);

      const scaleX = pixelWidth / canvas.widthMm;
      const scaleY = pixelHeight / canvas.heightMm;
      context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
      context.save();
      context.beginPath();
      context.rect(0, 0, canvas.widthMm, canvas.heightMm);
      context.clip();

      context.strokeStyle = paperColour === 'black' ? '#74777c' : '#6f7477';
      context.lineWidth = 0.35;
      context.setLineDash([2, 2]);
      context.strokeRect(canvas.marginMm, canvas.marginMm, Math.max(0, canvas.widthMm - canvas.marginMm * 2), Math.max(0, canvas.heightMm - canvas.marginMm * 2));
      context.setLineDash([]);
      context.lineCap = 'round';
      context.lineJoin = 'round';

      for (const group of previewGroups) {
        const plotPath = group.paths[0]!.plotPath;
        if (!isPlotPathVisible(plotPath, state)) continue;
        const plotPass = passes.find((pass) => pass.id === plotPath.passId);
        if (!plotPass?.enabled) continue;
        const pen = pens.find((item) => item.id === plotPass.penId);
        if (!pen) continue;
        strokeCache.draw(context, group, { colour: pen.color, widthMm: pen.widthMm, paperColour: PAPER_COLOURS[paperColour], selectedRegion }, pixelWidth, pixelHeight, canvas.widthMm, canvas.heightMm);
      }
      const activeAnnotationId = draggingAnnotationId ?? hoveredAnnotationId;
      if (selectedFace) {
        const { centre, top, width, height } = selectedFace;
        context.strokeStyle = '#23724b';
        context.lineWidth = 0.4;
        context.setLineDash([1.5, 1.5]);
        context.strokeRect(centre - 0.69 * width, top - 0.5, 1.38 * width, height + 1);
        context.setLineDash([]);
      }
      const activeTile = mosaicMenu && mosaicSections?.find(tile => tile.id === mosaicMenu.tileId);
      if (activeTile && activeTile.polygon.length) {
        context.globalAlpha = 1;
        context.strokeStyle = '#23724b';
        context.lineWidth = 0.45;
        context.setLineDash([1.5, 1.5]);
        context.beginPath();
        activeTile.polygon.forEach((point, index) => { if (index) context.lineTo(point.x, point.y); else context.moveTo(point.x, point.y); });
        context.closePath();
        context.stroke();
        context.setLineDash([]);
      }
      const activeArea = annotationHitAreas.find((area) => area.id === activeAnnotationId);
      if (activeArea) {
        context.globalAlpha = 1;
        context.strokeStyle = '#23724b';
        context.lineWidth = 0.35;
        context.setLineDash([1.5, 1.5]);
        context.strokeRect(activeArea.minX, activeArea.minY, activeArea.maxX - activeArea.minX, activeArea.maxY - activeArea.minY);
        context.setLineDash([]);
      }
      context.restore();
    };

    // ResizeObserver often fires immediately after the effect. Coalesce it with
    // the initial paint and rapid colour-picker updates into one frame.
    let frame = 0;
    const scheduleDraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
    scheduleDraw();
    const observer = new ResizeObserver(scheduleDraw);
    observer.observe(preview);
    const restore = () => { strokeCache.dispose(); scheduleDraw(); };
    preview.addEventListener('contextrestored', restore);
    return () => {
      preview.removeEventListener('contextrestored', restore);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [annotationHitAreas, canvas.heightMm, canvas.marginMm, canvas.paperColour, canvas.widthMm, draggingAnnotationId, hoveredAnnotationId, styleKey, visibilityKey, previewGroups, strokeCache, quality, detailZoom, selectedRegion, selectedFace, mosaicMenu, mosaicSections]);

  return <div className={`canvas-stage${faces ? ' face-stage' : fitPaper ? ' fit-paper-stage' : ''}${hoveredAnnotationId ? ' annotation-hover' : ''}${draggingAnnotationId ? ' annotation-dragging' : ''}`} onWheelCapture={(event) => { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); zoom(event.deltaY < 0 ? 1.12 : 0.89, { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 }); }} onPointerMove={(event) => {
    if (drag.current) {
      navigation.set({ ...navigation.current, x: drag.current.vx + event.clientX - drag.current.x, y: drag.current.vy + event.clientY - drag.current.y }, false);
      return;
    }
    const point = paperPoint(event.clientX, event.clientY);
    if (annotationDrag.current && point) {
      const drawableWidth = Math.max(1, canvas.widthMm - canvas.marginMm * 2);
      const drawableHeight = Math.max(1, canvas.heightMm - canvas.marginMm * 2);
      const xPercent = Math.max(0, Math.min(100, (point.x - annotationDrag.current.offsetX - canvas.marginMm) / drawableWidth * 100));
      const yPercent = Math.max(0, Math.min(100, (point.y - annotationDrag.current.offsetY - canvas.marginMm) / drawableHeight * 100));
      const mapAnnotations = (state.mapAnnotations ?? []).map((annotation) => annotation.id === annotationDrag.current!.id ? { ...annotation, xPercent: Math.round(xPercent * 10) / 10, yPercent: Math.round(yPercent * 10) / 10 } : annotation);
      // Rebuild from the unmasked layer geometry while dragging so moving a box
      // restores roads that were hidden at its previous position.
      const titlePaths = state.geometry.paths.filter(path => path.layerId === 'map-title');
      const basePaths = maskPathsBehindMapTitle(maskPathsBehindMapAnnotations(unmaskedMapPaths, mapAnnotations, canvas), titlePaths, state.mapTitle);
      const annotationPaths = generateMapAnnotations(mapAnnotations, canvas).paths;
      updateState({ mapAnnotations, geometry: { ...state.geometry, paths: [...basePaths, ...annotationPaths, ...titlePaths] } });
      return;
    }
    setHoveredAnnotationId(hitAnnotation(point)?.id);
  }} onContextMenu={event => {
    const point = paperPoint(event.clientX, event.clientY);
    const tileId = point && mosaicSections ? hitLinearMosaicTile(mosaicSections, point) : undefined;
    if (tileId === undefined) { setMosaicMenu(undefined); return; }
    event.preventDefault();
    setMosaicMenu({ tileId, x: event.clientX, y: event.clientY, settingsKey });
  }} onPointerUp={(event) => {
    const start = drag.current;
    if ((faces || placeGlyph) && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) {
      const point = paperPoint(event.clientX, event.clientY);
      if (placeGlyph && point) placeGlyph(point);
      const hit = point && faces?.find(tile => Math.abs(point.x - tile.centre) <= tile.width * 0.69
        && point.y >= tile.top && point.y <= tile.top + tile.height);
      if (faces) selectFace(hit === selectedFace ? undefined : hit?.id);
    }
    if (drag.current) navigation.finish(); drag.current = undefined; annotationDrag.current = undefined; setDraggingAnnotationId(undefined); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { navigation.finish(); drag.current = undefined; annotationDrag.current = undefined; setDraggingAnnotationId(undefined); }} onLostPointerCapture={() => { navigation.finish(); drag.current = undefined; annotationDrag.current = undefined; setDraggingAnnotationId(undefined); }} onPointerLeave={(event) => { if (!annotationDrag.current) setHoveredAnnotationId(undefined); if (!event.currentTarget.hasPointerCapture(event.pointerId)) { drag.current = undefined; navigation.finish(); } }} onPointerDown={(event) => {
    if (event.button !== 0) return;
    const point = paperPoint(event.clientX, event.clientY);
    const hit = hitAnnotation(point);
    if (point && hit) {
      const annotation = state.mapAnnotations?.find((item) => item.id === hit.id);
      if (annotation) {
        const anchorX = canvas.marginMm + Math.max(0, canvas.widthMm - canvas.marginMm * 2) * annotation.xPercent / 100;
        const anchorY = canvas.marginMm + Math.max(0, canvas.heightMm - canvas.marginMm * 2) * annotation.yPercent / 100;
        annotationDrag.current = { id: annotation.id, offsetX: point.x - anchorX, offsetY: point.y - anchorY };
        setDraggingAnnotationId(annotation.id);
        setHoveredAnnotationId(annotation.id);
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
    }
    drag.current = { x: event.clientX, y: event.clientY, vx: navigation.current.x, vy: navigation.current.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }}>
    <div className="canvas-toolbar" onPointerDown={(event) => event.stopPropagation()}><button title="Zoom in" onClick={() => zoom(1.2)}><ZoomIn /></button><button title="Zoom out" onClick={() => zoom(0.8)}><ZoomOut /></button><button title="Fit paper" onClick={() => { navigation.set({ zoom: 1, x: 0, y: 0 }); navigation.finish(); }}><Maximize2 /></button><span ref={zoomLabelRef}>{Math.round(viewport.zoom * 100)}%</span><label className="preview-quality"><span>Preview</span><select aria-label="Preview quality" title="Preview quality" value={quality} onChange={(event) => setQuality(event.target.value as PreviewQuality)}>{Object.entries(PREVIEW_QUALITY).map(([value, setting]) => <option value={value} key={value}>{setting.label}</option>)}</select></label></div>
    <canvas ref={previewRef} className={placeGlyph ? 'paper gs-placing' : 'paper'} width={Math.max(1, Math.round(canvas.widthMm * 4))} height={Math.max(1, Math.round(canvas.heightMm * 4))} style={{ width: fitPaper ? `min(90cqw, ${90 * canvas.widthMm / canvas.heightMm}cqh)` : undefined, aspectRatio: `${canvas.widthMm}/${canvas.heightMm}`, transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` }} aria-label="Plot preview" />
    {mosaicMenu && <MosaicPassMenu tileId={mosaicMenu.tileId} x={mosaicMenu.x} y={mosaicMenu.y} passes={mosaicPasses} pens={pens} selectedPassId={linearMosaicOverrides(state.algorithmSettings)[mosaicMenu.tileId]?.passId} automaticPassId={mosaicAutomaticPass} automatic={['alternating', 'random'].includes(String(state.algorithmSettings.mosaicPenMode))} onClose={() => setMosaicMenu(undefined)} onAssign={passId => {
      const overrides = linearMosaicOverrides(state.algorithmSettings);
      const next = { ...overrides[mosaicMenu.tileId] };
      if (passId) next.passId = passId; else delete next.passId;
      if (Object.keys(next).length) overrides[mosaicMenu.tileId] = next; else delete overrides[mosaicMenu.tileId];
      updateState({ algorithmSettings: { ...state.algorithmSettings, mosaicOverrides: JSON.stringify(overrides) } });
      setMosaicMenu(undefined);
    }} />}
    {state.algorithmId.startsWith('isometric.') && <IsometricCanvasEditor state={state} updateState={updateState} paperRef={previewRef} />}
  </div>;
}

function GCodeDrawer({ outputGeometry, projectName, state, updateState, onOpenControl, onClose }: { outputGeometry: PlotGeometry; projectName: string; state: ProjectState; updateState: (update: Partial<ProjectState>) => void; onOpenControl: () => void; onClose: () => void }) {
  const [split, setSplit] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [documents, setDocuments] = useState<GCodeDocument[]>([]);
  const [generation, setGeneration] = useState<RenderStatus>({ active: true, value: 0, message: 'Preparing G-code' });
  const [retry, setRetry] = useState(0);
  const [remoteFiles, setRemoteFiles] = useState<Record<string, { path?: string; action?: 'uploading' | 'running'; message?: string; error?: boolean }>>({});
  const workerRef = useRef<Worker | null>(null);
  const jobRef = useRef(0);
  const visibleLayerIds = [
    ...state.layers.filter((layer) => layer.visible).map((layer) => layer.id),
    ...(state.mapAnnotations ?? []).filter((annotation) => annotation.visible).map((annotation) => `annotation:${annotation.id}`),
    'map-title',
    BORDER_LAYER_ID,
  ];
  const visibleLayerKey = visibleLayerIds.join(',');
  const card = greetingCardLayout(state.canvas);
  const sheet = card ?? state.canvas;
  const visiblePathCount = outputGeometry.paths.reduce((count, path) => count + (visibleLayerIds.includes(path.layerId) ? 1 : 0), 0);
  const hasBlade = state.passes.some((pass) => pass.enabled && state.pens.find((pen) => pen.id === pass.penId)?.mediaType === 'blade');

  useEffect(() => {
    workerRef.current?.terminate();
    const worker = new Worker(new URL('../workers/gcode.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const jobId = ++jobRef.current;
    setDocuments([]);
    // Generated content may change while retaining the same filename. Require a
    // fresh upload before Run can be used so the UI never starts stale SD data.
    setRemoteFiles({});
    setGeneration({ active: true, value: 0, message: 'Starting G-code generation' });
    worker.onmessage = (event: MessageEvent<{ type: string; jobId: number; value?: number; message?: string; documents?: GCodeDocument[] }>) => {
      if (event.data.jobId !== jobRef.current) return;
      if (event.data.type === 'progress') setGeneration({ active: true, value: event.data.value ?? 0, message: event.data.message ?? 'Generating G-code' });
      if (event.data.type === 'complete') {
        setDocuments(event.data.documents ?? []);
        setGeneration({ active: false, value: 1, message: 'G-code ready' });
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }
      if (event.data.type === 'error') {
        setGeneration({ active: false, value: 0, message: '', error: event.data.message ?? 'G-code generation failed.' });
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }
    };
    worker.onerror = () => {
      if (jobId !== jobRef.current) return;
      setGeneration({ active: false, value: 0, message: '', error: 'The G-code worker stopped unexpectedly. You can try again.' });
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    worker.postMessage({ jobId, projectName, geometry: outputGeometry, passes: state.passes, pens: state.pens, settings: state.gcode, page: state.canvas, split, visibleLayerIds });
    return () => { jobRef.current += 1; worker.terminate(); if (workerRef.current === worker) workerRef.current = null; };
  }, [projectName, outputGeometry, state.passes, state.pens, state.gcode, state.canvas, split, visibleLayerKey, retry]);

  const cancel = () => {
    jobRef.current += 1;
    workerRef.current?.terminate();
    workerRef.current = null;
    setGeneration({ active: false, value: 0, message: 'Generation cancelled' });
  };
  const download = (document: GCodeDocument) => {
    const url = URL.createObjectURL(new Blob([document.content], { type: 'text/plain' }));
    const anchor = window.document.createElement('a'); anchor.href = url; anchor.download = document.filename; anchor.click(); URL.revokeObjectURL(url);
  };
  const fluidNC = loadFluidNCSettings();
  const upload = async (document: GCodeDocument) => {
    if (!fluidNC) return;
    setRemoteFiles((current) => ({ ...current, [document.filename]: { action: 'uploading', message: 'Uploading to SD…' } }));
    try {
      const result = await api.uploadFluidNCFile({ address: fluidNC.websocketUrl, projectName, filename: document.filename, content: document.content });
      setRemoteFiles((current) => ({ ...current, [document.filename]: { path: result.path, message: `On SD at ${result.path}` } }));
    } catch (error) {
      setRemoteFiles((current) => ({ ...current, [document.filename]: { error: true, message: error instanceof Error ? error.message : 'Upload failed' } }));
    }
  };
  const run = async (document: GCodeDocument) => {
    if (!fluidNC) return;
    const remote = remoteFiles[document.filename];
    if (!remote?.path) return;
    setRemoteFiles((current) => ({ ...current, [document.filename]: { ...remote, action: 'running', message: 'Sending run command…' } }));
    try {
      await api.runFluidNCFile({ address: fluidNC.websocketUrl, path: remote.path });
      setRemoteFiles((current) => ({ ...current, [document.filename]: { path: remote.path, message: 'Run command sent to plotter' } }));
    } catch (error) {
      setRemoteFiles((current) => ({ ...current, [document.filename]: { path: remote.path, error: true, message: error instanceof Error ? error.message : 'Run command failed' } }));
    }
  };
  return <div className="drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><aside className="drawer">
    <div className="modal-head"><div><p className="eyebrow">MACHINE OUTPUT</p><h2>G-code export</h2></div><div className="drawer-head-actions"><button className="button quiet" onClick={onOpenControl}><Cable size={15} /> Plotter control</button><button className="icon-button" onClick={onClose} aria-label="Close G-code export"><X /></button></div></div>
    <div className="drawer-content">
      <label>Coordinate origin<select value={state.gcode.origin} onChange={(event) => updateState({ gcode: { ...state.gcode, origin: event.target.value as 'top-left' | 'bottom-left' } })}><option value="bottom-left">Bottom-left</option><option value="top-left">Top-left</option></select></label>
      <label className="check-field"><input type="checkbox" checked={state.gcode.flipHorizontal ?? false} onChange={(event) => updateState({ gcode: { ...state.gcode, flipHorizontal: event.target.checked } })} /> Flip horizontally</label>
      <label className="check-field"><input type="checkbox" checked={state.gcode.flipVertical ?? false} onChange={(event) => updateState({ gcode: { ...state.gcode, flipVertical: event.target.checked } })} /> Flip vertically</label>
      <label>{card ? 'Sheet rotation' : 'Artwork rotation'}<select value={state.gcode.rotation ?? 0} onChange={event => updateState({ gcode: { ...state.gcode, rotation: Number(event.target.value) as 0 | 90 | 270 } })}>
        <option value={0}>None</option>
        <option value={90}>90° clockwise</option>
        <option value={270}>90° counterclockwise</option>
      </select></label>
      {(card || !!state.gcode.rotation) && <small>Output sheet {state.gcode.rotation ? sheet.heightMm : sheet.widthMm} × {state.gcode.rotation ? sheet.widthMm : sheet.heightMm} mm</small>}
      <label className="check-field"><input type="checkbox" checked={state.gcode.deoverlap ?? false} onChange={event => updateState({ gcode: { ...state.gcode, deoverlap: event.target.checked } })} /> Remove overlaps within each pen pass</label>
      {state.gcode.deoverlap && <label>Overlap tolerance (mm)
        <NumberInput min="0.01" max="2" step="0.01" value={state.gcode.deoverlapToleranceMm ?? 0.1}
          onValueChange={nextValue => updateState({ gcode: { ...state.gcode, deoverlapToleranceMm: nextValue } })} />
        <small>Trims parallel strokes within this distance. Applies to pens only.</small>
      </label>}
      <div className="field-row"><label>Travel feed<NumberInput value={state.gcode.travelFeed} onValueChange={nextValue => updateState({ gcode: { ...state.gcode, travelFeed: nextValue } })} /></label><label>Join gap (mm)<NumberInput min="0" step="0.01" value={state.gcode.pathJoinTolerance ?? 0.15} onValueChange={nextValue => updateState({ gcode: { ...state.gcode, pathJoinTolerance: Math.max(0, nextValue) } })} /></label></div>
      <div className="field-row"><label>Park X<NumberInput value={state.gcode.parkX} onValueChange={nextValue => updateState({ gcode: { ...state.gcode, parkX: nextValue } })} /></label><label>Park Y<NumberInput value={state.gcode.parkY} onValueChange={nextValue => updateState({ gcode: { ...state.gcode, parkY: nextValue } })} /></label></div>
      <label className="check-field"><input type="checkbox" checked={state.gcode.pauseBetweenPasses} onChange={(event) => updateState({ gcode: { ...state.gcode, pauseBetweenPasses: event.target.checked } })} /> Pause between tool passes</label>
      <label className="check-field"><input type="checkbox" checked={state.gcode.includeComments} onChange={(event) => updateState({ gcode: { ...state.gcode, includeComments: event.target.checked } })} /> Include comments</label>
      {hasBlade && <div className="notice">Straight-blade direction changes always park and run the pause command, even when pass pauses are disabled. Keep comments enabled to see the requested angle.</div>}
      {state.passes.some((pass) => pass.enabled && state.pens.find((pen) => pen.id === pass.penId)?.mediaType === 'rotary') && <div className="notice">Rotary passes lift before travel. Manual power inserts pauses to switch the tool on and off; controller power emits M3/M5. Check the generated file and test Z zero, clearance and spindle wiring on scrap before machining.</div>}
      <div className="segmented"><button className={!split ? 'active' : ''} onClick={() => setSplit(false)}>Combined file</button><button className={split ? 'active' : ''} onClick={() => setSplit(true)}>One per pass</button></div>
      {generation.active && <RenderProgress title="Export G-code" stage={generation.message} value={generation.value} stop={cancel} />}
      {generation.error && <div className="notice error" role="alert">{generation.error}</div>}
      <div className="export-summary"><strong>{visiblePathCount.toLocaleString()} paths</strong><span>{documents.length ? `${documents.length} file${documents.length === 1 ? '' : 's'} · ` : ''}always tool-up and park after each pass</span></div>
      {!fluidNC && <div className="notice error">Configure a FluidNC instance from the projects page to upload and run files.</div>}
    </div>
    <div className="drawer-actions">
      {generation.active && <button className="button quiet" onClick={cancel}>Cancel</button>}
      {!generation.active && generation.value !== 1 && <button className="button primary" onClick={() => setRetry((value) => value + 1)}><RefreshCw size={16} /> Generate again</button>}
      {documents.map((document) => {
        const remote = remoteFiles[document.filename];
        return <div className="plotter-file-actions" key={document.filename}>
          <strong title={document.filename}>{document.filename}</strong>
          {remote?.message && <small className={remote.error ? 'failed' : ''}>{remote.message}</small>}
          <div>
            <button className="button quiet" onClick={() => download(document)}><Download size={15} /> Download</button>
            <button className="button primary" disabled={!fluidNC || Boolean(remote?.action)} onClick={() => void upload(document)}><Upload size={15} /> {remote?.action === 'uploading' ? 'Uploading…' : remote?.path ? 'Upload again' : 'Upload to SD'}</button>
            <button className="button secondary" disabled={!fluidNC || !remote?.path || Boolean(remote.action)} onClick={() => void run(document)}><Play size={15} /> {remote?.action === 'running' ? 'Starting…' : 'Run'}</button>
          </div>
        </div>;
      })}
    </div>
    <section className="gcode-console">
      <button className="gcode-console-toggle" type="button" aria-expanded={consoleOpen} aria-controls="gcode-console-output" onClick={() => setConsoleOpen((open) => !open)}><span><Terminal size={14} /> Console</span>{consoleOpen ? <ChevronDown size={15} /> : <ChevronUp size={15} />}</button>
      {consoleOpen && <pre id="gcode-console-output" className="gcode-preview">{documents[0]?.content.slice(0, 6000) || (generation.error ? `; ${generation.error}` : generation.active ? '; Building preview…' : '; Generation was cancelled')}</pre>}
    </section>
  </aside></div>;
}
