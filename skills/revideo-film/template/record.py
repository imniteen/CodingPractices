"""Record the narration with Kokoro (voice af_heart) and keep word timings.

Run from this folder with the voice environment:
    ~/video-voice/.venv/bin/python record.py              (macOS, Linux)
    ~/video-voice/.venv/Scripts/python.exe record.py      (Windows)

Reads narration.txt (one scene per line). Writes public/voice/scene-NN.wav and
src/timings.json: each scene's length and the start and end of every sentence,
so the picture and the captions follow the voice.
"""
import json
import re

import soundfile as sf
import torch
from kokoro import KPipeline

RATE = 24000
VOICE = "af_heart"

# The voice reads the phonetic form; the screen shows the real name.
# Edit for names the voice says one way and the screen shows another,
# e.g. [("Kwik", "Qwik")] if the script spells a brand phonetically.
DISPLAY: list[tuple[str, str]] = []

pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
lines = [l.strip() for l in open("narration.txt", encoding="utf-8").read().splitlines() if l.strip()]

scenes = []
for n, line in enumerate(lines, 1):
    pieces, words, offset = [], [], 0.0
    for result in pipeline(line, voice=VOICE):
        audio = torch.as_tensor(result.audio)
        for tok in result.tokens or []:
            if tok.start_ts is None or tok.end_ts is None:
                continue
            words.append({
                "text": tok.text,
                "ws": tok.whitespace,
                "start": round(offset + tok.start_ts, 3),
                "end": round(offset + tok.end_ts, 3),
            })
        pieces.append(audio)
        offset += audio.shape[0] / RATE
    sf.write(f"public/voice/scene-{n:02d}.wav", torch.cat(pieces).cpu().numpy(), RATE)

    # Group words into sentences on . ? !
    sentences, cur = [], []
    for w in words:
        cur.append(w)
        if w["text"] in {".", "?", "!"}:
            sentences.append(cur)
            cur = []
    if cur:
        sentences.append(cur)
    out = []
    for s in sentences:
        text = "".join(w["text"] + w["ws"] for w in s).strip()
        for a, b in DISPLAY:
            text = text.replace(a, b)
        text = re.sub(r"\s+([,.!?])", r"\1", text)
        out.append({"text": text, "start": s[0]["start"], "end": s[-1]["end"]})
    plain = [{"text": w["text"], "start": w["start"], "end": w["end"]}
             for w in words if w["text"] not in {".", ",", "?", "!", ";", ":"}]
    scenes.append({"scene": n, "duration": round(offset, 3), "sentences": out, "words": plain})
    print(f"scene {n:02d}: {offset:6.2f}s, {len(out)} sentences")

json.dump({"rate": RATE, "voice": VOICE, "scenes": scenes}, open("src/timings.json", "w", encoding="utf-8"), indent=1)
print("total", round(sum(s["duration"] for s in scenes), 2), "s")
