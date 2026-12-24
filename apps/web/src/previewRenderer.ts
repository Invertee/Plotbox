import type { PlotPath } from '@plotter/core';

export type PreviewPath = { plotPath: PlotPath; chunks: Path2D[] };
export type PreviewGroup = { passId: string; layerId: string; paths: PreviewPath[]; background: boolean; bounds: { minX: number; minY: number; maxX: number; maxY: number } };

/** Only combine adjacent paths: changing pass order would change overlapping ink. */
export function groupPreviewPaths(paths: PreviewPath[]): PreviewGroup[] {
  const groups: PreviewGroup[] = [];
  for (const path of paths) {
    const { passId, layerId, channel } = path.plotPath;
    const background = channel === 'annotation-background';
    const last = groups[groups.length - 1];
    let group = last;
    if (group && !background && !group.background && group.passId === passId && group.layerId === layerId) group.paths.push(path);
    else {
      group = { passId, layerId, paths: [path], background, bounds: { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity } };
      groups.push(group);
    }
    for (const point of path.plotPath.points) {
      group.bounds.minX = Math.min(group.bounds.minX, point.x);
      group.bounds.minY = Math.min(group.bounds.minY, point.y);
      group.bounds.maxX = Math.max(group.bounds.maxX, point.x);
      group.bounds.maxY = Math.max(group.bounds.maxY, point.y);
    }
  }
  return groups;
}

type StrokeStyle = { colour: string; widthMm: number; paperColour: string; selectedRegion?: string };
type Mask = { canvas: HTMLCanvasElement; widthMm: number; colour: string; x: number; y: number };

/** Cache stroke coverage independently of ink colour, with a fixed memory budget. */
export class PreviewStrokeCache {
  private masks = new Map<PreviewGroup, Mask>();
  private pixels = 0;
  private sizeKey = '';

  constructor(private maxPixels = 24_000_000, private createCanvas = () => document.createElement('canvas')) {}

  private clear() {
    for (const mask of this.masks.values()) { mask.canvas.width = 0; mask.canvas.height = 0; }
    this.masks.clear();
    this.pixels = 0;
  }

  dispose() { this.clear(); }

  draw(context: CanvasRenderingContext2D, group: PreviewGroup, style: StrokeStyle, pixelWidth: number, pixelHeight: number, pageWidth: number, pageHeight: number) {
    const sizeKey = `${pixelWidth},${pixelHeight},${pageWidth},${pageHeight}`;
    if (sizeKey !== this.sizeKey) { this.clear(); this.sizeKey = sizeKey; }
    const lineWidth = Math.max(0.01, style.widthMm);
    const scaleX = pixelWidth / pageWidth; const scaleY = pixelHeight / pageHeight;
    // Cropped coverage makes hundreds of small mosaic sections affordable,
    // instead of allocating a full-sheet bitmap for every adjacent pass run.
    const left = Math.max(0, Math.floor((group.bounds.minX - lineWidth / 2) * scaleX - 2));
    const top = Math.max(0, Math.floor((group.bounds.minY - lineWidth / 2) * scaleY - 2));
    const right = Math.min(pixelWidth, Math.ceil((group.bounds.maxX + lineWidth / 2) * scaleX + 2));
    const bottom = Math.min(pixelHeight, Math.ceil((group.bounds.maxY + lineWidth / 2) * scaleY + 2));
    const maskWidth = Math.max(0, right - left); const maskHeight = Math.max(0, bottom - top);
    if (!maskWidth || !maskHeight) return;
    let mask = this.masks.get(group);
    if (mask && mask.widthMm !== lineWidth) {
      this.pixels -= mask.canvas.width * mask.canvas.height;
      mask.canvas.width = 0;
      mask.canvas.height = 0;
      this.masks.delete(group);
      mask = undefined;
    }

    // Paper knockouts and per-region fading require the original per-path
    // compositing. Fall back to vectors if bitmap coverage exceeds the budget.
    const opaqueInk = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(style.colour);
    if (!opaqueInk || group.background || style.selectedRegion || (!mask && (this.masks.size >= 512 || this.pixels + maskWidth * maskHeight > this.maxPixels))) {
      this.stroke(context, group, style);
      return;
    }
    if (!mask) {
      const canvas = this.createCanvas();
      canvas.width = maskWidth;
      canvas.height = maskHeight;
      // Many thousands of tiny strokes in several high-resolution ink masks
      // can exhaust the GPU command buffer. Rasterise dense masks on the CPU.
      const coverage = canvas.getContext('2d', { willReadFrequently: group.paths.length >= 1000 });
      if (!coverage) { this.stroke(context, group, style); return; }
      coverage.setTransform(scaleX, 0, 0, scaleY, -left, -top);
      coverage.lineCap = 'round';
      coverage.lineJoin = 'round';
      this.stroke(coverage, group, { ...style, colour: '#000000' });
      mask = { canvas, widthMm: lineWidth, colour: '#000000', x: left, y: top };
      this.masks.set(group, mask);
      this.pixels += maskWidth * maskHeight;
    }
    if (mask.colour !== style.colour) {
      const coverage = mask.canvas.getContext('2d')!;
      coverage.save();
      coverage.setTransform(1, 0, 0, 1, 0, 0);
      coverage.globalCompositeOperation = 'source-in';
      coverage.fillStyle = style.colour;
      coverage.fillRect(0, 0, mask.canvas.width, mask.canvas.height);
      coverage.restore();
      mask.colour = style.colour;
    }
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalAlpha = 1;
    context.drawImage(mask.canvas, mask.x, mask.y);
    context.restore();
  }

  private stroke(context: CanvasRenderingContext2D, group: PreviewGroup, style: StrokeStyle) {
    context.strokeStyle = style.colour;
    context.lineWidth = Math.max(0.01, style.widthMm);
    for (const { plotPath, chunks } of group.paths) {
      context.globalAlpha = style.selectedRegion && plotPath.channel !== style.selectedRegion ? 0.12 : 1;
      for (const chunk of chunks) {
        if (group.background) {
          context.save();
          context.globalAlpha = 1;
          context.fillStyle = style.paperColour;
          context.fill(chunk);
          context.restore();
        }
        context.stroke(chunk);
      }
    }
  }
}
