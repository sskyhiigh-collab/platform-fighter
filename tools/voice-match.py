# Usage: py tools/voice-match.py <folder with the original falcon_*.mp3 and the combined .flac> sounds/primidhorde/falcon
# Re-cut Falcon's combined-file lines and match them to his other clips (falcon_1-16.mp3): 22.05 kHz mono, their average
# EQ (long-term spectrum), their loudness and limiting, then MP3 at about their bitrate.
import sys, os, glob, numpy as np, av
from scipy.signal import resample_poly, fftconvolve
ORIG, OUT = sys.argv[1], sys.argv[2]
SR = 22050

def load(p, sr=None):
    c = av.open(p); s = c.streams.audio[0]; r = av.AudioResampler(format='flt', layout='mono', rate=sr or s.rate)
    x = np.concatenate([g.to_ndarray().reshape(-1) for f in c.decode(audio=0) for g in r.resample(f)]); rate = sr or s.rate; c.close(); return x.astype(np.float64), rate
def active(x, sr):   # 20 ms frames within 30 dB of the loudest
    w = int(sr * 0.02); fr = x[:len(x) // w * w].reshape(-1, w); db = 10 * np.log10((fr ** 2).mean(1) + 1e-12); return fr[db > db.max() - 30]
def rms_db(x, sr): return 10 * np.log10((active(x, sr) ** 2).mean())
N = 2048
def ltas(xs):
    S = np.zeros(N // 2 + 1); k = 0
    for x in xs:
        thr = np.sqrt((active(x, SR) ** 2).mean()) * 0.1
        for i in range(0, len(x) - N, N // 4):
            seg = x[i:i + N]
            if np.sqrt((seg ** 2).mean()) > thr: S += np.abs(np.fft.rfft(seg * np.hanning(N))) ** 2 / (seg ** 2).mean(); k += 1   # (level-free: spectral shape only)
    return 10 * np.log10(S / k + 1e-20)
f = np.fft.rfftfreq(N, 1 / SR)
def smooth(S, frac=1 / 3):   # fractional-octave smoothing
    out = np.empty_like(S)
    for i, fc in enumerate(f):
        lo, hi = fc * 2 ** (-frac / 2), fc * 2 ** (frac / 2); m = (f >= lo) & (f <= hi) if fc > 0 else (f <= f[1])
        out[i] = 10 * np.log10(np.mean(10 ** (S[m] / 10)))
    return out

refs = [load(p, SR)[0] for p in sorted(glob.glob(os.path.join(ORIG, 'falcon_*.mp3')))]
x44, sr0 = load(os.path.join(ORIG, 'falcon lines separation required.flac'))
x = resample_poly(x44, 1, 2) if sr0 == 44100 else load(os.path.join(ORIG, 'falcon lines separation required.flac'), SR)[0]
SEG = [(1.01, 2.73, 'get-you-yet-black-shadow'), (3.76, 5.6, 'falcon-punch-1'), (6.7, 7.69, 'falcon-kick-1'), (8.9, 9.85, 'show-me-your-moves-1'),
       (11.51, 13.68, 'falcon-punch-2'), (14.73, 15.54, 'falcon-kick-2'), (16.71, 17.95, 'show-me-your-moves-2'), (18.87, 20.03, 'show-me-your-moves-3'), (21.25, 22.38, 'show-me-your-moves-4')]
# each cut runs until the line has really decayed (45 dB under its loudest 20 ms, within 0.7 s and before the next line);
# the first split stopped at about 20 dB down, cutting off breaths and room tails
def bounds(i):
    a, b, _ = SEG[i]; w = int(SR * 0.02); A, B = int(a * SR), int(b * SR)
    lv = lambda k: 10 * np.log10((x[k:k + w] ** 2).mean() + 1e-12)
    top = max(lv(k) for k in range(A, B - w, w))
    lo = int(SEG[i - 1][1] * SR) if i else 0; hi = int(SEG[i + 1][0] * SR) - w if i + 1 < len(SEG) else len(x) - w
    while A - w > max(lo, int((a - 0.25) * SR)) and lv(A - w) > top - 45: A -= w
    while B + w < min(hi, int((b + 0.7) * SR)) and lv(B) > top - 45: B += w
    return A, B
cuts = [(SEG[i][2], x[slice(*bounds(i))]) for i in range(len(SEG))]

# EQ: the difference between the two sets' smoothed spectra, level-matched at 300-1000 Hz, held within +-12 dB
R, C = smooth(ltas(refs)), smooth(ltas([c for _, c in cuts]))
mid = (f >= 300) & (f <= 1000); d = (R - R[mid].mean()) - (C - C[mid].mean())
d = np.clip(d, -12, 12); d[f > 9500] = np.interp(9500, f, d); d[f < 50] = d[f >= 50][0]   # (above 9.5 kHz: held; the MP3 encoder's own low-pass makes the cutoff, as in the references)
H = 10 ** (d / 20); h = np.fft.irfft(H); h = np.roll(h, N // 2) * np.hanning(N)   # linear-phase FIR
print('EQ (dB) at 80/200/500/1k/2k/4k/6k/8k/9.5k/10.5k:', [round(float(np.interp(q, f, d)), 1) for q in [80, 200, 500, 1000, 2000, 4000, 6000, 8000, 9500, 10500]])

target = float(np.median([rms_db(r, SR) for r in refs])); print('target active RMS', round(target, 1))
def limit(y, ceil=10 ** (-0.5 / 20), rel=0.05):   # peak limiter: instant attack (with a 1.5 ms look-ahead), 50 ms release
    la = int(SR * 0.0015); need = np.maximum(1, np.abs(y) / ceil); need = np.array([need[i:i + la + 1].max() for i in range(len(need))])
    g = np.empty_like(y); cur = 1.0; a = np.exp(-1 / (rel * SR))
    for i, n in enumerate(need):
        cur = max(n, cur * a + n * (1 - a)) if n > cur else cur * a + n * (1 - a); g[i] = 1 / max(cur, 1)
    return y * g
def fade(y, ms=8, out_ms=60):
    n, m = int(SR * ms / 1000), int(SR * out_ms / 1000); y = y.copy(); y[:n] *= np.linspace(0, 1, n); y[-m:] *= np.linspace(1, 0, m) ** 2; return y
def mp3(y, path, kbps=64):
    o = av.open(path, 'w'); s = o.add_stream('libmp3lame', rate=SR); s.layout = 'mono'; s.bit_rate = kbps * 1000
    fr = av.AudioFrame.from_ndarray(np.clip(y, -1, 1).astype(np.float32).reshape(1, -1), format='flt', layout='mono'); fr.sample_rate = SR
    for p in s.encode(fr): o.mux(p)
    for p in s.encode(None): o.mux(p)
    o.close()
def fir(dd): hh = np.fft.irfft(10 ** (dd / 20)); return np.roll(hh, N // 2) * np.hanning(N)
def gate(y, below=28, ratio=2, most=18):   # downward expander: the quiet between and around words (raised noise) goes down
    w = int(SR * 0.01); env = np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same') + 1e-12); db = 20 * np.log10(env)
    thr = rms_db(y, SR) - below; red = np.clip((thr - db) * (ratio - 1), 0, most)
    a = np.exp(-1 / (0.03 * SR)); sm = np.empty_like(red); cur = 0.0
    for i, r in enumerate(red): cur = r if r < cur else cur * a + r * (1 - a); sm[i] = cur   # (opens at once, closes over 30 ms)
    return y * 10 ** (-sm / 20)
target += 0.8   # (the limiter leaves them about this much under)
for slug, c in cuts:
    Ci = smooth(ltas([c]), 1); res = (R - R[mid].mean()) - (Ci - Ci[mid].mean()) - d; res[f > 9500] = np.interp(9500, f, res)
    dd = d + np.clip(0.5 * res, -6, 6)   # (half of what this take still differs by, at most 6 dB: takes keep some character)
    pad = np.pad(c, N); y = gate(fftconvolve(pad, fir(dd), 'same')[N:-N])
    for _ in range(3): y = limit(y * 10 ** ((target - rms_db(y, SR)) / 20))   # (limiting lowers the RMS a little: repeat)
    y = fade(y); p = os.path.join(OUT, 'falcon-' + slug + '.mp3'); mp3(y, p)
    old = os.path.join(OUT, 'falcon-' + slug + '.wav')
    if os.path.exists(old): os.remove(old)
    print(slug, 'rms', round(rms_db(y, SR), 1), 'peak', round(20 * np.log10(np.abs(y).max()), 1))
