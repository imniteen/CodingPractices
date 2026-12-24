// The sound plan, from the same beats as the picture: where each voice clip
// starts, the sound effects (frame, file in public/audio, volume) and an
// optional music bed with its volume envelope (frame, volume) points.
// Running this file writes out/audio.json (`npm run check` and `npm run sound`
// both run it); `npm run sound` then runs mix.py.
import { mkdirSync, writeFileSync } from 'node:fs';
import { A } from './beats';
import { SHOTS, TOTAL } from './lib/timeline';

const NAME = 'film'; // output: out/<NAME>.mp4 (and -no-music when there is music)

// e.g. { at: A.picture, src: 'whoosh.mp3', volume: 0.2 }
const SFX: { at: number; src: string; volume: number }[] = [];

// e.g. { src: 'music.mp3', points: [[0, 0], [30, 0.03], [TOTAL - 50, 0.03], [TOTAL - 1, 0]] }
const BGM: { src: string; points: number[][] } | null = null;

void A;
const voice = SHOTS.map((s) => ({ at: s.voiceAt, src: `scene-${String(s.i + 1).padStart(2, '0')}.wav`, frames: s.voiceFrames + 4 }));
const plan = { name: NAME, fps: 30, total: TOTAL, voice, sfx: SFX.map((x) => ({ ...x, at: Math.max(0, x.at) })), bgm: BGM };
mkdirSync('out', { recursive: true });
writeFileSync('out/audio.json', JSON.stringify(plan, null, 1));
