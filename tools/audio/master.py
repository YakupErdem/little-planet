#!/usr/bin/env python3
"""
Cuts, cleans, levels and packs the raw ElevenLabs takes (audio-raw/*.mp3) into public/audio/.

  python3 tools/audio/master.py            needs ffmpeg and numpy

One-shots: every take is split into its separate events, rumble is filtered out, the best variations are kept, levelled to the same
short-term loudness and packed into a few sprite files. Beds: a steady stretch is chosen, slow level drift is evened out and the ends are
cross-faded where the wave lines up, with a little of the loop repeated on both sides so a decoder's delay never reaches the seam.
Each file starts with a marker click so the player can measure the decoder's delay exactly.
"""
import json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from look import load, env, events, SR
RAW, OUT = 'audio-raw', 'public/audio'
lib = json.loads(subprocess.run(['node', '-e', "import('./tools/audio/library.mjs').then(m=>console.log(JSON.stringify(m.LIBRARY)))"], capture_output=True, text=True, check=True).stdout)
BY = {l['id']: l for l in lib}

# id: sprite, highpass Hz, and what differs from the defaults
ONE = {
  'shot': dict(pack='gun', hp=28, stereo=True, max=2.4, match=0.65, drop=60), 'tail': dict(pack='gun', hp=30, stereo=True, max=4.8, drop=70, skip=0.16),
  'bolt': dict(pack='gun', hp=130, gap=0.1), 'click': dict(pack='gun', hp=160, gap=0.1), 'dry': dict(pack='gun', hp=160), 'draw': dict(pack='gun', hp=90, gap=0.5, max=1.5, least=0.2, drop=40),
  'holster': dict(pack='gun', hp=170, gap=0.5, max=1.6, least=0.2, drop=30), 'inspect': dict(pack='gun', hp=130, gap=0.22, max=1.1, least=0.12, keep=8), 'wood': dict(pack='gun', hp=70, gap=0.1), 'casing': dict(pack='gun', hp=180, gap=0.3, max=0.9),
  'cloth': dict(pack='gun', hp=150, gap=0.14, max=0.8, least=0.08, drop=22, keep=6), 'skin': dict(pack='gun', hp=500, gap=0.3, max=0.7, least=0.1, drop=20, chop=0.6),
  'steel': dict(pack='hits', hp=70, max=2.3, drop=55), 'plank': dict(pack='hits', hp=60), 'ceramic': dict(pack='hits', hp=70, max=1.9, drop=50), 'glass': dict(pack='hits', hp=70, max=2.0, drop=50), 'dirt': dict(pack='hits', hp=45), 'turf': dict(pack='hits', hp=45),
  'servo': dict(pack='hits', hp=170, gap=0.4, max=1.2), 'stone': dict(pack='hits', hp=120), 'paper': dict(pack='hits', hp=90), 'splash': dict(pack='hits', hp=90), 'bell': dict(pack='hits', hp=250, max=2.2, gap=0.5), 'tick': dict(pack='hits', hp=150), 'shards': dict(pack='hits', hp=300), 'sherds': dict(pack='hits', hp=250),
  'stepDry': dict(pack='feet', hp=70, gap=0.12, max=0.62, least=0.12, drop=26), 'stepWet': dict(pack='feet', hp=60, gap=0.12, max=0.62, least=0.12, drop=24), 'stepMud': dict(pack='feet', hp=60, gap=0.14, max=0.8, least=0.12), 'stepWater': dict(pack='feet', hp=90, gap=0.12, max=0.7, least=0.12), 'stepGravel': dict(pack='feet', hp=90, gap=0.07, max=0.6, least=0.1, drop=22), 'land': dict(pack='feet', hp=40, max=0.8, least=0.15),
  'breath': dict(pack='feet', hp=220, gap=0.12, max=2.2, least=0.6, drop=26), 'seat': dict(pack='feet', hp=110, gap=0.12, max=0.9, least=0.12, drop=24), 'plate': dict(pack='feet', hp=60, gap=0.12, max=0.6), 'rattle': dict(pack='feet', hp=60, gap=0.15, max=0.8, least=0.12),
  'thunder': dict(pack='sky', hp=24, stereo=True, max=13, drop=60, gap=3), 'engineStart': dict(pack='sky', hp=35, max=4.6, gap=2, whole=True), 'engineStop': dict(pack='sky', hp=35, max=3.0, gap=2, whole=True),
  'robin': dict(pack='sky', hp=1200, gap=0.7, max=3), 'cardinal': dict(pack='sky', hp=1000, gap=0.7, max=3), 'sparrow': dict(pack='sky', hp=1500, gap=0.35, max=3), 'housesparrow': dict(pack='sky', hp=1200, gap=0.5, max=2.4), 'chickadee': dict(pack='sky', hp=1500, gap=0.5, max=2.4), 'meadowlark': dict(pack='sky', hp=1200, gap=0.4, max=2.6, drop=26),
  'dove': dict(pack='sky', hp=260, lp=1500, gap=0.45, max=3, drop=24, least=0.4), 'crow': dict(pack='sky', hp=420, gap=0.6, max=2.4, least=0.3), 'owl': dict(pack='sky', hp=220, lp=1800, gap=1.2, max=5, drop=24, least=0.5), 'bee': dict(pack='sky', hp=90, gap=0.5, max=2.4, least=0.8, drop=26),
}
# beds: seconds to keep, highpass, stereo, and how hard slow drift is evened out (s)
BED = {
  'windSoft': dict(sec=18, hp=60, stereo=True, even=4), 'windTrees': dict(sec=18, hp=60, stereo=True, even=3), 'leaves': dict(sec=14, hp=220, even=3), 'pines': dict(sec=14, hp=160, even=3), 'rainGrass': dict(sec=16, hp=180, stereo=True, even=1.5), 'rainHeavy': dict(sec=16, hp=80, stereo=True, even=1.5),
  'rainWood': dict(sec=14, hp=110, even=2), 'rainMetal': dict(sec=14, hp=160, even=2), 'drips': dict(sec=18, hp=300), 'birds': dict(sec=20, hp=900, stereo=True), 'insects': dict(sec=18, hp=1500), 'night': dict(sec=18, hp=900, stereo=True, even=4), 'country': dict(sec=18, hp=250, stereo=True), 'laundry': dict(sec=18, hp=70),
  'engineIdle': dict(sec=9, hp=38, even=0.8), 'engineRun': dict(sec=7, hp=38, even=0.8, span=(0.3, 9.6)), 'deckWhirr': dict(sec=8, hp=60, even=0.8), 'cutting': dict(sec=14, hp=120, even=1), 'rollGrass': dict(sec=14, hp=45, even=1), 'rollGravel': dict(sec=13, hp=150, even=1, span=(2.8, 21)), 'chimes': dict(sec=20, hp=250), 'rail': dict(sec=12, hp=90, even=0.8),
}

def filt(x, hp=0, lp=0, curve=None):
    n = len(x); m = 1 << int(np.ceil(np.log2(n + SR // 4))); f = np.fft.rfftfreq(m, 1 / SR); g = np.ones_like(f)
    if hp: g *= 1 / np.sqrt(1 + (hp / np.maximum(f, 1e-3)) ** 8)
    if lp: g *= 1 / np.sqrt(1 + (f / lp) ** 6)
    if curve is not None: g = g * curve(f)
    return np.fft.irfft(np.fft.rfft(x, m, axis=0) * g[:, None], m, axis=0)[:n]
def mono(x):
    """the louder side plus the part of the other that agrees with it: summing wide takes would comb them"""
    L, R = x[:, 0], x[:, 1]; c = (L * R).sum() / np.sqrt((L * L).sum() * (R * R).sum() + 1e-20); return (((L + R) / 2) if c > 0.55 else (L if (L * L).sum() > (R * R).sum() else R))[:, None]
def fades(x, a, b):
    n = len(x); i = min(int(a * SR), n // 2); o = min(int(b * SR), n - i - 1); x = x.copy()
    if i > 0: x[:i] *= (0.5 - 0.5 * np.cos(np.pi * np.arange(i) / i))[:, None]
    if o > 0: x[n - o:] *= (0.5 + 0.5 * np.cos(np.pi * np.arange(o) / o))[:, None]
    return x
def loud(x, ms=50): return env(x, ms).max() if len(x) > SR * ms / 1000 else 10 * np.log10((x ** 2).mean() + 1e-12)
def level(x, target=-15.0, ceil=0.84):
    x = x * 10 ** ((target - loud(x, 60)) / 20); p = np.abs(x).max()
    if p > ceil: # soft shoulder first, then scale: transients keep their punch
        k = ceil * 0.7; y = np.where(np.abs(x) > k, np.sign(x) * (k + (ceil - k) * np.tanh((np.abs(x) - k) / (ceil - k) / 1.6) ), x); x = y if p < ceil * 1.7 else x * (ceil / p)
    return x

# Sounds that must land on an animation frame start at the strike itself, not at the small noises before it.
SNAP = {'shot': 0.5, **{k: 0.24 for k in 'bolt click dry wood casing plank stone dirt splash paper tick steel ceramic glass land'.split()}}
def cuts(id, o):
    files = [f'{RAW}/{f}' for f in sorted(os.listdir(RAW)) if f[:-4].rstrip('abcd') == id or f[:-4] == id or (f.startswith(id + '_') and f[len(id) + 1].isdigit())]
    got = []
    for p in files:
        x = load(p); x = x if o.get('stereo') else mono(x); x = filt(x, o['hp'], o.get('lp', 0))
        if o.get('whole'): ev, fl = [(events(x, 9, 0.05, 40)[0][0][0], len(x) / SR, 0)], -80
        else: ev, fl, _ = events(x, o.get('gap', 0.16), o.get('least', 0.05), o.get('drop', 34))
        single = BY[id]['kind'] == 'single'
        if single and not o.get('whole'): ev = [max(ev, key=lambda e: e[2])]
        if o.get('chop'): ev = [(a + k * o['chop'], min(b, a + (k + 1) * o['chop']), c) for a, b, c in ev for k in range(max(1, int((b - a) / o['chop'])))]
        for i, (a, b, pk) in enumerate(ev):
            nxt = len(x) / SR if single or i + 1 >= len(ev) else ev[i + 1][0] - 0.03; e = env(x, 10)
            while b < min(nxt, len(x) / SR - 0.02, a + o.get('max', 1.0)) and e[min(len(e) - 1, int(b * 100))] > fl + 4: b += 0.01 # let it ring out
            b = min(b, a + o.get('max', 1.0)); s0 = int(a * SR)
            seg = x[max(0, s0 - int(0.05 * SR)):int((b) * SR)]; pkv = np.abs(seg).max(); on = int(np.argmax(np.abs(seg).max(axis=1) > pkv * SNAP.get(id, 0.12 if single else 0.05))); pre = int((0.0015 if id == 'shot' else 0.005) * SR); seg = seg[max(0, on - pre):]
            if o.get('skip'): seg = seg[int(o['skip'] * SR):] # an echo without its first knock
            if len(seg) < max(0.03, 0.8 * o.get('least', 0)) * SR: continue
            edge = (a < 0.02 and not single) or (b > len(x) / SR - 0.03 and not single and pk > fl + 14 and e[-3] > fl + 10)
            got.append(dict(x=seg, len=len(seg) / SR, pk=pk, snr=pk - fl, edge=edge, src=os.path.basename(p)))
    keep = o.get('keep', BY[id]['keep'])
    if len(got) > keep:
        ml, mp = np.median([g['len'] for g in got]), np.median([g['pk'] for g in got])
        for g in got: g['bad'] = (30 if g['edge'] else 0) + abs(np.log2(g['len'] / ml)) * 6 + abs(g['pk'] - mp) * 0.7 - 0.25 * min(50, g['snr'])
        got = sorted(got, key=lambda g: g['bad'])[:keep]
    if o.get('match'): # the same rifle every time: pull each take part of the way to the common colour
        edges = np.geomspace(40, 16000, 12); mid = np.sqrt(edges[1:] * edges[:-1]); S = []
        for g in got:
            y = g['x'][:int(0.35 * SR)].mean(axis=1); P = np.abs(np.fft.rfft(y, SR)) ** 2; S.append([10 * np.log10(P[int(a):int(b)].sum() + 1e-9) for a, b in zip(edges, edges[1:])])
        S = np.array(S); S -= S.mean(axis=1, keepdims=True); ref = np.median(S, axis=0)
        for g, s in zip(got, S):
            d = np.clip((ref - s) * o['match'], -8, 8); g['x'] = filt(g['x'], curve=lambda f: 10 ** (np.interp(np.log(np.maximum(f, 1)), np.log(mid), d) / 20))
    out = []
    for g in got: out.append((level(fades(g['x'], 0.0004 if id == 'shot' else 0.003, min(0.35 if id not in ('tail', 'thunder') else 1.5, g['len'] * 0.45)), -13.0 if id == 'shot' else -16.0), g['src'], g['snr']))
    return out

PAD = 0.14
def bed(id, o):
    x = load(f'{RAW}/{id}.mp3'); x = x if o.get('stereo') else mono(x); x = filt(x, o['hp'])
    if 'span' in o: x = x[int(o['span'][0] * SR):int(o['span'][1] * SR)]
    if o.get('even'):
        w = int(o['even'] * SR); p = (x ** 2).mean(axis=1); c = np.cumsum(np.pad(p, (w, w), mode='reflect')); r = np.sqrt((c[2 * w:] - c[:-2 * w]) / (2 * w))[:len(x)]; g = np.clip(np.median(r) / (r + 1e-9), 0.4, 2.5); x = x * g[:, None]
    X = int(min(1.2, o['sec'] * 0.1) * SR); L0 = min(int(o['sec'] * SR), len(x) - X - SR // 2); best = (-9, L0); head = x[:X, 0]
    span = SR // 2; a = x[L0 - span:L0 + span + X, 0]; n = 1 << int(np.ceil(np.log2(len(a) + X))); cc = np.fft.irfft(np.fft.rfft(a, n) * np.conj(np.fft.rfft(head, n)), n)[:2 * span]
    en = np.concatenate([[0], np.cumsum(a ** 2)]); en = np.sqrt(np.maximum(1e-12, en[X:X + 2 * span] - en[:2 * span])); q = cc / (en * np.sqrt((head ** 2).sum()) + 1e-12); k = int(np.argmax(q)); L = L0 - span + k; rho = max(0.0, float(q[k]))
    t = np.linspace(0, 1, X)[:, None]; # constant power for unrelated ends, constant voltage for matching ones
    fa, fb = np.sin(t * np.pi / 2) ** 2, np.cos(t * np.pi / 2) ** 2; nrm = np.sqrt(fa ** 2 + fb ** 2 + 2 * rho * fa * fb); y = x[:L].copy(); y[:X] = (x[:X] * fa + x[L:L + X] * fb) / nrm
    y = y * 10 ** ((-20 - 10 * np.log10((y ** 2).mean() + 1e-12)) / 20); pk = np.abs(y).max(); y = np.where(np.abs(y) > 0.6, np.sign(y) * (0.6 + 0.3 * np.tanh((np.abs(y) - 0.6) / 0.3)), y)
    n = int(PAD * SR); return np.concatenate([y[-n:], y, y[:n]]), L / SR, rho, pk

MARK = 0.05 # where the marker click sits
def write(name, x, kbps):
    c = x.shape[1]; head = np.zeros((int(0.1 * SR), c)); m = int(MARK * SR); head[m:m + 3] = 0.9
    p = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(c), '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', '-compression_level', '0', f'{OUT}/{name}.mp3'], input=np.concatenate([head, x]).astype(np.float32).tobytes()); assert p.returncode == 0

os.makedirs(OUT, exist_ok=True); [os.remove(f'{OUT}/{f}') for f in os.listdir(OUT) if f.endswith(('.mp3', '.json'))]
index = dict(mark=MARK, sprites={}, beds={}); packs = {}; sources = {}
for id, o in ONE.items():
    got = cuts(id, o); sources[id] = [s for _, s, _ in got]; print(f"{id:12s} {len(got)}/{BY[id]['keep']}{'  SHORT' if len(got) < BY[id]['keep'] else ''}  " + ' '.join(f'{len(x)/SR:.2f}s' for x, _, _ in got) + '   snr ' + ' '.join(f'{s:.0f}' for _, _, s in got))
    packs.setdefault(o['pack'] + ('St' if o.get('stereo') else ''), []).append((id, [x for x, _, _ in got]))
for name, items in packs.items():
    t = 0.1; parts = []; ch = 2 if name.endswith('St') else 1; idx = {}
    for id, xs in items:
        idx[id] = []
        for x in xs: idx[id].append([round(t, 5), round(len(x) / SR, 4)]); gap = np.zeros((int(0.06 * SR), ch)); parts += [x, gap]; t += (len(x) + len(gap)) / SR
    write(name, np.concatenate(parts), 160 if ch == 2 else 112); index['sprites'][name] = idx
for id, o in BED.items():
    y, L, rho, pk = bed(id, o); write(id, y, 128 if o.get('stereo') else 80); index['beds'][id] = [round(0.1 + PAD / 2, 5), round(L, 6)]; print(f'bed {id:12s} {L:5.2f} s, seam match {rho:.2f}, peak before shoulder {pk:.2f}')
json.dump(index, open(f'{OUT}/library.json', 'w'), separators=(',', ':'))
print(sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'kB in', len(os.listdir(OUT)), 'files')
