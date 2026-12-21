import { describe, expect, it, vi } from 'vitest';
import { groupPreviewPaths, PreviewStrokeCache, type PreviewPath } from '../apps/web/src/previewRenderer';

function path(passId = 'a', layerId = 'layer-1', channel?: string): PreviewPath {
  return { plotPath: { id: `${passId}-${channel}`, passId, layerId, channel, points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }, chunks: [{} as Path2D] };
}

function context() {
  return { setTransform: vi.fn(), save: vi.fn(), restore: vi.fn(), stroke: vi.fn(), fill: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
}

function fixture(maxPixels = 100_000) {
  const destination = context();
  const masks: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }[] = [];
  const cache = new PreviewStrokeCache(maxPixels, () => {
    const coverage = context();
    const canvas = { width: 0, height: 0, getContext: () => coverage } as unknown as HTMLCanvasElement;
    masks.push({ canvas, context: coverage });
    return canvas;
  });
  const style = { colour: '#ff0000', widthMm: 0.3, paperColour: '#ffffff' };
  return { destination, masks, style, draw: (group: ReturnType<typeof groupPreviewPaths>[number], overrides = {}, width = 100) => cache.draw(destination, group, { ...style, ...overrides }, width, 100, 20, 20) };
}

describe('cached preview strokes', () => {
  it('recolours a dense pass without stroking its paths again', () => {
    const group = groupPreviewPaths(Array.from({ length: 10_000 }, () => path()))[0]!;
    const f = fixture();
    f.draw(group);
    f.draw(group, { colour: '#0000ff' });
    f.draw(group, { colour: '#00ff00' });
    expect(f.masks).toHaveLength(1);
    expect(f.masks[0]!.context.stroke).toHaveBeenCalledTimes(10_000);
    expect(f.masks[0]!.context.fillRect).toHaveBeenCalledTimes(3);
    expect(f.masks[0]!.context.globalCompositeOperation).toBe('source-in');
    expect(f.destination.stroke).not.toHaveBeenCalled();
    expect(f.destination.drawImage).toHaveBeenCalledTimes(3);
  });

  it('keeps interleaved passes, layer visibility and paper knockouts in drawing order', () => {
    const paths = [path('a'), path('a'), path('b'), path('a'), path('a', 'layer-2'), path('a', 'layer-2', 'annotation-background'), path('a', 'layer-2')];
    const groups = groupPreviewPaths(paths);
    expect(groups.map(group => group.paths.length)).toEqual([2, 1, 1, 1, 1, 1]);
    expect(groups.flatMap(group => group.paths)).toEqual(paths);
    const f = fixture();
    groups.forEach(group => f.draw(group));
    expect(f.masks).toHaveLength(5);
    expect(f.destination.fill).toHaveBeenCalledOnce();
    expect(f.destination.stroke).toHaveBeenCalledOnce();
  });

  it('invalidates only the changed pass for a width edit and all masks on resize', () => {
    const [a, b] = groupPreviewPaths([path('a'), path('b')]);
    const f = fixture();
    f.draw(a!); f.draw(b!);
    const oldA = f.masks[0]!.canvas;
    f.draw(a!, { widthMm: 2 }); f.draw(b!);
    expect(f.masks).toHaveLength(3);
    expect(oldA.width).toBe(0);
    expect(f.masks[1]!.context.stroke).toHaveBeenCalledOnce();
    f.draw(a!, {}, 200);
    expect(f.masks).toHaveLength(4);
    expect(f.masks[1]!.canvas.width).toBe(0);
    expect(f.masks[2]!.canvas.width).toBe(0);
  });

  it('bounds bitmap memory and uses the vector path for remaining passes', () => {
    const [a, b] = groupPreviewPaths([path('a'), path('b')]);
    const f = fixture(3_000);
    f.draw(a!); f.draw(b!); f.draw(a!, { colour: '#123456' }); f.draw(b!);
    expect(f.masks).toHaveLength(1);
    expect(f.destination.stroke).toHaveBeenCalledTimes(2);
    expect(f.destination.drawImage).toHaveBeenCalledTimes(2);
  });

  it('crops small sections so interleaved mosaic passes fit in the cache', () => {
    const paths = Array.from({ length: 100 }, (_, index) => {
      const result = path(index % 2 ? 'a' : 'b');
      result.plotPath.points = [{ x: 5, y: 5 }, { x: 5.5, y: 5.5 }];
      return result;
    });
    const groups = groupPreviewPaths(paths);
    const f = fixture(10_000);
    groups.forEach(group => f.draw(group));
    expect(f.masks).toHaveLength(100);
    expect(f.masks.reduce((sum, mask) => sum + mask.canvas.width * mask.canvas.height, 0)).toBeLessThan(10_000);
    expect(f.destination.stroke).not.toHaveBeenCalled();
    expect(f.destination.drawImage).toHaveBeenCalledWith(f.masks[0]!.canvas, 22, 22);
  });

  it('preserves per-piece fading without destroying cached full-opacity strokes', () => {
    const group = groupPreviewPaths([path('a', 'layer-1', 'region-1'), path('a', 'layer-1', 'region-2')])[0]!;
    const f = fixture();
    f.draw(group); f.draw(group, { selectedRegion: 'region-1' }); f.draw(group);
    expect(f.destination.stroke).toHaveBeenCalledTimes(2);
    expect(f.destination.globalAlpha).toBe(1);
    expect(f.masks).toHaveLength(1);
    expect(f.masks[0]!.context.stroke).toHaveBeenCalledTimes(2);
  });

  it('limits canvas count even for thousands of tiny alternating strokes', () => {
    const paths = Array.from({ length: 1000 }, (_, index) => {
      const result = path(index % 2 ? 'a' : 'b');
      result.plotPath.points = [{ x: 5, y: 5 }, { x: 5.1, y: 5.1 }];
      return result;
    });
    const f = fixture();
    groupPreviewPaths(paths).forEach(group => f.draw(group));
    expect(f.masks).toHaveLength(512);
    expect(f.destination.stroke).toHaveBeenCalledTimes(488);
  });

  it('retains per-stroke blending for translucent or other imported CSS colours', () => {
    const group = groupPreviewPaths([path(), path()])[0]!;
    const f = fixture();
    f.draw(group, { colour: 'rgba(255, 0, 0, 0.5)' });
    expect(f.masks).toHaveLength(0);
    expect(f.destination.stroke).toHaveBeenCalledTimes(2);
  });
});
