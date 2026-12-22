import { PAPER_SIZES, type CanvasSettings, type Point } from '@plotter/core';

export type OutputPage = Pick<CanvasSettings, 'widthMm' | 'heightMm'>
  & Partial<Pick<CanvasSettings, 'preset' | 'greetingCard'>>;

export function greetingCardLayout(page: OutputPage) {
  if (page.preset !== 'A5' || !page.greetingCard) return undefined;

  const [widthMm, heightMm] = PAPER_SIZES.A4;
  const foldY = heightMm / 2;
  const portrait = page.heightMm > page.widthMm;
  const frontWidth = portrait ? page.heightMm : page.widthMm;
  const frontHeight = portrait ? page.widthMm : page.heightMm;
  const offsetX = (widthMm - frontWidth) / 2;
  const offsetY = foldY + (foldY - frontHeight) / 2;

  return {
    widthMm, heightMm,
    place(point: Point): Point {
      const x = portrait ? page.heightMm - point.y : point.x;
      const y = portrait ? point.x : point.y;
      return {
        ...point,
        x: Math.max(0, Math.min(widthMm, offsetX + x)),
        y: Math.max(foldY, Math.min(heightMm, offsetY + y)),
      };
    },
  };
}
