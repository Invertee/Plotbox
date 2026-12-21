import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewDetailZoom, ViewportNavigation } from '../apps/web/src/viewportNavigation';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', vi.fn(callback => setTimeout(() => callback(0), 16)));
  vi.stubGlobal('cancelAnimationFrame', vi.fn(id => clearTimeout(id)));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function fixture() {
  const paint = vi.fn(); const commit = vi.fn();
  const navigation = new ViewportNavigation({ zoom: 1, x: 0, y: 0 }, paint, commit);
  return { navigation, paint, commit };
}

describe('canvas navigation', () => {
  it('coalesces hundreds of pointer events into one frame without updating the editor', () => {
    const { navigation, paint, commit } = fixture();
    for (let x = 0; x < 500; x++) navigation.set({ zoom: 1, x, y: -x }, false);
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(16);
    expect(paint).toHaveBeenCalledExactlyOnceWith({ zoom: 1, x: 499, y: -499 });
    vi.advanceTimersByTime(1000);
    expect(commit).not.toHaveBeenCalled();
    navigation.finish(); navigation.finish();
    expect(commit).toHaveBeenCalledExactlyOnceWith({ zoom: 1, x: 499, y: -499 });
  });

  it('accumulates wheel events and commits only after zooming stops', () => {
    const { navigation, commit } = fixture();
    navigation.zoom(1.2);
    vi.advanceTimersByTime(180);
    navigation.zoom(1.2);
    vi.advanceTimersByTime(180);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40);
    expect(commit).toHaveBeenCalledOnce();
    expect(navigation.current.zoom).toBeCloseTo(1.44);
  });

  it('keeps the point under the cursor fixed while clamping zoom', () => {
    const { navigation } = fixture();
    navigation.sync({ zoom: 2, x: 30, y: -20 });
    const anchor = { x: 150, y: 90 };
    const original = { x: (anchor.x - 30) / 2, y: (anchor.y + 20) / 2 };
    for (const factor of [1.12, 1.12, 100, 0.001]) {
      navigation.zoom(factor, anchor);
      const view = navigation.current;
      expect((anchor.x - view.x) / view.zoom).toBeCloseTo(original.x);
      expect((anchor.y - view.y) / view.zoom).toBeCloseTo(original.y);
      expect(view.zoom).toBeGreaterThanOrEqual(0.2);
      expect(view.zoom).toBeLessThanOrEqual(8);
    }
  });

  it('cancels pending gestures when an external viewport is restored', () => {
    const { navigation, paint, commit } = fixture();
    navigation.zoom(2);
    const restored = { zoom: 1, x: 50, y: 40 };
    navigation.sync(restored);
    vi.runAllTimers();
    expect(paint).toHaveBeenCalledExactlyOnceWith(restored);
    expect(commit).not.toHaveBeenCalled();
    expect(navigation.current).toBe(restored);
  });

  it('does not rewind a new gesture when React acknowledges the previous one', () => {
    const { navigation, commit } = fixture();
    navigation.zoom(2); navigation.finish();
    const acknowledged = commit.mock.calls[0]![0];
    navigation.zoom(1.2);
    navigation.sync(acknowledged);
    vi.advanceTimersByTime(220);
    expect(navigation.current.zoom).toBeCloseTo(2.4);
    expect(commit).toHaveBeenCalledTimes(2);
  });

  it('cancels outstanding frames and saves on unmount', () => {
    const { navigation, paint, commit } = fixture();
    navigation.zoom(2); navigation.dispose();
    vi.runAllTimers();
    expect(paint).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('shares detail between nearby zoom levels while retaining enough resolution', () => {
    expect(previewDetailZoom(0.2)).toBe(1);
    expect(previewDetailZoom(1.1)).toBe(previewDetailZoom(1.3));
    for (const zoom of [1, 1.2, 1.5, 2, 3.1, 4.5, 8]) {
      expect(previewDetailZoom(zoom)).toBeGreaterThanOrEqual(zoom);
      expect(previewDetailZoom(zoom)).toBeLessThanOrEqual(zoom * Math.SQRT2);
    }
  });
});
