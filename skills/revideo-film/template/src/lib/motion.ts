// Pure, frame-driven motion helpers. No clocks, no randomness: frame N always
// looks the same. Easings are CSS cubic-beziers, so they match a web design system.

/** CSS cubic-bezier(x1, y1, x2, y2) as an easing function on 0..1. */
export const bezier = (x1: number, y1: number, x2: number, y2: number) => {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sy = (u: number) => ((ay * u + by) * u + cy) * u;
  const dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 8; i++) {
      const e = sx(u) - t;
      if (Math.abs(e) < 1e-6) return sy(u);
      const d = dx(u);
      if (Math.abs(d) < 1e-6) break;
      u -= e / d;
    }
    let lo = 0, hi = 1;
    u = t;
    while (hi - lo > 1e-6) {
      if (sx(u) < t) lo = u; else hi = u;
      u = (lo + hi) / 2;
    }
    return sy(u);
  };
};

export const EASE = {
  rise: bezier(0.22, 1, 0.36, 1), // entrances
  standard: bezier(0.4, 0, 0.2, 1), // moves
  exit: bezier(0.4, 0, 1, 1), // leaving
};
export const inOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const outCubic = (t: number) => 1 - (1 - t) ** 3;
export const outQuad = (t: number) => 1 - (1 - t) * (1 - t);

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (p: number, a: number, b: number) => a + (b - a) * p;

/** 0→1 between frames a and b with an easing; clamped. */
export const prog = (f: number, a: number, b: number, ease: (t: number) => number = EASE.rise) =>
  ease(clamp01((f - a) / (b - a)));

/** Rise from below and fade in. Returns an opacity and a y offset in px. */
export const rise = (f: number, start: number, dur = 12, dy = 16) => {
  const p = prog(f, start, start + dur, EASE.rise);
  return { opacity: p, dy: lerp(p, dy, 0) };
};

/** A quick rise to 1 then a slow fall: single-point emphasis. */
export const pulse = (f: number, a: number, hold = 0, down = 26) => {
  if (f < a) return 0;
  if (f < a + 5) return (f - a) / 5;
  if (f < a + 5 + hold) return 1;
  return Math.max(0, 1 - (f - a - 5 - hold) / down) ** 2;
};

/** Opacity factor: `level` between frames a and b, eased ramps on both sides. */
export const dimWin = (f: number, a: number, b: number, level: number, ramp = 10) => {
  const k = prog(f, a, a + ramp, EASE.standard) * (1 - prog(f, b, b + ramp, EASE.standard));
  return 1 - (1 - level) * k;
};

/** Deterministic pseudo-random numbers (mulberry32), seeded from an index. */
export const rand = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
