// Captions: each spoken sentence, revealed word by word with a blur-slide
// (y, blur and opacity share one progress). Lines wrap by measuring, so each
// word moves on its own. Timing comes straight from the voice.
import { Img, Node, Txt, blur } from '@revideo/2d';
import { $ } from './clock';
import { measure, svgImg } from './draw';
import { EASE, lerp, outCubic, prog } from './motion';
import { FPS, SHOTS } from './timeline';

export type CaptionStyle = { font: string; weight: number; size: number; color: string; band: string; side: number; bottom: number };

/** Every sentence with the frames it is shown: from its first word to just before the next one. `stopAt` ends captions (e.g. at a closing title). */
export function captionLines(stopAt = Infinity) {
  const lines: { text: string; a: number; b: number }[] = [];
  SHOTS.forEach((s) => s.sentences.forEach((x) => lines.push({ text: x.text, a: s.voiceAt + Math.round(x.start * FPS), b: s.voiceAt + Math.round(x.end * FPS) })));
  const kept = lines.filter((l) => l.a < stopAt - 2);
  return kept.map((l, k) => {
    const next = kept[k + 1];
    return { ...l, endAt: next ? Math.min(next.a - 12, l.b + 24) : Math.min(l.b + 24, stopAt - 4) };
  });
}

export function Captions(p: { style: CaptionStyle; stopAt?: number; width?: number; height?: number }) {
  const { style: s } = p;
  const W = p.width ?? 1920, H = p.height ?? 1080;
  const font = `${s.weight} ${s.size}px "${s.font}"`;
  const lineH = Math.round(s.size * 1.3);
  const gap = s.size * 0.3;
  const words = (text: string) => {
    const maxW = W - 2 * s.side;
    const rows: { w: string; width: number }[][] = [[]];
    let rowW = 0;
    for (const w of text.split(' ').map((w) => ({ w, width: measure(w, font) }))) {
      const row = rows[rows.length - 1];
      const add = (row.length ? gap : 0) + w.width;
      if (row.length && rowW + add > maxW) { rows.push([w]); rowW = w.width; } else { row.push(w); rowW += add; }
    }
    const out: { w: string; x: number; y: number }[] = [];
    rows.forEach((row, r) => {
      const total = row.reduce((t, w, i) => t + w.width + (i ? gap : 0), 0);
      let x = W / 2 - total / 2;
      const y = H - s.bottom - lineH / 2 - (rows.length - 1 - r) * (lineH + 4);
      row.forEach((w) => { out.push({ w: w.w, x: x + w.width / 2, y }); x += w.width + gap; });
    });
    return out;
  };
  const band = svgImg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="210"><defs><linearGradient id="b" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${s.band}" stop-opacity="0.92"/><stop offset="0.52" stop-color="${s.band}" stop-opacity="0.7"/><stop offset="1" stop-color="${s.band}" stop-opacity="0"/></linearGradient></defs><rect width="${W}" height="210" fill="url(#b)"/></svg>`,
  );
  return (
    <Node>
      <Img src={band} x={W / 2} y={H - 105} width={W} height={210} />
      {captionLines(p.stopAt).map((l) => {
        const out = (f: number) => 1 - prog(f, l.endAt, l.endAt + 8, EASE.exit);
        return (
          <Node opacity={$((f) => (f >= l.a - 2 && f <= l.endAt + 8 ? out(f) : 0))}>
            {words(l.text).map((wd, i) => {
              const k = (f: number) => prog(f, l.a - 2 + i * 2.5, l.a - 2 + i * 2.5 + 20, outCubic);
              return (
                <Txt
                  text={wd.w}
                  fontFamily={s.font}
                  fontWeight={s.weight}
                  fontSize={s.size}
                  fill={s.color}
                  x={wd.x}
                  y={$((f) => wd.y + lerp(k(f), 26, 0))}
                  opacity={$(k)}
                  filters={$((f) => (k(f) < 0.999 ? [blur((1 - k(f)) * 10)] : []))}
                />
              );
            })}
          </Node>
        );
      })}
    </Node>
  );
}
