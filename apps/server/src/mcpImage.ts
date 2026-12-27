import sharp from 'sharp';
import { PAPER_COLOURS, defaultPen, makeId, type ColourTreatment, type ProjectState } from '@plotter/core';
import { applyPlotBorder, handDrawnGeometry } from '@plotter/geometry';
import { generateColourSeparation, separateColours } from '@plotter/algorithms/colourSeparation';

type Mapping = {
  colourId: string; passId?: string; enabled?: boolean; fill?: 'solid' | 'hatch' | 'crosshatch' | 'outline';
  angle?: number; spacingMm?: number; outline?: boolean;
};
export type TraceInput = Partial<NonNullable<ProjectState['mcpTrace']>> & {
  file?: { download_url: string; file_id: string; file_name?: string };
  imageBase64?: string; penWidthMm?: number; mappings?: Mapping[];
  replaceArtwork?: boolean; paletteOnly?: boolean;
};

const maxBytes = 12 * 1024 * 1024;
async function attachment(link: string) {
  const url = URL.parse(link);
  if (!url || url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/(^|\.)(oaiusercontent\.com|openai\.com|chatgpt\.com)$/.test(url.hostname)) {
    throw new Error('Use a ChatGPT attachment, imageBase64, or load the reference in Plotbox.');
  }
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error('Attachment unavailable. Attach it again or load it in Plotbox.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value: chunk } = await reader.read();
    if (done) break;
    size += chunk.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error('Image exceeds 12 MiB.');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function decode(state: ProjectState, args: TraceInput) {
  if (args.file && args.imageBase64) throw new Error('Supply one image source.');
  const input = args.imageBase64 ?? state.sourceImage;
  const bytes = args.file ? await attachment(args.file.download_url)
    : Buffer.from(input?.replace(/^data:image\/(?:png|jpeg|webp);base64,/i, '') ?? '', 'base64');
  if (!bytes.length || bytes.length > maxBytes) throw new Error('Supply a PNG, JPEG or WebP up to 12 MiB.');
  if (!(bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' || bytes.subarray(0, 3).toString('hex') === 'ffd8ff' ||
    (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'))) throw new Error('Expected PNG, JPEG or WebP.');
  const image = sharp(bytes, { limitInputPixels: 32000000 }).rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').ensureAlpha();
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  if (args.file || args.imageBase64) {
    const type = bytes[0] === 0xff ? 'jpeg' : bytes[0] === 0x89 ? 'png' : 'webp';
    state.sourceImage = 'data:image/' + type + ';base64,' + bytes.toString('base64');
    state.sourceName = args.file?.file_name ?? 'Reference.' + type;
  }
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}

export const isTrace = (id: string) => id.startsWith('trace-');

export async function traceImage(state: ProjectState, args: TraceInput) {
  const image = await decode(state, args);
  const old = state.mcpTrace;
  const {
    colourCount = old?.colourCount ?? 8, minRegionPixels = old?.minRegionPixels ?? 8,
    paperTolerance = old?.paperTolerance ?? 30, fit = old?.fit ?? 'contain',
  } = args;
  const paper = PAPER_COLOURS[state.canvas.paperColour ?? 'white'];
  const rgb = [1, 3, 5].map(i => parseInt(paper.slice(i, i + 2), 16));
  // Treat matching pixels as negative space before allocating the ink palette.
  if (paperTolerance > 0) {
    for (let i = 0; i < image.data.length; i += 4) {
      if (rgb.every((value, c) => Math.abs(image.data[i + c]! - value) <= paperTolerance)) image.data[i + 3] = 0;
    }
  }
  const separated = separateColours(image, { colourCount, minRegionPixels, skipPaper: false });
  const palette = separated.palette.filter(entry => entry.pixels > 0);
  if (!palette.length) throw new Error('No printable regions. Reduce paperTolerance or minRegionPixels.');
  if (separated.regions.length > 20000) throw new Error('Too many regions. Increase minRegionPixels.');
  const summary = { width: image.width, height: image.height, regionCount: separated.regions.length };
  if (args.paletteOnly) {
    if (args.replaceArtwork || args.mappings || args.penWidthMm) throw new Error('Set mappings and pen width when tracing the image.');
    if (args.file || args.imageBase64) state.mcpTrace = undefined;
    return { ...summary, detectedPalette: palette, settings: { colourCount, minRegionPixels, paperTolerance, fit } };
  }
  const overrides = new Map(args.mappings?.map(mapping => [mapping.colourId, mapping]));
  if (overrides.size !== (args.mappings?.length ?? 0) || [...overrides.keys()].some(id => !palette.some(item => item.id === id)))
    throw new Error('Unknown or duplicate colour ID. Use the palette returned by trace_image.');
  const { passes, pens, geometry } = state;
  const colours: Record<string, Partial<ColourTreatment>> = {};
  const pristine = !geometry.paths.length && passes.length === 2 && passes.every((p, i) =>
    p.id === 'pass-' + (i + 1) && p.name === 'Pass ' + (i + 1) && p.enabled && !p.separatePenId &&
    pens.find(pen => pen.id === p.penId)?.color === (i ? '#2762d7' : '#15171a'));
  const newSource = !!(args.file || args.imageBase64 || !old);
  for (const [i, entry] of palette.entries()) {
    const edit = overrides.get(entry.id);
    const prior = state.colourSeparation?.colours[entry.id];
    const settings = newSource ? undefined : prior;
    const requested = edit?.passId ?? prior?.passId;
    let pass = passes.find(p => p.id === requested);
    if (edit?.passId && !pass) throw new Error('Unknown target pass.');
    if (!pass && pristine && !overrides.size && i < 2) {
      pass = passes[i]!;
      const pen = pens.find(p => p.id === pass!.penId)!;
      pen.color = entry.colour;
      pass.name = pen.name = 'Ink ' + (i + 1);
    }
    if (!pass) {
      if (passes.length >= 128) throw new Error('Maximum 128 passes per project.');
      const pen = defaultPen(makeId('pen'), 'Ink ' + (i + 1), entry.colour);
      pens.push(pen);
      pass = { id: makeId('pass'), penId: pen.id, name: pen.name, enabled: true };
      passes.push(pass);
    }
    const pen = pens.find(p => p.id === pass!.penId);
    if (!pen || (pen.mediaType ?? 'pen') !== 'pen') throw new Error('Map image colours to pen passes.');
    if (args.penWidthMm !== undefined) pen.widthMm = args.penWidthMm;
    colours[entry.id] = {
      passId: pass.id, enabled: edit?.enabled ?? settings?.enabled ?? true,
      fill: edit?.fill ?? settings?.fill ?? 'solid', spacing: edit?.spacingMm ?? settings?.spacing ?? 1.2,
      angle: edit?.angle ?? settings?.angle ?? 0, outline: edit?.outline ?? settings?.outline ?? false,
    };
  }
  const treatments = { colours, regions: {} };
  const paths = args.replaceArtwork ? [] : geometry.paths.filter(path => !isTrace(path.shapeId ?? ''));
  const result = generateColourSeparation(image, state.canvas, { ...state.rasterPlacement, fit }, {}, treatments,
    passes, pens, { separated, generator: 'mcp', pathLimit: 50000 - paths.length, retainFineDetail: true });
  if (!result.paths.length) throw new Error('No strokes fit. Reduce width or spacing, or enable a colour.');
  for (const path of result.paths) {
    path.shapeId = 'trace-' + path.channel!.split('-')[1];
    path.id = 'trace-' + path.id;
    paths.push(path);
  }
  if (args.replaceArtwork) {
    state.mcpShapes = {};
    state.mcpScene = undefined;
  }
  state.geometry = { ...result, paths };
  state.mcpTrace = { colourCount, minRegionPixels, paperTolerance, fit };
  state.colourSeparation = treatments;
  return summary;
}

export async function preview(state: ProjectState) {
  const { canvas, passes, pens, geometry, border, gcode } = state;
  const enabled = new Set(passes.filter(p => p.enabled).map(p => p.id));
  const penPasses = new Set(passes.filter(p => (pens.find(item => item.id === p.penId)?.mediaType ?? 'pen') === 'pen').map(p => p.id));
  const artwork = applyPlotBorder(handDrawnGeometry(geometry, canvas, gcode.handDrawn, penPasses), canvas, border);
  const scale = 1400 / Math.max(canvas.widthMm, canvas.heightMm);
  const svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.max(1, Math.round(canvas.widthMm * scale)) +
    '" height="' + Math.max(1, Math.round(canvas.heightMm * scale)) + '" viewBox="0 0 ' + Number(canvas.widthMm) + ' ' + Number(canvas.heightMm) + '">',
    '<rect width="100%" height="100%" fill="' + PAPER_COLOURS[canvas.paperColour ?? 'white'] + '"/>'];
  for (const pass of passes) {
    const pen = pens.find(item => item.id === pass.penId);
    if (!enabled.has(pass.id) || !pen || !/^#[a-f0-9]{6}$/i.test(pen.color)) continue;
    const strokes = artwork.paths.filter(path => path.passId === pass.id);
    for (let i = 0; i < strokes.length; i += 500) {
      const d = strokes.slice(i, i + 500).map(path => 'M' + path.points.map(p =>
        Number(p.x).toFixed(3) + ' ' + Number(p.y).toFixed(3)).join('L') + (path.closed ? 'Z' : '')).join('');
      svg.push('<path fill="none" stroke-linecap="round" stroke-linejoin="round" stroke="' + pen.color +
        '" stroke-width="' + Number(pen.widthMm) + '" d="' + d + '"/>');
    }
  }
  const png = await sharp(Buffer.from(svg.join('') + '</svg>')).png().toBuffer();
  return { type: 'image', mimeType: 'image/png', data: png.toString('base64') };
}
