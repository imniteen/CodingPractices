// Every moment in the picture, pinned to a spoken word (global frames).
// Built from the voice timings only: re-record the voice and this follows.
import { SHOTS, w } from './lib/timeline';

export const A = {
  s: SHOTS.map((s) => s.from), // first frame of each shot
  script: w(0, 'script'),
  line: w(0, 'line'),
  voice: w(1, 'voice'),
  lasts: w(1, 'lasts'),
  picture: w(2, 'picture'),
  sound: w(2, 'sound'),
};
