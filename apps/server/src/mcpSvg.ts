import { SaxesParser } from 'saxes';
import type { Point } from '@plotter/core';
import font from '@plotter/algorithms/futural';
import { svgContours } from './mcpPaths.js';

export type Element = { tag: string; attrs: Record<string, string>; children: Element[]; text: string };
export type Change = { action: 'append' | 'replace' | 'remove' | 'set'; id?: string; svg?: string; attributes?: Record<string, string> };
const tags = new Set(['svg', 'g', 'defs', 'use', 'path', 'circle', 'ellipse', 'rect', 'line', 'polygon', 'polyline', 'text', 'title', 'desc']);
const attributes = new Set(('id xmlns xmlns:xlink viewBox width height x y x1 y1 x2 y2 cx cy r rx ry d points transform href xlink:href ' +
  'stroke stroke-width stroke-linecap stroke-linejoin fill fill-rule font-size text-anchor data-fill data-spacing data-angle data-repeat data-step data-overlay style').split(' '));

function checkAttribute(key: string, value: string) {
  if (!attributes.has(key) || /url\s*\(/i.test(value)) throw new Error('Unsupported SVG attribute ' + key);
  if (key === 'id' && !/^[a-zA-Z_][\w.-]{0,99}$/.test(value)) throw new Error('Use simple SVG IDs starting with a letter.');
}

// Parse data only. No DOM execution, external references, DTDs or CSS engine.
export function parseSvg(source: string) {
  if (source.length > 250000) throw new Error('Keep the scene within 250,000 characters.');
  const stack: Element[] = [];
  const ids = new Map<string, Element>();
  let root: Element | undefined, count = 0;
  const parser = new SaxesParser({ xmlns: false });
  parser.on('doctype', () => { throw new Error('SVG document types are unsupported.'); });
  parser.on('opentag', ({ name, attributes: attrs }) => {
    if (!tags.has(name) || (name === 'svg' && stack.length)) throw new Error('Unsupported SVG element ' + name);
    if (++count > 5000 || stack.length > 32) throw new Error('Too many elements or nested groups.');
    for (const [key, value] of Object.entries(attrs)) checkAttribute(key, value);
    const element: Element = { tag: name, attrs, children: [], text: '' };
    const parent = stack.at(-1);
    if (parent) parent.children.push(element);
    else root = element;
    if (attrs.id) {
      if (ids.has(attrs.id)) throw new Error('Duplicate SVG ID ' + attrs.id);
      ids.set(attrs.id, element);
    }
    stack.push(element);
  });
  parser.on('text', text => {
    const node = stack.at(-1);
    if (node && text.trim()) {
      if (!['text', 'title', 'desc'].includes(node.tag)) throw new Error('Place lettering inside text elements.');
      node.text += text;
    }
  });
  parser.on('closetag', () => { stack.pop(); });
  parser.write(source).close();
  if (!root || root.tag !== 'svg') throw new Error('Supply an svg root with a viewBox.');
  return { root, ids };
}

const escapeXml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export function serialize(node: Element): string {
  const attrs = Object.entries(node.attrs).map(([k, v]) => ' ' + k + '="' + escapeXml(v) + '"').join('');
  const body = escapeXml(node.text) + node.children.map(serialize).join('');
  return '<' + node.tag + attrs + (body ? '>' + body + '</' + node.tag + '>' : '/>');
}

export function editSvg(source: string, changes: Change[]) {
  for (const change of changes) {
    const { root, ids } = parseSvg(source);
    const target = change.id ? ids.get(change.id) : root;
    if (!target) throw new Error('Unknown element ' + change.id);
    if (change.action === 'set') {
      if (!change.attributes) throw new Error('Supply attributes to set.');
      for (const [key, value] of Object.entries(change.attributes)) {
        checkAttribute(key, value);
        target.attrs[key] = value;
      }
    } else {
      const parts = change.action === 'remove' ? [] : parseSvg('<svg>' + (change.svg ?? '') + '</svg>').root.children;
      if (!parts.length && change.action !== 'remove') throw new Error('Supply an SVG fragment.');
      if (change.action === 'append') {
        if (!['svg', 'g', 'defs'].includes(target.tag)) throw new Error('Append to a group, defs or the root.');
        target.children.push(...parts);
      } else {
        if (target === root) throw new Error('Choose a named element to remove or replace.');
        function replace(parent: Element): boolean {
          const index = parent.children.indexOf(target!);
          if (index < 0) return parent.children.some(replace);
          parent.children.splice(index, 1, ...parts);
          return true;
        }
        replace(root);
      }
    }
    source = serialize(root);
  }
  return source;
}

export type Matrix = [number, number, number, number, number, number];
export const identity: Matrix = [1, 0, 0, 1, 0, 0];
export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export function multiply([a,b,c,d,e,f]: Matrix, [g,h,i,j,k,l]: Matrix): Matrix {
  return [a*g+c*h, b*g+d*h, a*i+c*j, b*i+d*j, a*k+c*l+e, b*k+d*l+f];
}
export function apply([a,b,c,d,e,f]: Matrix, { x, y }: Point) {
  const point = { x: a*x+c*y+e, y: b*x+d*y+f };
  if (!(Math.abs(point.x) < 100000 && Math.abs(point.y) < 100000)) throw new Error('Invalid or oversized transform.');
  return point;
}

export function numeric(value: string | undefined, fallback = 0) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!value.trim() || !Number.isFinite(n) || Math.abs(n) > 100000) throw new Error('Expected numeric SVG units.');
  return n;
}
export const numbers = (s: string) => s.trim().split(/[,\s]+/).map(value => numeric(value));

export function transform(value = '') {
  let result = identity;
  const junk = value.replace(/([a-z]+)\s*\(([^()]*)\)/gi, (_, fn: string, args: string) => {
    const ns = numbers(args);
    const [a = 0, b = 0, c = 0] = ns;
    let m: Matrix;
    if (fn === 'translate' && ns.length <= 2) m = translate(a, b);
    else if (fn === 'scale' && ns.length <= 2) m = [a, 0, 0, ns[1] ?? a, 0, 0];
    else if (fn === 'rotate' && [1, 3].includes(ns.length)) {
      const angle = a * Math.PI / 180, sin = Math.sin(angle), cos = Math.cos(angle);
      m = multiply(multiply(translate(b, c), [cos, sin, -sin, cos, 0, 0]), translate(-b, -c));
    } else if (fn === 'matrix' && ns.length === 6) m = ns as Matrix;
    else throw new Error('Unsupported SVG transform ' + fn);
    result = multiply(result, m);
    return '';
  });
  if (junk.replace(/[,\s]/g, '')) throw new Error('Invalid SVG transform.');
  return result;
}

export function contours(node: Element, style: Record<string, string>, matrix: Matrix): ReturnType<typeof svgContours> {
  // Flatten curves at physical pen resolution even for scaled symbols and small viewBoxes.
  const [a11, a21, a12, a22] = matrix;
  const tolerance = 0.025 / Math.max(1e-9, Math.hypot(a11, a21, a12, a22));
  const a = node.attrs, x = numeric(a.x), y = numeric(a.y);
  const closed = node.tag === 'polygon';
  switch (node.tag) {
    case 'path': return svgContours(a.d ?? '', tolerance);
    case 'line': return [{ closed: false, points: [{ x: numeric(a.x1), y: numeric(a.y1) }, { x: numeric(a.x2), y: numeric(a.y2) }] }];
    case 'polygon': case 'polyline': {
      const values = numbers(a.points ?? '');
      if (values.length % 2 || values.length < (closed ? 6 : 4)) throw new Error('Expected x,y point pairs.');
      const points: Point[] = [];
      for (let i = 0; i < values.length; i += 2) points.push({ x: values[i]!, y: values[i + 1]! });
      return [{ closed, points }];
    }
    case 'rect': {
      const w = numeric(a.width), h = numeric(a.height);
      if (w <= 0 || h <= 0) throw new Error('Rectangle requires positive width and height.');
      const rx = Math.min(w / 2, numeric(a.rx ?? a.ry)), ry = Math.min(h / 2, numeric(a.ry ?? a.rx));
      if (!rx || !ry) return [{ closed: true, points: [{ x, y }, { x: x+w, y }, { x: x+w, y: y+h }, { x, y: y+h }] }];
      const arc = ' A' + rx + ' ' + ry + ' 0 0 1 ';
      return svgContours('M' + (x+rx) + ' ' + y + ' H' + (x+w-rx) + arc + (x+w) + ' ' + (y+ry) +
        ' V' + (y+h-ry) + arc + (x+w-rx) + ' ' + (y+h) + ' H' + (x+rx) + arc + x + ' ' + (y+h-ry) +
        ' V' + (y+ry) + arc + (x+rx) + ' ' + y + ' Z', tolerance);
    }
    case 'circle': case 'ellipse': {
      const cx = numeric(a.cx), cy = numeric(a.cy), rx = numeric(a.r ?? a.rx), ry = numeric(a.r ?? a.ry);
      if (rx <= 0 || ry <= 0) throw new Error('Circle or ellipse requires positive radii.');
      const arc = ' A' + rx + ' ' + ry + ' 0 0 1 ';
      return svgContours('M' + (cx-rx) + ' ' + cy + arc + (cx+rx) + ' ' + cy + arc + (cx-rx) + ' ' + cy + ' Z', tolerance);
    }
    case 'text': {
      const glyphs: Record<string, { advance: number; path: string }> = font.glyphs;
      const size = numeric(style['font-size'], 12) / 21;
      if (node.text.length > 2000 || size <= 0) throw new Error('Use positive font sizes and at most 2,000 characters per text element.');
      const letters = [...node.text.trim()].map(char => glyphs[char] ?? glyphs['?']!);
      const width = letters.reduce((n, g) => n + g.advance * size, 0);
      let left = x - (style['text-anchor'] === 'middle' ? width / 2 : style['text-anchor'] === 'end' ? width : 0);
      return letters.flatMap(glyph => {
        const strokes = glyph.path ? svgContours(glyph.path).map(path => ({
          closed: false, points: path.points.map(p => ({ x: left + p.x * size, y: y - p.y * size })),
        })) : [];
        left += glyph.advance * size;
        return strokes;
      });
    }
    default: throw new Error('Unsupported drawing element ' + node.tag);
  }
}
