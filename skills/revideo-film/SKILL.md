---
name: revideo-film
description: Make a narrated explainer or product film as code with Revideo (MIT licence), a local Kokoro voice and an ffmpeg sound mix. The voice is recorded first and the picture is timed to its words. Use when the user asks for a narrated video, an explainer film, an animated walkthrough or a voice-over video rendered to MP4, or wants a Remotion-free (MIT-licensed) video pipeline.
license: MIT
---

# revideo-film

A small, complete pipeline for narrated films:

1. **Script**: one scene per line in `narration.txt`.
2. **Voice**: `record.py` reads it with Kokoro (voice `af_heart`) and writes one WAV per scene plus `src/timings.json`, with every word's start and end.
3. **Picture**: a Revideo scene, timed from those words, rendered to `out/picture.mp4`.
4. **Sound**: `mix.py` lays voice, sound effects and music at the same frames, then runs two-pass loudnorm to −16 LUFS.

The picture follows the voice, never the other way round. Re-record a line and every beat on it moves with it.

## Before you start

You need: Node.js 20+, ffmpeg/ffprobe, espeak-ng, and the Kokoro voice environment at `~/video-voice`. If that environment is missing, set it up as follows. Use Python 3.12, because Kokoro does not install on 3.13 or later.

macOS or Linux:

```bash
brew install espeak-ng ffmpeg uv   # or the system's package manager
mkdir -p ~/video-voice && cd ~/video-voice
uv venv --python 3.12 --seed
uv pip install --exclude-newer 2025-06-01 "kokoro>=0.9.4" soundfile
```

Windows (PowerShell; open a new terminal after winget so PATH picks up the tools):

```powershell
winget install -e --id Gyan.FFmpeg; winget install -e --id astral-sh.uv; winget install -e --id eSpeak-NG.eSpeak-NG
mkdir $HOME\video-voice -Force; cd $HOME\video-voice
uv venv --python 3.12 --seed
uv pip install --exclude-newer 2025-06-01 "kokoro>=0.9.4" soundfile
```

The voice's Python is `~/video-voice/.venv/bin/python` on macOS and Linux and `~\video-voice\.venv\Scripts\python.exe` on Windows. Below, `<voice-python>` means that path.

Keep `--exclude-newer`: without it a newer PyTorch breaks Kokoro (`torch.jit` has no attribute `script`). The first recording downloads the model (about 330 MB).

## Workflow

1. **Understand the subject.** Read the product, plan or code the film is about. Pull its design tokens (colours, fonts, radii) into `src/theme.ts`. The film should look like the product.
2. **Write the script.** About 140 words a minute of calm speech. One scene per line. Show it to the user before recording when they are involved; otherwise go on.
3. **Make the project:** `node ~/.claude/skills/revideo-film/scripts/new-film.mjs <folder>` (any system; `new-film.sh` does the same), then put the script in `narration.txt`.
4. **Record:** `<voice-python> record.py`. Spell names the way they should be *said*. Use `DISPLAY` in `record.py` to show the real spelling in captions (for example `("Kwik", "Qwik")`). Write acronyms as one word if the voice pauses between letters ("API", not "A P I").
5. **Pin beats** in `src/beats.ts` with `w(shot, 'word')`. `w` throws if the word is not spoken, so a script change can't silently break the timing. Tune pacing in `PACE` (`src/lib/timeline.ts`). Give a longer `tailAt` to a shot that ends on something to read.
6. **Design, then draw** (see "Design first" below). Sketch the whole film as one picture before writing scene code, then build it in `src/scenes/` from the parts in `src/lib/kit.tsx` and `src/lib/frame.tsx`. Replace the sample film, keeping its pattern.
7. **Render the picture:** `npm run picture` (it first runs `npm run check`, which fails at once if a pinned word is not spoken). It takes about a minute for two minutes of film.
8. **Check frames:** `ffmpeg -ss <s> -i out/picture.mp4 -frames:v 1 frame.png` at each shot's key moment, and look at them. Fix and re-render until clean.
9. **Sound:** list sound effects and optional music in `src/audio.ts` (files go in `public/audio/`), then `npm run sound`. You get `out/<name>.mp4` and, with music, `out/<name>-no-music.mp4`. Both come out at −16 LUFS with peaks under −1.5 dBFS.
10. **Final check.** Before handing over, have a fresh-context subagent review frames and the brief. Report honestly what was checked and what was not (for example, "nobody has listened to it end to end").

## Design first

The parts make a film look finished; the design makes it explain. A row of labelled cards per line is a slideshow. Do this before any scene code:

1. **Theme from the product.** Fill `src/theme.ts` with the product's own tokens: ground, surface, subtle, line, text, text2, muted, accent, accent2, warn; its display, body and mono fonts; `SERIES` for actors. Every part reads only these names. Keep the brand's logo in the film's own scene files, never in `src/lib`.
2. **One world, not slides.** Draw one diagram on a 1920×1080 canvas that grows scene by scene: things appear, move, merge, dim and light up as the voice names them. Write fixed boxes for every element in a `layout.ts` (x, y, w, h), so scenes share the same places.
3. **Picture the sentence.** For each line, decide what a viewer should see change. "Each customer runs its own setup" → four identical panels of App/API/Database/Storage cells. "They share one app" → those App and API cells fly up and merge into two wide bars (`lerpBox`). "Its own database, vault, bucket and key" → each column fills with those cells, each lighting as it is named.
4. **Pin every change to a word** (`w()`), and give each scene one main change.
5. **Check still frames against the sketch** before sound.

Parts (`src/lib/kit.tsx`, `src/lib/frame.tsx`):

- `Panel`: a rounded box with a dot, title and small-caps line (an actor: a customer, a service).
- `Cell`: icon, label and small-caps line in a box; its box may change over time, so cells can fly and merge.
- `Bar`: a wide shared layer ("Web app · SHARED BY EVERYONE").
- `Chip` + `chipText`: small status labels, with tones `neutral`, `accent`, `accent2`, `warn` and `muted`.
- `Icon` / `ICONS`: plain 24-grid line icons (app, api, database, vault, bucket, key, person, shield, check, cross, clock, globe, card, bank and more). Add your own paths.
- `Draw` (in `draw.tsx`): a line or box outline that draws itself; with `elbow()` it wires one box to another, and with `roundRectPath()` it draws an outline.
- `edge` / `glow` / `pulse` / `dimWin`: emphasis and dimming. Light one thing at a time.
- `Ground`: canvas, dot grid, two soft lights. `Chrome`: a chapter label per shot plus a brand slot. `Camera` + `between`: push in and out of parts of the world. `Closing`: a mark, a word mark and a tagline.
- Text styles: `disp`, `bodyT`, `mono` (small caps; write the text with `UP()`), and `code`.

## Rules for the scene code (Revideo quirks this template already solves)

- **One frame clock.** `run(TOTAL, fonts)` sets `F` each frame. Make every changing prop a function of the frame: `opacity={$((f) => ...)}`. Never use `Date.now()` or `Math.random()`; use `rand(seed)` from `lib/motion.ts`. Any frame must render the same on its own.
- **Top-left coordinates.** The root `<Node x={-960} y={-540}>` makes x/y pixels from the top-left. For boxes use `place(box)`, which centres Revideo shapes on a top-left box. Use `offset={[-1, -1]}` to anchor a node by its corner.
- **Changing text goes through `liveText`.** `<Txt text={$(...)}>` fails while drawing ("The scene is not available in the current context"). Use `<Txt {...liveText((f) => ...)} />`.
- **Filters are factories.** Write `filters={[blur(px)]}`, imported from `@revideo/2d`, never plain objects.
- **Flex layout swallows shapes.** Inside a `layout` container, every `Path`, `Circle` or `Rect` becomes a flex item. A drawing such as a logo or a ring placed inside a layout needs `layout={false}` on its shapes. `Draw` already sets it.
- **CSS has no equivalent here.** For gradients, dot grids and icons, use SVG images: `svgImg(...)` and `icon(paths, color, size)`.
- **Fonts are local.** Install them with `@fontsource/*`, import them in `project.tsx`, and list them in `FONTS_TO_LOAD` so rendering waits for them. Revideo cannot uppercase text with CSS: write labels in capitals.
- **Telemetry is off.** `render.ts` sets `DISABLE_TELEMETRY=true` (Revideo otherwise posts to PostHog). Keep it.
- **Windows.** The npm scripts use no shell syntax, so they run under cmd, PowerShell and bash alike; `py.mjs` finds Python 3 (`python3`, `python` or `py -3`). `render.ts` drops Revideo's `--single-process` Chrome flag on Windows, where it crashes the page ("Navigating frame was detached"). Keep both.
- `renderVideo` renders the whole project. To check one moment, extract a frame from the render rather than trying a range.

## Craft

- One idea per shot. Let a key frame hold at least a second before moving on.
- Entrances rise and fade (`rise`). Emphasis is a single `pulse`, not a glow on everything. Exits use `EASE.exit`.
- Captions come from the voice timings (`<Captions>`). Stop them before a closing title with `stopAt`.
- Keep sound effects sparse and on beats; music sits about 13 dB under the voice. Sound files must be licensed for the use; credit CC-BY files where the film is published.

## Files

```
template/
  narration.txt        script, one scene per line (sample)
  record.py            Kokoro → public/voice/*.wav + src/timings.json
  render.ts            Revideo → out/picture.mp4
  mix.py               voice + sfx + music → out/<name>.mp4, −16 LUFS
  py.mjs               runs mix.py with this system's Python 3
  src/project.tsx      size, fps, fonts
  src/theme.ts         the film's tokens (replace with the product's)
  src/beats.ts         moments pinned to spoken words
  src/audio.ts         sound plan → out/audio.json
  src/scenes/film.tsx  the picture (sample: four steps, a timer, a close)
  src/lib/             reuse as is:
    clock, motion, timeline   frame clock, easing, word-pinned timing
    draw                      place, Draw, svgImg, measure
    kit                       Panel, Cell, Bar, Chip, Icon, text styles
    frame                     Ground, Chrome, Camera, Closing
    captions                  word-by-word captions from the voice
scripts/new-film.mjs   copy the template and install packages (new-film.sh wraps it)
```
