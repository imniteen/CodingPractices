// The frame clock. The scene sets F once per frame; every prop that changes
// over time is a function of F(), so any frame can be rendered on its own.
import type { Txt } from '@revideo/2d';
import { createSignal } from '@revideo/core';

export const F = createSignal(0);
export type Fn<T> = (f: number) => T;

/** Wrap a function of the frame as a Revideo signal value: `opacity={$((f) => ...)}`. */
export const $ = <T,>(fn: Fn<T>) => () => fn(F());

// Text that changes over time must be set from the frame loop: Revideo builds
// a text's leaves when it is read, and a lazy read while drawing has no scene
// ("The scene is not available in the current context").
export const LIVE: Array<(f: number) => void> = [];
/** Spread onto a <Txt>: `<Txt {...liveText((f) => String(count(f)))} />`. */
export const liveText = (fn: Fn<string>) => ({
  text: fn(0),
  ref: (n: Txt) => {
    if (n) LIVE.push((f) => n.text(fn(f)));
  },
});

/** The scene body: wait for fonts, then step the clock once per frame. */
export function* run(total: number, fonts: string[] = []) {
  yield document.fonts.ready;
  yield Promise.all(fonts.map((font) => document.fonts.load(font)));
  for (let i = 0; i < total; i++) {
    F(i);
    for (const set of LIVE) set(i);
    yield;
  }
}
