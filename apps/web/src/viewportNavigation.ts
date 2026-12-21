import type { ProjectState } from '@plotter/core';

type Viewport = ProjectState['viewport'];
export const previewDetailZoom = (zoom: number) => 2 ** (Math.ceil(Math.log2(Math.max(1, zoom)) * 2) / 2);

/** Move the existing bitmap per frame; commit editor state once per gesture. */
export class ViewportNavigation {
  current: Viewport;
  private frame?: number;
  private timer?: ReturnType<typeof setTimeout>;
  private pending = false;
  private acknowledged: Viewport;

  constructor(initial: Viewport, private paint: (view: Viewport) => void, private commit: (view: Viewport) => void) { this.current = initial; this.acknowledged = initial; }

  set(view: Viewport, settle = true) {
    this.current = view;
    this.pending = true;
    if (this.frame === undefined) this.frame = requestAnimationFrame(() => { this.frame = undefined; this.paint(this.current); });
    clearTimeout(this.timer);
    if (settle) this.timer = setTimeout(() => this.finish(), 220);
  }

  zoom(factor: number, anchor?: { x: number; y: number }) {
    const view = this.current;
    const zoom = Math.max(0.2, Math.min(8, view.zoom * factor));
    const ratio = zoom / view.zoom;
    this.set(anchor ? { zoom, x: anchor.x - (anchor.x - view.x) * ratio, y: anchor.y - (anchor.y - view.y) * ratio } : { ...view, zoom });
  }

  finish() {
    clearTimeout(this.timer);
    if (!this.pending) return;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.paint(this.current);
    this.pending = false;
    this.acknowledged = this.current;
    this.commit(this.current);
  }

  sync(view: Viewport) {
    // A React commit acknowledging the previous gesture must not rewind a newer
    // wheel event that arrived before its layout effect.
    if (this.pending && view === this.acknowledged) return;
    this.dispose(); this.current = view; this.acknowledged = view; this.paint(view);
  }
  dispose() {
    clearTimeout(this.timer);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.pending = false;
  }
}
