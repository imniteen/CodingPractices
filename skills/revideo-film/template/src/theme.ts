// The film's look. Replace these with the product's own design tokens
// (colours, fonts) before drawing anything: the film should look like the
// product, not like a template. Every part in src/lib reads only these names.
export const C = {
  ground: '#0b0d12', // the canvas
  surface: '#141822', // panels
  subtle: '#1b2030', // cells inside panels
  line: '#2a3142', // hairlines and calm borders
  text: '#eef1f7',
  text2: '#a3abbd',
  muted: '#7d869a',
  accent: '#5ad1a4', // "this is the one": highlights, success
  accent2: '#6aa0ff', // a second voice: workers, links, the other side
  warn: '#f0a35e',
};
/** One small colour per actor (customer, team, service). Dots and edges only. */
export const SERIES = ['#6aa0ff', '#f0a35e', '#b08cf0', '#4cc9d0'];

export const FONT = { display: 'Inter', body: 'Inter', mono: 'JetBrains Mono' };
export const FONTS_TO_LOAD = [
  `400 20px "Inter"`, `500 20px "Inter"`, `600 20px "Inter"`, `700 20px "Inter"`,
  `400 20px "JetBrains Mono"`, `500 20px "JetBrains Mono"`,
];

export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
