// The sample film: three shots, each drawn to its own line of narration.
// Pattern to keep: one scene, one frame clock, every prop a function of the
// frame, every moment pinned to a word in beats.ts.
import { Circle, Layout, Node, Rect, Txt, makeScene2D } from '@revideo/2d';
import { A } from '../beats';
import { Captions } from '../lib/captions';
import { $, liveText, run } from '../lib/clock';
import { Draw, place } from '../lib/draw';
import { EASE, inOutCubic, lerp, prog, pulse, rise } from '../lib/motion';
import { TOTAL } from '../lib/timeline';
import { C, FONT, FONTS_TO_LOAD, alpha } from '../theme';

const STEPS = ['Script', 'Voice', 'Picture', 'Sound'];
const box = (i: number) => ({ x: 270 + i * 360, y: 430, w: 300, h: 150 });
const stepAt = () => [A.script, A.voice, A.picture, A.sound];

function Title() {
  const st = (f: number) => rise(f, 10, 18, 24);
  const out = (f: number) => 1 - prog(f, A.s[1] - 10, A.s[1], EASE.exit);
  return (
    <Txt
      text="How a narrated film is made"
      fontFamily={FONT.body}
      fontWeight={700}
      fontSize={72}
      letterSpacing={-1.5}
      fill={C.text}
      x={960}
      y={$((f) => 260 + st(f).dy)}
      opacity={$((f) => st(f).opacity * out(f))}
    />
  );
}

function Steps() {
  return (
    <Node>
      {STEPS.map((label, i) => {
        const at = () => stepAt()[i];
        const st = (f: number) => rise(f, at(), 14, 20);
        const hi = (f: number) => pulse(f, at(), 10);
        return (
          <Rect
            layout
            direction="column"
            justifyContent="center"
            alignItems="center"
            gap={10}
            {...place(box(i), (f) => st(f).dy)}
            fill={C.surface}
            radius={16}
            lineWidth={2}
            stroke={$((f) => (hi(f) > 0.01 ? alpha(C.accent, 0.4 + 0.6 * hi(f)) : C.line))}
            shadowBlur={$((f) => 30 * hi(f))}
            shadowColor={$((f) => alpha(C.accent, 0.3 * hi(f)))}
            opacity={$((f) => (f < at() - 1 ? 0 : st(f).opacity))}
          >
            <Txt text={`0${i + 1}`} fontFamily={FONT.body} fontWeight={500} fontSize={20} letterSpacing={2} fill={C.text2} />
            <Txt text={label} fontFamily={FONT.body} fontWeight={600} fontSize={40} fill={C.text} />
          </Rect>
        );
      })}
      {[0, 1, 2].map((i) => {
        const a = box(i), b = box(i + 1);
        const y = a.y + a.h / 2;
        return (
          <Draw
            d={`M ${a.x + a.w + 8} ${y} L ${b.x - 8} ${y}`}
            p={(f) => prog(f, stepAt()[i + 1] - 14, stepAt()[i + 1], inOutCubic)}
            color={C.accent}
            width={3}
            pen
          />
        );
      })}
    </Node>
  );
}

/** A timer that counts the voice's seconds while shot 2 explains the timing. */
function Timer() {
  const st = (f: number) => rise(f, A.lasts, 12, 12);
  const secs = (f: number) => Math.max(0, Math.min(f, A.s[2]) - A.voice) / 30;
  return (
    <Layout
      layout
      direction="row"
      alignItems="center"
      gap={14}
      x={960}
      y={$((f) => 680 + st(f).dy)}
      opacity={$((f) => (f < A.lasts - 1 ? 0 : st(f).opacity * (1 - prog(f, A.picture, A.picture + 12))))}
    >
      <Circle size={14} fill={C.accent} />
      <Txt {...liveText((f) => `Line 2 · ${secs(f).toFixed(1)} s`)} fontFamily={FONT.body} fontWeight={500} fontSize={30} fill={C.text2} />
    </Layout>
  );
}

/** Closing: everything settles and one line holds. */
function Close() {
  const p = (f: number) => prog(f, A.sound + 30, A.sound + 54, EASE.rise);
  return (
    <Txt
      text="Picture follows the voice."
      fontFamily={FONT.body}
      fontWeight={600}
      fontSize={56}
      fill={C.accent}
      x={960}
      y={$((f) => 760 + lerp(p(f), 20, 0))}
      opacity={$(p)}
    />
  );
}

export default makeScene2D('film', function* (view) {
  // Move the origin to the top-left: every x/y below is CSS-style pixels.
  view.add(
    <Node x={-960} y={-540}>
      <Title />
      <Steps />
      <Timer />
      <Close />
      <Captions style={{ font: FONT.body, weight: 500, size: 40, color: C.text, band: C.ground, side: 150, bottom: 40 }} />
    </Node>,
  );
  yield* run(TOTAL, FONTS_TO_LOAD);
});
