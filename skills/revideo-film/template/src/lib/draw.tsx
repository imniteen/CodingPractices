// Drawing helpers that hide Revideo's quirks:
// - coordinates: the root is moved so x/y are pixels from the top-left, like CSS;
// - Draw: a path that grows from its start, with an optional travelling pen;
// - svgImg: gradients, dot grids and icons as SVG images;
// - measure: text width, for words placed by hand (captions, lockups).
import { Node, Path } from '@revideo/2d';
import { $, Fn } from './clock';

export type Box = { x: number; y: number; w: number; h: number };
export const ZERO: Fn<number> = () => 0;

/** Centre-anchored Revideo props for a box given by its top-left corner. */
export const place = (r: Box, dy: Fn<number> = ZERO) => ({
  x: r.x + r.w / 2,
  y: $((f) => r.y + r.h / 2 + dy(f)),
  width: r.w,
  height: r.h,
});

export const roundRectPath = (r: Box, rad = 16) =>
  `M ${r.x + rad} ${r.y} H ${r.x + r.w - rad} A ${rad} ${rad} 0 0 1 ${r.x + r.w} ${r.y + rad} V ${r.y + r.h - rad} ` +
  `A ${rad} ${rad} 0 0 1 ${r.x + r.w - rad} ${r.y + r.h} H ${r.x + rad} A ${rad} ${rad} 0 0 1 ${r.x} ${r.y + r.h - rad} ` +
  `V ${r.y + rad} A ${rad} ${rad} 0 0 1 ${r.x + rad} ${r.y} Z`;

/** A line drawn over time (p: 0..1). Shapes here never join a flex layout. */
export function Draw(p: { d: string; p: Fn<number>; color: string | Fn<string>; width?: number | Fn<number>; dashed?: boolean; pen?: boolean; opacity?: Fn<number> }) {
  const col = typeof p.color === 'function' ? p.color : () => p.color as string;
  const wid: Fn<number> = typeof p.width === 'function' ? p.width : () => (p.width as number) ?? 2;
  return (
    <Node opacity={$((f) => (p.opacity ? p.opacity(f) : 1) * (p.p(f) > 0 ? 1 : 0))}>
      <Path layout={false} data={p.d} stroke={$(col)} lineWidth={$(wid)} lineCap="round" lineDash={p.dashed ? [6, 8] : []} end={$((f) => Math.max(0.0001, p.p(f)))} />
      {p.pen ? (
        <Path
          layout={false}
          data={p.d}
          stroke={$(col)}
          lineWidth={$((f) => wid(f) + 3)}
          lineCap="round"
          start={$((f) => Math.max(0, p.p(f) - 0.03))}
          end={$((f) => Math.max(0.0001, p.p(f)))}
          opacity={$((f) => (p.p(f) > 0.02 && p.p(f) < 0.985 ? 1 : 0))}
        />
      ) : null}
    </Node>
  );
}

export const svgImg = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

/** A 24-grid stroke icon as an image source (drawn 4x large, so it stays crisp). */
export const icon = (paths: string, color: string, size: number, stroke = 1.75) =>
  svgImg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 4}" height="${size * 4}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`,
  );

let ctx: CanvasRenderingContext2D | null = null;
/** Width in px of `text` in a CSS font string, e.g. `500 40px "Inter"`. */
export const measure = (text: string, font: string, spacing = 0) => {
  ctx ??= document.createElement('canvas').getContext('2d')!;
  ctx.font = font;
  (ctx as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
  return ctx.measureText(text).width;
};
