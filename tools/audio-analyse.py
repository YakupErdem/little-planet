"""Measurements for tools/audio-render.mjs: python3 tools/audio-analyse.py a.wav b.wav   (numpy + ffmpeg)."""
import sys, re, subprocess, numpy as np
np.seterr(all='ignore')
def load(p):
    b = open(p, 'rb').read(); return np.frombuffer(b[44:], '<f4').reshape(-1, 2).astype(float), 48000
print(f"{'scene':20}{'LUFS':>7}{'LRA':>6}{'peak':>7}{'crest':>7}{'DC':>9}{'centroid':>9}{'<150':>6}{'-600':>6}{'-2.5k':>6}{'-8k':>6}{'>8k':>6}{'nan':>5}{'zero%':>7}{'loop':>16}")
for p in sys.argv[1:]:
    x, sr = load(p); m = x.mean(1); name = p.split('/')[-1][:-4]
    e = subprocess.run(['ffmpeg', '-hide_banner', '-i', p, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    I = re.findall(r'I:\s+(-?[\d.]+|-inf) LUFS', e)[-1]; L = re.findall(r'LRA:\s+([\d.]+)', e)[-1]
    n = 8192; w = np.hanning(n); seg = np.lib.stride_tricks.sliding_window_view(m, n)[::n // 2]; S = (np.abs(np.fft.rfft(seg * w, axis=1)) ** 2); P = S.mean(0); f = np.fft.rfftfreq(n, 1 / sr)
    tot = P[f > 20].sum() + 1e-30; band = [100 * P[(f >= a) & (f < b)].sum() / tot for a, b in ((20, 150), (150, 600), (600, 2500), (2500, 8000), (8000, 24000))]
    cen = (P * f)[f > 20].sum() / tot
    # loop detector: autocorrelation of the log-energy envelope at 100 Hz, lags 0.7..half length, on residual of a slow trend
    h = 480; env = np.log(np.maximum((m[:len(m) // h * h].reshape(-1, h) ** 2).mean(1), 1e-12)); k = 101; env = env - np.convolve(env, np.ones(k) / k, 'same'); env = env[k:-k] - env[k:-k].mean()
    F = np.fft.rfft(env, 2 * len(env)); ac = np.fft.irfft(np.abs(F) ** 2)[:len(env)]; ac = ac / (ac[0] + 1e-20) * len(env) / np.maximum(1, len(env) - np.arange(len(env)))
    a, b = 70, len(env) // 2; i = a + int(np.argmax(ac[a:b])); pk = np.abs(x).max(); rms = np.sqrt((x ** 2).mean())
    z = 100 * (np.abs(m[:len(m) // h * h].reshape(-1, h)).max(1) < 1e-6).mean()
    print(f"{name:20}{I:>7}{L:>6}{20*np.log10(pk+1e-9):7.1f}{20*np.log10(pk/(rms+1e-12)):7.1f}{x.mean():9.1e}{cen:9.0f}" + ''.join(f'{b:6.0f}' for b in band) + f"{int((~np.isfinite(x)).sum()):5d}{z:7.1f}{f'{ac[i]:.2f}@{i/100:.2f}s':>16}")
