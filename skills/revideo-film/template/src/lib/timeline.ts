// The one timeline. Every shot's length comes from its recorded voice clip
// (src/timings.json, written by record.py), so the picture follows the voice.
// Beats, captions and sound effects are all derived from SHOTS.
import timings from '../timings.json';

export const FPS = 30;

/** Pacing. Tune per film; TAIL_AT gives a longer hold after a given shot (0-based). */
export const PACE = {
  leadFirst: 24, // picture before the first word
  lead: 6, // picture before each later shot's voice
  tail: 8, // breath after each line
  tailLast: 100, // the closing frame holds over three seconds
  tailAt: {} as Record<number, number>,
};

type Word = { text: string; start: number; end: number };
type Sentence = { text: string; start: number; end: number };
export type Shot = { i: number; from: number; dur: number; voiceAt: number; voiceFrames: number; words: Word[]; sentences: Sentence[] };

let cursor = 0;
export const SHOTS: Shot[] = timings.scenes.map((s, idx, all) => {
  const lead = idx === 0 ? PACE.leadFirst : PACE.lead;
  const tail = idx === all.length - 1 ? PACE.tailLast : PACE.tailAt[idx] ?? PACE.tail;
  const voiceFrames = Math.ceil(s.duration * FPS);
  const shot = { i: idx, from: cursor, dur: lead + voiceFrames + tail, voiceAt: cursor + lead, voiceFrames, words: s.words, sentences: s.sentences };
  cursor += shot.dur;
  return shot;
});
export const TOTAL = cursor;

/** Global frame at `sec` seconds into shot `i`'s voice. */
export const at = (i: number, sec: number) => SHOTS[i].voiceAt + Math.round(sec * FPS);

/** Global frame where the `nth` time `word` is spoken in shot `i` (case-insensitive). Throws if it is not said. */
export const w = (i: number, word: string, nth = 0, edge: 'start' | 'end' = 'start') => {
  const hit = SHOTS[i].words.filter((x) => x.text.toLowerCase() === word.toLowerCase())[nth];
  if (!hit) throw new Error(`word "${word}" #${nth} not in shot ${i + 1}`);
  return SHOTS[i].voiceAt + Math.round(hit[edge] * FPS);
};
