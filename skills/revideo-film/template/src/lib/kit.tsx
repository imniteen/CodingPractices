// Diagram parts for explainer films: text styles, line icons, chips, cells
// (icon + label + small caps line), panels, bars, dots and geometry helpers.
// They read only the token names in ../theme, so a new theme restyles them all.
import { Circle, Img, Layout, Rect, Txt } from '@revideo/2d';
import type { ComponentChildren } from '@revideo/2d';
import { C, FONT, alpha } from '../theme';
import { $, Fn } from './clock';
import { Box, ZERO, svgImg } from './draw';

export const ONE: Fn<number> = () => 1;

// ---- text styles -----------------------------------------------------------
/** Small caps label (write the text in capitals, or wrap it in UP()). */
export const mono = (size = 14, color = C.muted) => ({ fontFamily: FONT.mono, fontSize: size, letterSpacing: size * 0.12, fill: color, fontWeight: 500 });
/** Hostnames, ids, code. */
export const code = (size = 15, color = C.text2) => ({ fontFamily: FONT.mono, fontSize: size, letterSpacing: size * 0.01, fill: color, fontWeight: 400 });
export const bodyT = (size = 20, color = C.text, weight = 500) => ({ fontFamily: FONT.body, fontSize: size, fill: color, fontWeight: weight });
export const disp = (size = 28, color = C.text, weight = 600) => ({ fontFamily: FONT.display, fontSize: size, fill: color, fontWeight: weight, letterSpacing: -0.02 * size });
/** Revideo has no text-transform: set mono labels in capitals with this. */
export const UP = (s: string) => s.toUpperCase();
export const fmt = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ---- emphasis --------------------------------------------------------------
/** Border colour for an emphasis level 0..1 (the calm hairline at 0). */
export const edge = (hi: number, color = C.accent, base = C.line) => (hi > 0.01 ? alpha(color, 0.35 + 0.6 * hi) : base);
/** The soft light that goes with that border. Spread onto a Rect. */
export const glow = (hi: Fn<number>, color: Fn<string> = () => C.accent) => ({
  shadowBlur: $((f) => 28 * hi(f)),
  shadowColor: $((f) => alpha(color(f), 0.22 * hi(f))),
});

// ---- geometry --------------------------------------------------------------
export const lerpBox = (a: Box, b: Box, p: number): Box => ({ x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p });
/** A point on a cubic bezier (for something travelling along a curved wire). */
export const cubicPt = (p0: number[], p1: number[], p2: number[], p3: number[], u: number) => {
  const v = 1 - u;
  return [0, 1].map((k) => v * v * v * p0[k] + 3 * v * v * u * p1[k] + 3 * v * u * u * p2[k] + u * u * u * p3[k]);
};
/** An elbow wire from the bottom of one box to the top of another. */
export const elbow = (x1: number, y1: number, x2: number, y2: number) => {
  const my = (y1 + y2) / 2;
  return `M ${x1} ${y1} L ${x1} ${my} L ${x2} ${my} L ${x2} ${y2}`;
};

// ---- icons -----------------------------------------------------------------
/** Plain 24-grid line icons. Add your own: any SVG path markup on a 24 grid. */
export const ICONS: Record<string, string> = {
  app: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18"/>',
  api: '<path d="M8.5 7l-5 5 5 5M15.5 7l5 5-5 5"/>',
  database: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6"/><path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/>',
  vault: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="12" cy="12" r="3.2"/><path d="M12 8.8V7M15.2 12H17"/>',
  bucket: '<path d="M4 7.5h16"/><path d="M5.5 7.5l1.3 11a2 2 0 0 0 2 1.8h6.4a2 2 0 0 0 2-1.8l1.3-11"/><path d="M8.5 7.5a3.5 3.5 0 0 1 7 0"/>',
  key: '<circle cx="8" cy="15.5" r="3.8"/><path d="M10.8 12.7L19.5 4"/><path d="M16.2 7.3l2.3 2.3M13.9 9.6l1.8 1.8"/>',
  agent: '<path d="M12 3l7.4 4.3v8.6L12 20.2 4.6 15.9V7.3z"/><circle cx="12" cy="11.6" r="2.8"/>',
  person: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.6 4.5 4.5 0 0 0 7 18.5z"/>',
  activity: '<path d="M4.5 12h4l2.5-5.5 2.5 11 2.5-5.5h4"/>',
  document: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5V8.5h5"/>',
  store: '<path d="M4 9.5l1.5-5h13l1.5 5"/><path d="M4 9.5h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M9.5 20.5v-5h5v5"/>',
  dashboard: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
  bank: '<path d="M3.5 9.5L12 4.5l8.5 5"/><path d="M5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 19.5h17"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
};

const iconCache = new Map<string, string>();
export const iconSrc = (name: string, color: string, size: number) => {
  const k = `${name}|${color}|${size}`;
  let src = iconCache.get(k);
  if (!src) {
    if (!ICONS[name]) throw new Error(`no icon "${name}" in ICONS`);
    const sw = size >= 32 ? 2 : size >= 24 ? 1.75 : 1.6;
    src = svgImg(`<svg xmlns="http://www.w3.org/2000/svg" width="${size * 4}" height="${size * 4}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`);
    iconCache.set(k, src);
  }
  return src;
};

export function Icon(p: { name: string | Fn<string>; size?: number; color?: string | Fn<string>; opacity?: Fn<number>; [k: string]: unknown }) {
  const { name, size = 22, color = C.text, opacity, ...rest } = p;
  const nm = typeof name === 'function' ? name : () => name;
  const col = typeof color === 'function' ? color : () => color;
  return <Img src={$((f) => iconSrc(nm(f), col(f), size))} width={size} height={size} opacity={opacity ? $(opacity) : 1} {...rest} />;
}

export const Dot = (p: { color: string; size?: number }) => <Circle size={p.size ?? 9} fill={p.color} />;
/** A flexible gap inside a row (CSS margin-left: auto). */
export const Spacer = () => <Layout grow={1} />;

// ---- chips -----------------------------------------------------------------
export type Tone = 'neutral' | 'accent' | 'accent2' | 'warn' | 'muted';
export const TONES: Record<Tone, { bg: string; bd: string; fg: string }> = {
  neutral: { bg: C.subtle, bd: C.line, fg: C.text2 },
  accent: { bg: alpha(C.accent, 0.1), bd: alpha(C.accent, 0.55), fg: C.accent },
  accent2: { bg: alpha(C.accent2, 0.12), bd: alpha(C.accent2, 0.6), fg: C.accent2 },
  warn: { bg: alpha(C.warn, 0.1), bd: alpha(C.warn, 0.55), fg: C.warn },
  muted: { bg: alpha(C.muted, 0.08), bd: alpha(C.muted, 0.45), fg: C.text2 },
};
/** A small rounded label; put an Icon and a Txt(chipText) inside. */
export function Chip(p: { tone?: Tone; size?: number; bg?: string; children?: ComponentChildren; [k: string]: unknown }) {
  const { tone = 'neutral', size = 15, bg, children, ...rest } = p;
  const t = TONES[tone];
  return (
    <Rect layout direction="row" alignItems="center" gap={8} padding={[Math.round(size * 0.38), Math.round(size * 0.8)]} radius={999} fill={bg ?? t.bg} stroke={t.bd} lineWidth={1.5} {...rest}>
      {children}
    </Rect>
  );
}
export const chipText = (size: number, tone: Tone = 'neutral') => ({ fontFamily: FONT.mono, fontSize: size, fontWeight: 500, letterSpacing: size * 0.04, fill: TONES[tone].fg });

// ---- cells, panels, bars ---------------------------------------------------
/**
 * A cell: icon, label and an optional small-caps line, in a rounded box.
 * `r` may change over time (a cell can fly from one place to another).
 */
export function Cell(p: {
  r: Box | Fn<Box>; icon: string; label: string; sub?: string; subOp?: Fn<number>;
  hi?: Fn<number>; hiColor?: Fn<string>; labelOp?: Fn<number>; opacity?: Fn<number>; dy?: Fn<number>; size?: number;
}) {
  const r: Fn<Box> = typeof p.r === 'function' ? p.r : () => p.r as Box;
  const hi = p.hi ?? ZERO, hc = p.hiColor ?? (() => C.accent), dy = p.dy ?? ZERO, subOp = p.subOp ?? ONE;
  return (
    <Rect layout direction="row" alignItems="center" gap={12} padding={[0, 14]} clip
      x={$((f) => r(f).x + r(f).w / 2)} y={$((f) => r(f).y + r(f).h / 2 + dy(f))} width={$((f) => r(f).w)} height={$((f) => r(f).h)}
      fill={C.subtle} radius={10} lineWidth={1.5} stroke={$((f) => edge(hi(f), hc(f)))} {...glow(hi, hc)}
      opacity={$((f) => (p.opacity ? p.opacity(f) : 1))}>
      <Icon name={p.icon} size={22} color={(f: number) => (hi(f) > 0.3 ? hc(f) : C.text2)} />
      <Layout direction="column" gap={2} opacity={$((f) => (p.labelOp ? p.labelOp(f) : 1))}>
        <Txt text={p.label} {...bodyT(p.size ?? 17)} />
        {p.sub ? <Txt text={UP(p.sub)} {...mono(13, C.text2)} opacity={$(subOp)} height={$((f) => (subOp(f) > 0 ? null : 0) as number)} /> : null}
      </Layout>
    </Rect>
  );
}

/**
 * A panel: a rounded box with a header (coloured dot, title, optional
 * small-caps line with an icon). Put Cells over it at fixed boxes inside.
 */
export function Panel(p: { r: Box; title: string; dot?: string; sub?: string; subIcon?: string; hi?: Fn<number>; opacity?: Fn<number>; dy?: Fn<number>; fill?: number }) {
  const hi = p.hi ?? ZERO, dy = p.dy ?? ZERO;
  return (
    <Rect x={p.r.x + p.r.w / 2} y={$((f) => p.r.y + p.r.h / 2 + dy(f))} width={p.r.w} height={p.r.h}
      fill={alpha(C.surface, p.fill ?? 0.9)} stroke={$((f) => edge(hi(f)))} lineWidth={1.5} radius={16} {...glow(hi)}
      opacity={$((f) => (p.opacity ? p.opacity(f) : 1))}>
      <Layout layout direction="column" gap={10} offset={[-1, -1]} x={-p.r.w / 2 + 22} y={-p.r.h / 2 + 22}>
        <Layout direction="row" alignItems="center" gap={10}>
          {p.dot ? <Dot color={p.dot} size={10} /> : null}
          <Txt text={p.title} {...disp(22)} />
        </Layout>
        {p.sub ? (
          <Layout direction="row" alignItems="center" gap={8}>
            {p.subIcon ? <Icon name={p.subIcon} size={16} color={C.muted} /> : null}
            <Txt text={UP(p.sub)} {...mono(12)} />
          </Layout>
        ) : null}
      </Layout>
    </Rect>
  );
}

/** A wide bar: icon and big label on the left, a small-caps note on the right ("Web app · SHARED BY EVERYONE"). */
export function Bar(p: { r: Box; icon: string; label: string; note?: string; hi?: Fn<number>; opacity?: Fn<number>; dy?: Fn<number>; noteOp?: Fn<number> }) {
  const hi = p.hi ?? ZERO, dy = p.dy ?? ZERO;
  return (
    <Rect layout direction="row" alignItems="center" gap={16} padding={[0, 24]}
      x={p.r.x + p.r.w / 2} y={$((f) => p.r.y + p.r.h / 2 + dy(f))} width={p.r.w} height={p.r.h}
      fill={alpha(C.surface, 0.9)} stroke={$((f) => edge(hi(f)))} lineWidth={1.5} radius={14} {...glow(hi)}
      opacity={$((f) => (p.opacity ? p.opacity(f) : 1))}>
      <Icon name={p.icon} size={30} color={(f: number) => (hi(f) > 0.3 ? C.accent : C.text)} />
      <Txt text={p.label} {...disp(32)} />
      <Spacer />
      {p.note ? <Txt text={UP(p.note)} {...mono(15, C.text2)} opacity={$((f) => (p.noteOp ? p.noteOp(f) : 1))} /> : null}
    </Rect>
  );
}
