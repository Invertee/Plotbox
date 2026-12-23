import type { Point } from '@plotter/core';

type Transform = (x: number, y: number) => Point;

// The cheeks are 100 units apart. Keep curves smooth at poster size without
// sending hundreds of tiny line segments to the plotter for a thumbnail.
export class Stroke {
  readonly points: Point[];
  closed = false;
  accent?: 'hat' | 'eye' | 'frame' | 'accessory';
  fillOnly = false;

  constructor(private pen: Pen, x: number, y: number) {
    this.points = [pen.map(x, y)];
  }

  l(x: number, y: number) {
    this.points.push(this.pen.map(x, y));
    return this;
  }

  q(x1: number, y1: number, x: number, y: number) {
    const a = this.points.at(-1)!;
    const b = this.pen.map(x1, y1), c = this.pen.map(x, y);
    const n = this.steps(a, b, c, 0.25);
    for (let i = 1; i < n; i++) {
      const t = i / n, u = 1 - t;
      this.points.push({
        x: u*u*a.x + 2*u*t*b.x + t*t*c.x,
        y: u*u*a.y + 2*u*t*b.y + t*t*c.y,
      });
    }
    this.points.push(c);
    return this;
  }

  c(x1: number, y1: number, x2: number, y2: number, x: number, y: number) {
    const a = this.points.at(-1)!;
    const b = this.pen.map(x1, y1), c = this.pen.map(x2, y2), d = this.pen.map(x, y);
    const n = Math.max(this.steps(a, b, c, 0.75), this.steps(b, c, d, 0.75));
    for (let i = 1; i < n; i++) {
      const t = i / n, u = 1 - t;
      this.points.push({
        x: u**3*a.x + 3*u*u*t*b.x + 3*u*t*t*c.x + t**3*d.x,
        y: u**3*a.y + 3*u*u*t*b.y + 3*u*t*t*c.y + t**3*d.y,
      });
    }
    this.points.push(d);
    return this;
  }

  private steps(a: Point, b: Point, c: Point, factor: number) {
    const curvature = Math.hypot(a.x - 2*b.x + c.x, a.y - 2*b.y + c.y);
    return Math.min(64, Math.max(2, Math.ceil(Math.sqrt(curvature * factor / this.pen.tolerance))));
  }

  close() {
    const first = this.points[0]!, last = this.points.at(-1)!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.001) this.points.pop();
    this.closed = true;
    return this;
  }
}

export class Pen {
  constructor(
    readonly nib: number,
    readonly tolerance: number,
    readonly strokes: Stroke[] = [],
    readonly map: Transform = (x, y) => ({ x, y }),
  ) {}

  get fine() { return this.nib <= 2.5; }
  get compact() { return this.nib > 3.8; }

  at(x: number, y: number, width = 1, height = width, angle = 0) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return new Pen(this.nib / Math.min(Math.abs(width), Math.abs(height)), this.tolerance, this.strokes,
      (u, v) => this.map(x + u*width*cos - v*height*sin, y + u*width*sin + v*height*cos));
  }

  path(x: number, y: number) {
    const stroke = new Stroke(this, x, y);
    this.strokes.push(stroke);
    return stroke;
  }

  oval(x: number, y: number, rx: number, ry = rx) {
    const k = 0.5523;
    return this.path(x, y - ry)
      .c(x + rx*k, y - ry, x + rx, y - ry*k, x + rx, y)
      .c(x + rx, y + ry*k, x + rx*k, y + ry, x, y + ry)
      .c(x - rx*k, y + ry, x - rx, y + ry*k, x - rx, y)
      .c(x - rx, y - ry*k, x - rx*k, y - ry, x, y - ry).close();
  }

  dot(x: number, y: number, radius = 1.7) {
    // Even a dot needs a pen-down move. For fine nibs spiral out from its centre.
    const r = radius - this.nib / 2;
    if (r < this.nib * 0.45) return this.path(x, y - 0.55).l(x, y + 0.55);
    const turns = Math.min(18, Math.ceil(r / this.nib)) + 0.75;
    const samples = turns > 4 ? 24 : 12;
    const stroke = this.path(x, y);
    for (let i = 1; i <= turns * samples; i++) {
      const a = i * Math.PI * 2 / samples, d = r * Math.min(1, i / ((turns - 0.75) * samples));
      stroke.l(x + Math.sin(a)*d, y + Math.cos(a)*d);
    }
    return stroke;
  }
}

export type Outlines = Record<string, (pen: Pen) => Stroke>;
export type Features = Record<string, (pen: Pen) => void>;
