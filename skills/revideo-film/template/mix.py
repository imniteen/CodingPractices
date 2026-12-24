"""Build the soundtrack from out/audio.json (written by src/audio.ts), put it under
out/picture.mp4 and normalise to -16 LUFS (two-pass loudnorm). Writes:
  out/<name>.mp4           voice + sound effects + music
  out/<name>-no-music.mp4  voice + sound effects (only when there is music)
Standard library only; needs ffmpeg on PATH.
"""
import json, subprocess, sys

plan = json.load(open('out/audio.json', encoding='utf-8'))
fps, total = plan['fps'], plan['total']
dur = total / fps

def envelope(points):
    """Piecewise-linear volume as an ffmpeg expression of t (seconds)."""
    pts = [(f / fps, v) for f, v in points]
    expr = f'{pts[-1][1]}'
    for (t0, v0), (t1, v1) in reversed(list(zip(pts, pts[1:]))):
        seg = f'({v0}+({v1}-{v0})*(t-{t0})/({t1}-{t0}))'
        expr = f'if(lt(t,{t1}),{seg},{expr})'
    return f'if(lt(t,{pts[0][0]}),{pts[0][1]},{expr})'

def soundtrack(out, music):
    inputs, chains, labels = [], [], []
    def add(path, chain):
        inputs.extend(['-i', path])
        k = len(inputs) // 2 - 1
        chains.append(f'[{k}:a]{chain}[a{k}]')
        labels.append(f'[a{k}]')
    norm = 'aresample=48000,aformat=channel_layouts=stereo'
    for v in plan['voice']:
        ms = round(v['at'] / fps * 1000)
        add(f"public/voice/{v['src']}", f"{norm},atrim=0:{v['frames'] / fps},adelay={ms}|{ms}")
    for x in plan['sfx']:
        ms = round(x['at'] / fps * 1000)
        add(f"public/audio/{x['src']}", f"{norm},atrim=0:6,volume={x['volume']},adelay={ms}|{ms}")
    if music and plan.get('bgm'):
        add(f"public/audio/{plan['bgm']['src']}", f"{norm},atrim=0:{dur},volume='{envelope(plan['bgm']['points'])}':eval=frame")
    graph = ';'.join(chains) + f";{''.join(labels)}amix=inputs={len(labels)}:normalize=0:dropout_transition=0,atrim=0:{dur},apad=whole_dur={dur}[mix]"
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', graph, '-map', '[mix]', '-c:a', 'pcm_s16le', out], check=True)

def master(picture, wav, out):
    probe = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
                           capture_output=True, text=True).stderr
    m = json.loads(probe[probe.rindex('{'):probe.rindex('}') + 1])
    ln = (f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', picture, '-i', wav, '-map', '0:v', '-map', '1:a',
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                    '-af', f'{ln},aresample=48000', '-c:a', 'aac', '-b:a', '192k', '-shortest', out], check=True)

NAME = plan.get('name', 'film')
cuts = [(True, NAME), (False, f'{NAME}-no-music')] if plan.get('bgm') else [(False, NAME)]
for music, name in cuts:
    wav = f'out/{name}.wav'
    soundtrack(wav, music)
    master('out/picture.mp4', wav, f'out/{name}.mp4')
    print('wrote', f'out/{name}.mp4')
