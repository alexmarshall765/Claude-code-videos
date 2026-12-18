"""
LIBERTY — EPIC CUT · score/dsp.py

Signal processing for the hybrid layers and the mix: biquad filters, the
synthesized sounds (sub drops, braams, risers, whooshes, ticks, anvils,
plucks, a Shepard-Risset glissando, a steam whistle, rocket rumble), a
synthetic concert-hall impulse response, glue compression, a look-ahead
limiter and an ITU-R BS.1770 loudness meter. Mono signals are 1-D float
arrays; stereo signals are (n, 2).
"""
import numpy as np
from scipy import signal
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000


def T(dur):
    return np.arange(int(round(dur * SR))) / SR


def rng(seed):
    return np.random.default_rng(seed)


# ---------------------------------------------------------------------------
# Filters (RBJ audio-EQ cookbook biquads)
# ---------------------------------------------------------------------------
def biquad(kind, f, q=0.707, gain_db=0.0):
    f = float(np.clip(f, 10.0, SR * 0.45))
    w = 2 * np.pi * f / SR
    cw, sw = np.cos(w), np.sin(w)
    al = sw / (2 * q)
    A = 10 ** (gain_db / 40)
    if kind == 'lp':
        b, a = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2], [1 + al, -2 * cw, 1 - al]
    elif kind == 'hp':
        b, a = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2], [1 + al, -2 * cw, 1 - al]
    elif kind == 'bp':
        b, a = [al, 0.0, -al], [1 + al, -2 * cw, 1 - al]
    elif kind == 'peak':
        b, a = [1 + al * A, -2 * cw, 1 - al * A], [1 + al / A, -2 * cw, 1 - al / A]
    elif kind in ('lowshelf', 'highshelf'):
        s = 2 * np.sqrt(A) * sw / np.sqrt(2)
        if kind == 'lowshelf':
            b = [A * ((A + 1) - (A - 1) * cw + s), 2 * A * ((A - 1) - (A + 1) * cw), A * ((A + 1) - (A - 1) * cw - s)]
            a = [(A + 1) + (A - 1) * cw + s, -2 * ((A - 1) + (A + 1) * cw), (A + 1) + (A - 1) * cw - s]
        else:
            b = [A * ((A + 1) + (A - 1) * cw + s), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - s)]
            a = [(A + 1) - (A - 1) * cw + s, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - s]
    else:
        raise ValueError(kind)
    b, a = np.array(b, float), np.array(a, float)
    return b / a[0], a / a[0]


_GUARD = np.zeros(0)


def _guard(n):
    """A -300 dB Nyquist-rate signal. Added to filter inputs, it keeps IIR
    states out of the denormal range during silences (denormals are ~50x slower)."""
    global _GUARD
    if len(_GUARD) < n:
        _GUARD = np.where(np.arange(n) % 2, 1e-15, -1e-15)
    return _GUARD[:n]


def lf(b, a, x):
    """lfilter along time for mono (n,) or stereo (n, 2) signals."""
    g = _guard(len(x))
    if x.ndim == 1:
        return signal.lfilter(b, a, x + g)
    return np.ascontiguousarray(signal.lfilter(b, a, np.ascontiguousarray(x.T) + g, axis=-1).T)


def filt(x, kind, f, q=0.707, gain_db=0.0):
    b, a = biquad(kind, f, q, gain_db)
    return lf(b, a, x)


def sweep(x, kind, freqs, q=0.707, block=128):
    """Time-varying biquad on a mono signal; freqs holds a cutoff per sample."""
    y = np.empty_like(x)
    zi = np.zeros(2)
    for i in range(0, len(x), block):
        b, a = biquad(kind, freqs[i], q)
        y[i:i + block], zi = signal.lfilter(b, a, x[i:i + block], zi=zi)
    return y


# ---------------------------------------------------------------------------
# Placement & mixing
# ---------------------------------------------------------------------------
def place(x, pan=0.0, width=1.0):
    """Mono or stereo -> stereo, equal-power pan and mid/side width."""
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    mid, side = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2 * width
    th = (np.clip(pan, -1, 1) + 1) * np.pi / 4
    return np.stack([(mid + side) * np.cos(th) * np.sqrt(2), (mid - side) * np.sin(th) * np.sqrt(2)], axis=1)


def autopan(x, p0, p1):
    """Mono -> stereo with the pan moving linearly from p0 to p1."""
    th = (np.clip(np.linspace(p0, p1, len(x)), -1, 1) + 1) * np.pi / 4
    return np.stack([x * np.cos(th), x * np.sin(th)], axis=1) * np.sqrt(2)


def add(bus, x, t, gain=1.0):
    """Mix x into bus starting at time t seconds (clipped to the bus)."""
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    i = int(round(t * SR))
    if i < 0:
        x, i = x[-i:], 0
    k = min(len(x), len(bus) - i)
    if k > 0:
        bus[i:i + k] += gain * x[:k]


def fade(x, fin=0.004, fout=0.004):
    x = x.copy()
    a, b = int(fin * SR), int(fout * SR)
    if a:
        x[:a] *= np.linspace(0, 1, a)[:, None] if x.ndim > 1 else np.linspace(0, 1, a)
    if b:
        x[-b:] *= np.linspace(1, 0, b)[:, None] if x.ndim > 1 else np.linspace(1, 0, b)
    return x


def saw(f, t, phase=0.0):
    """Naive sawtooth for a frequency array or scalar (fine below ~1 kHz + low-pass)."""
    ph = np.cumsum(np.broadcast_to(f, t.shape)) / SR + phase
    return 2 * (ph % 1.0) - 1


# ---------------------------------------------------------------------------
# Hybrid sound design
# ---------------------------------------------------------------------------
def sub_boom(dur=3.0, f0=90.0, f1=31.0, drop=0.11, decay=0.9, click=0.7, seed=0):
    """Cinematic sub drop: a sine diving in pitch, a felt second harmonic, a click."""
    t = T(dur)
    f = f1 + (f0 - f1) * np.exp(-t / drop)
    ph = 2 * np.pi * np.cumsum(f) / SR
    att = 1 - np.exp(-t / 0.002)
    x = np.sin(ph) * np.exp(-t / decay) * att + 0.35 * np.sin(2 * ph) * np.exp(-t / (decay * 0.35)) * att
    nz = rng(seed).standard_normal(len(t)) * np.exp(-t / 0.016)
    x += click * filt(nz, 'lp', 2600)
    return fade(np.tanh(1.7 * x) / np.tanh(1.7), 0, 0.05)


def braam(f0, dur=3.2, bright=1.0, seed=0):
    """Detuned saw stack through an opening-then-closing low-pass, saturated."""
    t = T(dur)
    r = rng(seed)
    bend = 2 ** (0.4 * np.exp(-t / 0.05) / 12)           # scoops up into pitch
    x = np.zeros_like(t)
    for mult, amp in ((1, 1.0), (2, 0.55), (1.5, 0.42), (0.5, 0.75), (3, 0.18)):
        for det in (-11, 0, 11):
            x += amp / 3 * saw(f0 * mult * bend * 2 ** (det / 1200), t, r.random())
    att = np.clip(t / 0.06, 0, 1)
    fc = 240 + 2900 * bright * att * np.exp(-np.maximum(0, t - 0.06) / 0.8)
    y = sweep(sweep(x, 'lp', fc, 1.3), 'lp', fc * 1.4, 0.7)
    env = (1 - np.exp(-t / 0.01)) * np.exp(-np.maximum(0, t - 0.25) / 1.0)
    return fade(np.tanh(2.4 * y * env) * 0.8, 0, 0.3)


def riser(dur, f0=180.0, f1=5200.0, seed=0, tone=0.4, curve=2.2):
    """Noise sweep + pitched sweep that builds and stops dead on the hit."""
    t = T(dur)
    u = t / dur
    r = rng(seed)
    fc = f0 * (f1 / f0) ** (u ** 1.4)
    out = np.zeros((len(t), 2))
    for ch in range(2):
        out[:, ch] = sweep(r.standard_normal(len(t)), 'bp', fc, 1.8)
    if tone:
        ft = 70 * (16 ** (u ** 1.6))
        trem = 0.75 + 0.25 * np.sin(2 * np.pi * np.cumsum(2 + 14 * u ** 2) / SR)
        s = (np.sin(2 * np.pi * np.cumsum(ft) / SR) + 0.3 * saw(ft, t)) * trem
        out += tone * filt(s, 'lp', 3000)[:, None]
    return fade(out * (u ** curve)[:, None], 0.01, 0.006)


def whoosh(dur=1.3, f0=3000.0, f1=350.0, p0=-0.8, p1=0.8, seed=0, peak=0.5):
    """Band-passed air sweeping across the stereo field."""
    t = T(dur)
    u = t / dur
    y = sweep(rng(seed).standard_normal(len(t)), 'bp', f0 * (f1 / f0) ** u, 1.4)
    env = np.where(u < peak, (u / peak) ** 2, ((1 - u) / (1 - peak)) ** 1.5)
    return autopan(y * env, p0, p1)


def tick(seed=0, f=3150.0):
    """A clock tick: a dry click with a short metallic ping."""
    t = T(0.09)
    nz = rng(seed).standard_normal(len(t)) * np.exp(-t / 0.003)
    click = filt(filt(nz, 'hp', 1600), 'lp', 7000) * 0.22
    ping = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.014) * 0.5 + np.sin(2 * np.pi * f * 1.65 * t) * np.exp(-t / 0.007) * 0.25
    return (click + ping) * (1 - np.exp(-t / 0.0004))


def anvil(f0=520.0, dur=1.6, seed=0, decay=1.0):
    """Struck metal: inharmonic partials with fast-decaying highs."""
    t = T(dur)
    r = rng(seed)
    x = np.zeros_like(t)
    for ratio, amp, d in ((1, 1, 1.1), (2.32, .5, .75), (2.76, .7, .6), (4.07, .35, .42), (5.40, .4, .33), (6.85, .25, .24), (8.93, .18, .17)):
        x += amp * np.sin(2 * np.pi * f0 * ratio * t + r.random() * 6.28) * np.exp(-t / (d * decay))
    nz = filt(r.standard_normal(len(t)), 'hp', 2500) * np.exp(-t / 0.005)
    return fade((x * 0.4 + nz * 0.5) * (1 - np.exp(-t / 0.0007)), 0, 0.05)


def pluck(f, dur=0.4, bright=1.0, decay=0.22, odd=False):
    """Analog-style pluck: harmonics that die faster the higher they are."""
    t = T(dur)
    x = np.zeros_like(t)
    for k in range(1, int(min(28, 11000 / f)) + 1):
        if odd and k % 2 == 0:
            continue
        x += np.sin(2 * np.pi * f * k * t) / k * np.exp(-t * (1 / decay + (k - 1) * 14 / bright))
    return fade(x * (1 - np.exp(-t / 0.0015)), 0, 0.02)


def shepard(dur, base=32.7, octaves=7, rate=0.22, seed=0):
    """Shepard-Risset glissando: an endlessly rising tone (the infinite zoom)."""
    t = T(dur)
    out = np.zeros_like(t)
    ph0 = rng(seed).random(octaves) * 6.28
    for k in range(octaves):
        pos = (k + rate * t) % octaves
        f = base * 2 ** pos
        amp = np.exp(-((pos - octaves / 2) ** 2) / (2 * (octaves / 6) ** 2))
        out += amp * np.sin(2 * np.pi * np.cumsum(f) / SR + ph0[k])
    return out / octaves * 2.5


def whistle(freqs, dur=1.4, seed=0):
    """Steam whistle chord: scooped, breathy, with a slow vibrato."""
    t = T(dur)
    r = rng(seed)
    x = np.zeros_like(t)
    for f in freqs:
        fi = f * (1 - 0.045 * np.exp(-t / 0.12)) * (1 + 0.004 * np.sin(2 * np.pi * 5.3 * t + r.random() * 6))
        ph = 2 * np.pi * np.cumsum(fi) / SR
        x += np.sin(ph) + 0.45 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph)
        x += 0.5 * filt(r.standard_normal(len(t)), 'bp', f, 6.0)
    env = np.clip(t / 0.08, 0, 1) * np.clip((dur - t) / 0.4, 0, 1)
    return x * env / len(freqs)


def rumble(dur, seed=0):
    """Rocket rumble: low brown noise with crackle."""
    r = rng(seed)
    nz = np.cumsum(r.standard_normal(int(dur * SR)))
    nz = filt(filt(nz, 'hp', 18), 'lp', 260)
    nz /= np.abs(nz).max() + 1e-9
    crack = (r.random(len(nz)) < 0.0025) * r.standard_normal(len(nz))
    crack = filt(filt(crack, 'hp', 700), 'lp', 5000)
    return nz + 0.6 * crack


def zap():
    """Electric 'switch-on': a rising zing with crackle."""
    t = T(0.6)
    f = 1500 * 4 ** np.clip(t / 0.09, 0, 1)
    z = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.08)
    c = filt(rng(4).standard_normal(len(t)), 'bp', 4200, 1.2) * np.exp(-t / 0.15)
    return 0.5 * z + 0.5 * c


def chuff(seed=0):
    """A locomotive exhaust chuff."""
    t = T(0.22)
    nz = filt(rng(seed).standard_normal(len(t)), 'bp', 900, 0.9)
    return nz * (1 - np.exp(-t / 0.004)) * np.exp(-t / 0.06)


def heartbeat():
    lub = sub_boom(0.5, 72, 42, 0.05, 0.11, 0.08, seed=5)
    x = np.zeros(int(0.8 * SR))
    x[:len(lub)] += lub
    i = int(0.21 * SR)
    x[i:i + len(lub)] += 0.65 * lub[:len(x) - i]
    return x


# ---------------------------------------------------------------------------
# Room, dynamics, loudness
# ---------------------------------------------------------------------------
def hall_ir(rt60=2.7, dur=3.8, predelay=0.024, seed=11):
    """Synthetic stereo concert-hall impulse response."""
    t = T(dur)
    r = rng(seed)
    ir = np.zeros((len(t), 2))
    for ch in range(2):
        nz = r.standard_normal(len(t))
        lo, hi = filt(nz, 'lp', 450), filt(nz, 'hp', 4200)
        mid = nz - lo - hi
        tail = lo * np.exp(-6.9 * t / (rt60 * 1.2)) + mid * np.exp(-6.9 * t / rt60) + 0.5 * hi * np.exp(-6.9 * t / (rt60 * 0.4))
        ir[:, ch] = tail * (1 - np.exp(-t / 0.035))
    for k in range(14):                                # early reflections
        d = r.uniform(0.006, 0.085)
        ir[int(d * SR), k % 2] += r.uniform(0.6, 1.6) * (1 - d / 0.1) * (1 if r.random() < 0.5 else -1) * 8
    ir = np.concatenate([np.zeros((int(predelay * SR), 2)), ir])
    return ir / np.sqrt((ir ** 2).sum(axis=0).mean())


def reverb(x, ir):
    out = np.zeros((len(x), 2))
    for ch in range(2):
        out[:, ch] = signal.fftconvolve(x[:, ch], ir[:, ch])[:len(x)]
    return out


def glue(x, thresh_db=-18.0, ratio=2.0, win=0.04, smooth=0.12):
    """Gentle bus compressor (RMS detector, smoothed gain)."""
    lvl = np.sqrt(uniform_filter1d((x ** 2).mean(axis=1), int(win * SR)) + 1e-12)
    over = np.maximum(0.0, 20 * np.log10(lvl) - thresh_db)
    gr = -over * (1 - 1 / ratio)
    a = np.exp(-1 / (smooth * SR))
    gr = lf([1 - a], [1, -a], gr)
    return x * (10 ** (gr / 20))[:, None], gr.min()


def limiter(x, ceiling_db=-1.3, look=0.03):
    """Look-ahead brick-wall limiter: windowed minimum gain, then smoothed."""
    c = 10 ** (ceiling_db / 20)
    g = np.minimum(1.0, c / np.maximum(np.abs(x).max(axis=1), 1e-9))
    w = int(look * SR)
    g = uniform_filter1d(minimum_filter1d(g, 2 * w + 1, mode='nearest'), w, mode='nearest')
    return x * g[:, None], 20 * np.log10(g.min())


def true_peak_db(x):
    up = signal.resample_poly(x, 4, 1, axis=0)
    return 20 * np.log10(np.abs(up).max() + 1e-12)


def kweight(x):
    """BS.1770 K-weighting pre-filter (48 kHz coefficients)."""
    y = lf([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], x)
    return lf([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y)


def lufs(x):
    """Integrated loudness, ITU-R BS.1770-4 (48 kHz K-weighting, gated)."""
    y = kweight(x)
    p = (y ** 2).sum(axis=1)
    c = np.concatenate([[0.0], np.cumsum(p)])
    blk, hop = int(0.4 * SR), int(0.1 * SR)
    starts = np.arange(0, len(p) - blk, hop)
    z = (c[starts + blk] - c[starts]) / blk
    lk = -0.691 + 10 * np.log10(z + 1e-15)
    z1 = z[lk > -70]
    if z1.size == 0:
        return float('-inf')
    rel = -0.691 + 10 * np.log10(z1.mean()) - 10
    return -0.691 + 10 * np.log10(z[lk > rel].mean())


def short_term(x, win=3.0, hop=0.5):
    """Short-term loudness curve (LUFS) for checking the dynamic arc."""
    y = kweight(x)
    p = (y ** 2).sum(axis=1)
    c = np.concatenate([[0.0], np.cumsum(p)])
    w, h = int(win * SR), int(hop * SR)
    s = np.arange(0, len(p) - w, h)
    return s / SR + win / 2, -0.691 + 10 * np.log10((c[s + w] - c[s]) / w + 1e-15)
