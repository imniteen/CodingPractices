// The frame around the diagram: the ground (colour, dot grid, two soft
// lights), the chapter label and brand slot at the top, a camera, and the
// closing title. All read ../theme, so a new theme restyles them.
import { Img, Layout, Node, Txt, blur } from '@revideo/2d';
import type { ComponentChildren } from '@revideo/2d';
import { C, FONT } from '../theme';
import { $, Fn } from './clock';
import { measure, svgImg } from './draw';
import { UP, disp, mono } from './kit';
import { EASE, lerp, outCubic, prog } from './motion';
import { SHOTS } from './timeline';

/** The canvas: ground colour, a faint dot grid and two soft lights (top-left accent, bottom-right accent2). */
export function Ground(p: { width?: number; height?: number; grid?: number } = {}) {
  const W = p.width ?? 1920, H = p.height ?? 1080, g = p.grid ?? 40;
  const src = svgImg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
    <pattern id="d" width="${g}" height="${g}" patternUnits="userSpaceOnUse" x="${g / 2}" y="${g / 2}"><circle cx="0" cy="0" r="1.1" fill="${C.line}" fill-opacity="0.55"/></pattern>
    <radialGradient id="g1" gradientUnits="userSpaceOnUse" cx="${W * 0.18}" cy="${H * 0.08}" r="${W * 0.57}"><stop offset="0" stop-color="${C.accent}" stop-opacity="0.05"/><stop offset="0.7" stop-color="${C.accent}" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" gradientUnits="userSpaceOnUse" cx="${W * 0.88}" cy="${H * 0.96}" r="${W * 0.52}"><stop offset="0" stop-color="${C.accent2}" stop-opacity="0.05"/><stop offset="0.7" stop-color="${C.accent2}" stop-opacity="0"/></radialGradient>
    </defs><rect width="${W}" height="${H}" fill="${C.ground}"/><rect width="${W}" height="${H}" fill="url(#d)" opacity="0.55"/>
    <rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/></svg>`);
  return <Img src={src} x={W / 2} y={H / 2} width={W} height={H} />;
}

/**
 * Chapter label at the top left ("01  TODAY"), one per shot, and a brand slot
 * at the top right (your logo, name and a small-caps film title). `until` hides
 * it all before the closing title; `brandOff` hides the brand for some frames.
 */
export function Chrome(p: { chapters: string[]; until: number; brand?: ComponentChildren; brandOff?: Fn<number>; width?: number }) {
  const W = p.width ?? 1920;
  const last = SHOTS.length;
  const intro = (f: number) => prog(f, 4, 22, EASE.rise);
  const outro = (f: number) => 1 - prog(f, p.until - 6, p.until + 6, EASE.exit);
  return (
    <Node opacity={$((f) => outro(f) * intro(f))}>
      {SHOTS.map((s, i) => {
        const inP = (f: number) => prog(f, s.from + 2, s.from + 16, EASE.rise);
        const outP = (f: number) => (i < last - 1 ? prog(f, SHOTS[i + 1].from - 8, SHOTS[i + 1].from, EASE.exit) : 0);
        return (
          <Layout layout direction="row" alignItems="baseline" gap={18} offset={[-1, -1]} x={96} y={$((f) => 60 + lerp(inP(f), 10, 0))} opacity={$((f) => inP(f) * (1 - outP(f)))}>
            <Txt text={String(i + 1).padStart(2, '0')} {...disp(26, C.text2)} />
            <Txt text={UP(p.chapters[i] ?? '')} {...mono(18, C.text2)} />
          </Layout>
        );
      })}
      {p.brand ? (
        <Layout layout direction="row" alignItems="center" gap={12} offset={[1, -1]} x={W - 96} y={50} opacity={$((f) => 1 - (p.brandOff ? p.brandOff(f) : 0))}>
          {p.brand}
        </Layout>
      ) : null}
    </Node>
  );
}
/** A brand slot's usual contents: a word mark and a small-caps film title. */
export const BrandText = (p: { name: string; title?: string }) => [
  <Txt text={p.name} {...disp(24)} />,
  p.title ? <Txt text={UP(p.title)} {...mono(13, C.muted)} marginLeft={10} /> : null,
];

/**
 * A camera over the world: `at(f)` gives the world point shown at the screen
 * centre and the zoom. {x: 960, y: 540, zoom: 1} is the plain view.
 */
export function Camera(p: { at: Fn<{ x: number; y: number; zoom: number }>; opacity?: Fn<number>; children?: ComponentChildren; width?: number; height?: number }) {
  const cx = (p.width ?? 1920) / 2, cy = (p.height ?? 1080) / 2;
  return (
    <Node x={$((f) => cx - p.at(f).zoom * p.at(f).x)} y={$((f) => cy - p.at(f).zoom * p.at(f).y)} scale={$((f) => p.at(f).zoom)} opacity={$((f) => (p.opacity ? p.opacity(f) : 1))}>
      {p.children}
    </Node>
  );
}
/** Ease the camera between two views: k(f) 0 → a, 1 → b. */
export const between = (a: { x: number; y: number; zoom: number }, b: { x: number; y: number; zoom: number }, k: Fn<number>) => (f: number) => ({
  x: lerp(k(f), a.x, b.x), y: lerp(k(f), a.y, b.y), zoom: lerp(k(f), a.zoom, b.zoom),
});

/**
 * The closing title: an optional mark (drawn by you, given frames since `at`),
 * the word mark beside it, and a tagline that arrives word by word at `tagAt`.
 */
export function Closing(p: { at: number; tagAt: number; end: number; word: string; tagline?: string; mark?: (t: Fn<number>, x: number, y: number) => ComponentChildren; markSize?: number; wordSize?: number }) {
  const ms = p.mark ? p.markSize ?? 150 : 0, gap = p.mark ? 30 : 0, ws = p.wordSize ?? 132;
  const wordW = measure(p.word, `600 ${ws}px "${FONT.display}"`, -0.025 * ws);
  const left = 960 - (ms + gap + wordW) / 2;
  const word = (f: number) => prog(f, p.at + 14, p.at + 30, EASE.rise);
  const glowP = (f: number) => prog(f, p.at + 6, p.at + 40, EASE.standard);
  const end = (f: number) => 1 - prog(f, p.end - 16, p.end - 1, EASE.exit);
  const tag = (p.tagline ?? '').split(' ').filter(Boolean);
  const tf = `400 40px "${FONT.body}"`;
  const widths = tag.map((t) => measure(t, tf));
  let tx = 960 - (widths.reduce((s, w) => s + w, 0) + 12 * (tag.length - 1)) / 2;
  const tagX = widths.map((w) => { const c = tx + w / 2; tx += w + 12; return c; });
  const glowSrc = svgImg(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><radialGradient id="l" gradientUnits="userSpaceOnUse" cx="960" cy="497" r="520"><stop offset="0" stop-color="${C.accent}" stop-opacity="0.08"/><stop offset="0.7" stop-color="${C.accent}" stop-opacity="0"/></radialGradient></defs><rect width="1920" height="1080" fill="url(#l)"/></svg>`);
  return (
    <Node opacity={$((f) => (f < p.at ? 0 : end(f)))}>
      <Img src={glowSrc} x={960} y={540} width={1920} height={1080} opacity={$(glowP)} />
      {p.mark ? p.mark((f) => f - p.at, left, 380) : null}
      <Txt text={p.word} fontFamily={FONT.display} fontWeight={600} fontSize={ws} letterSpacing={-0.025 * ws} fill={C.text} offset={[-1, 0]}
        x={left + ms + gap} y={$((f) => 461 + lerp(word(f), 14, 0))} opacity={$(word)} />
      {tag.map((t, i) => {
        const k = (f: number) => prog(f, p.tagAt - 2 + i * 3, p.tagAt + 22 + i * 3, outCubic);
        return <Txt text={t} fontFamily={FONT.body} fontWeight={400} fontSize={40} fill={C.text2} x={tagX[i]} y={$((f) => 616 + lerp(k(f), 26, 0))} opacity={$(k)}
          filters={$((f) => (k(f) < 0.999 ? [blur((1 - k(f)) * 10)] : []))} />;
      })}
    </Node>
  );
}
