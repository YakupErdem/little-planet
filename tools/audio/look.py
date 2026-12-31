"""Measures raw takes: python3 tools/audio/look.py audio-raw/x.mp3 ...  (peak, loudness, clipping, silence, events, bandwidth, left/right)"""
import subprocess, sys, os
import numpy as np
SR = 44100
def load(p):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(r, np.float32).reshape(-1, 2).astype(np.float64)
def env(x, ms=10):
    n = int(SR * ms / 1000); m = x.reshape(len(x), -1); k = len(m) // n
    return 10 * np.log10((m[:k * n].reshape(k, n, -1) ** 2).mean(axis=(1, 2)) + 1e-12)
def events(x, gap=0.16, least=0.05, drop=34, ms=5):
    """(start, end, peak dB) of separate sounds; the floor adapts to the noise of the take"""
    e = env(x, ms); top = e.max(); floor = np.percentile(e, 12); th = max(top - drop, floor + 9)
    on = e > th; out = []; i = 0; g = int(gap * 1000 / ms)
    while i < len(on):
        if not on[i]: i += 1; continue
        j = i; last = i
        while j < len(on) and j - last <= g:
            if on[j]: last = j
            j += 1
        if (last - i) * ms / 1000 >= least or e[i:last + 1].max() > top - 14: out.append((i * ms / 1000, (last + 1) * ms / 1000, e[i:last + 1].max()))
        i = last + 1
    return out, floor, th
def bands(x):
    m = x.mean(axis=1) if x.ndim > 1 else x; f = np.fft.rfftfreq(len(m), 1 / SR); s = np.abs(np.fft.rfft(m)) ** 2; t = s.sum() + 1e-20
    edges = [0, 80, 250, 1000, 4000, 9000, 22050]; return [round(100 * s[(f >= a) & (f < b)].sum() / t) for a, b in zip(edges, edges[1:])]
if __name__ == '__main__':
    print(f"{'take':16s} {'sec':>5} {'peak':>5} {'rms':>6} {'clip':>4} {'floor':>6} {'silent%':>7} {'L/R':>5} {'corr':>5}  bands<80|250|1k|4k|9k|  events")
    for p in sys.argv[1:]:
        x = load(p); e = env(x); ev, fl, th = events(x); L, R = x[:, 0], x[:, 1]
        cc = float((L * R).sum() / (np.sqrt((L * L).sum() * (R * R).sum()) + 1e-12))
        print(f"{os.path.basename(p)[:-4]:16s} {len(x)/SR:5.1f} {20*np.log10(np.abs(x).max()+1e-9):5.1f} {10*np.log10((x**2).mean()+1e-12):6.1f} {int((np.abs(x)>0.999).sum()):4d} {fl:6.0f} {100*(e<-60).mean():7.0f} {10*np.log10(((L**2).mean()+1e-12)/((R**2).mean()+1e-12)):5.1f} {cc:5.2f}  {'|'.join(map(str,bands(x)))}  " + ' '.join(f'{a:.2f}-{b:.2f}' for a, b, _ in ev[:9]))
