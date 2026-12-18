#!/usr/bin/env python3
"""
LIBERTY — EPIC CUT · score/compose.py

The film's original score, written and rendered entirely in code.

  1. Read the shared timeline (../timeline.js): tempo, scene lengths, hits.
  2. Compose: a harmony map plus one function per scene writes notes into
     ~35 orchestral parts (strings, brass, winds, choir, harp, keys, drums).
  3. Render every part through FluidSynth with the MuseScore General
     soundfont (dry), in parallel.
  4. Synthesize the hybrid layer in numpy (dsp.py): sub drops, braams,
     risers, reversed cymbals, whooshes, ticks, anvils, steam whistle,
     rocket rumble, synth plucks, a Shepard tone.
  5. Mix (pan, width, a synthetic concert-hall reverb), master (glue
     compression, soft clip, look-ahead limiter, loudness to -14 LUFS),
     and write out/score.wav (exactly the film's length) + out/score.mid.

Every hit in the picture is a hit in the music because both read the same
timeline. Usage:

  python3 liberty/score/compose.py                 # -> liberty/out/score.wav
  python3 liberty/score/compose.py --midi-only     # just liberty/out/score.mid

Needs: fluidsynth, the MuseScore General soundfont, numpy, scipy, mido.
"""
import argparse
import bisect
import json
import os
import re
import shutil
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from itertools import combinations

import numpy as np
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import dsp  # noqa: E402
from dsp import SR  # noqa: E402
from music import Chord, Part, hz, load_wav, n, render_stem, write_midi  # noqa: E402

SF2_CANDIDATES = ['/usr/share/sounds/sf2/MuseScore_General_Full.sf2',
                  '/usr/share/sounds/sf2/MuseScore_General.sf2',
                  '/usr/share/sounds/sf2/FluidR3_GM.sf2']


# =============================================================================
#  TIMELINE — the same file the picture reads
# =============================================================================
def load_timeline(path=os.path.join(ROOT, 'timeline.js')):
    src = open(path, encoding='utf-8').read()
    m = re.search(r'LIBERTY_TIMELINE\s*=\s*', src)
    return json.loads(src[m.end():src.rindex('}') + 1])


TL = load_timeline()
BPM, BPB = TL['bpm'], TL['beatsPerBar']
BEAT = 60.0 / BPM                      # 0.46875 s
SC, HITS = {}, []                      # scene id -> first beat; (beat, kind, scene)
_b = 0
for _s in TL['scenes']:
    SC[_s['id']] = _b
    HITS += [(_b + hb, kind, _s['id']) for hb, kind in _s['hits']]
    _b += _s['bars'] * BPB
END = _b                               # 288 beats
DUR = END * BEAT                       # 135.0 s

# =============================================================================
#  HARMONY — one chord symbol per change, in absolute beats (bar = 4 beats)
# =============================================================================
HARM = [
    (0, 'D5'), (8, 'Bb'), (12, 'D'),                                          # open: ♭VI on "LIBERTY"
    (16, 'D'), (20, 'Bm'), (24, 'D'), (28, 'Bm'), (32, 'G'), (36, 'A'),       # I   founding
    (40, 'D/F#'), (44, 'G'), (48, 'D/A'), (52, 'A'),                          # II  constitution
    (56, 'Bm'), (60, 'G'), (64, 'D'), (68, 'A'),                              # III expansion
    (72, 'D'), (76, 'A/C#'), (80, 'G'), (84, 'A'),                            # IV  infrastructure
    (88, 'D'), (92, 'Bm'), (96, 'G'), (98, 'A'), (100, 'D'),                  # V   industry
    (104, 'Em7'), (108, 'A7sus4'), (110, 'A'), (112, 'D'), (116, 'G'),        # VI  flight
    (120, 'D'), (124, 'G'), (128, 'A'), (132, 'Gm'),                          # VII abundance
    (136, 'Dm'), (140, 'Bb'), (144, 'Gm'), (148, 'D'),                        # VIII arsenal (Picardy)
    (152, 'Em7'), (156, 'A'), (160, 'D'), (164, 'G'),                         # IX  prosperity
    (168, 'A5'), (172, 'A7'),                                                 # X   cosmos: countdown
    (176, 'D'), (180, 'Bm'), (184, 'G'), (188, 'Asus4'), (190, 'A'),          #     liftoff, earthrise
    (192, 'Bm'), (196, 'G'), (200, 'D'), (204, 'A'),                          # XI  silicon
    (208, 'Bm'), (212, 'G'), (216, 'D'), (220, 'A'),                          # XII innovation
    (224, 'D'), (228, 'F#m/C#'), (232, 'Bb'), (236, 'C'), (240, 'D'), (244, 'A'),  # XIII frontier
    (248, 'D'), (249, 'A/C#'), (250, 'Bm'), (251, 'F#m/A'), (252, 'G'),       # memory: the bass walks
    (253, 'D/F#'), (254, 'Em7'), (256, 'Gadd9'), (260, 'A7sus4'), (262, 'A'),  # back through time
    (264, 'D'), (268, 'D/F#'), (272, 'G'), (276, 'Asus4'), (278, 'A'), (280, 'D'),  # ONWARD.
]
_HB = [b for b, _ in HARM]
_HC = [Chord(s) for _, s in HARM]


def H(beat):
    """The chord sounding at a beat."""
    return _HC[bisect.bisect_right(_HB, beat + 1e-6) - 1]


def segments(b0, b1):
    """Harmony segments (start, end, chord) covering [b0, b1)."""
    out, s = [], b0
    i = bisect.bisect_right(_HB, b0 + 1e-6) - 1
    while s < b1 - 1e-9:
        e = min(_HB[i + 1] if i + 1 < len(_HB) else END, b1)
        out.append((s, e, _HC[i]))
        s, i = e, i + 1
    return out


# Overall intensity 0..1 through the film: drives the expression (CC11) of the
# sustained parts, so strings and choir breathe with the picture.
INTENSITY = [
    (0, .10), (7.6, .50), (8, .72), (11, .45), (16, .38), (23.8, .55), (24, .68), (39.8, .86),
    (40, .72), (47.8, .90), (48, .96), (55.8, .78), (56, .74), (63.8, .86), (64, .96), (71.8, .80),
    (72, .70), (79.8, .78), (80, .86), (87.8, .96), (88, .86), (99.8, .95), (100, 1.0), (103.8, .86),
    (104, .66), (111.8, .78), (112, .90), (119.8, .80), (120, .80), (135.8, .86), (136, .90),
    (147.8, .96), (148, 1.0), (151.8, .86), (152, .60), (159.8, .64), (160, .74), (166.8, .55),
    (167.5, .05), (168, .20), (171.8, .42), (175.9, .70), (176, 1.0), (182.5, .86), (184, .52),
    (191.8, .58), (192, .52), (199.8, .70), (200, .80), (207.8, .80), (208, .82), (215.8, .92),
    (216, 1.0), (223.8, .94), (224, .94), (247.8, 1.0), (248, .62), (255.8, .50), (256, .56),
    (263.8, .96), (264, 1.0), (279.8, 1.0), (280, .92), (284, .55), (287.5, .02), (288, 0),
]
_IB, _IV = zip(*INTENSITY)


def intensity(beat):
    return float(np.interp(beat, _IB, _IV))


# =============================================================================
#  THE ORCHESTRA — name: bank, program, seat level, pan, reverb send, width
#  MuseScore General: banks 20/25/30/40/50 hold the violin I / violin II /
#  viola / cello / bass sections (49 = slow legato, 48 = fast, 44 = tremolo).
#  The seat level is the loudness (LUFS, pre-master) the part is mixed to
#  when it plays: the mixer measures each rendered stem and sets its gain, so
#  the balance does not depend on how loud a soundfont preset happens to be.
# =============================================================================
P = {}


def mk(name, bank, prog, level, pan=0.0, rev=0.3, width=1.0, drum=False):
    P[name] = Part(name, bank, prog, drum, 0.0, pan, rev, width)
    P[name].level = level


mk('vln1', 20, 49, -27.0, -0.50, 0.42, 0.8)    # sustained string sections, voice-led
mk('vln2', 25, 49, -28.5, -0.22, 0.42, 0.8)
mk('vla', 30, 49, -29.0, 0.18, 0.40, 0.8)
mk('vc', 40, 49, -28.5, 0.36, 0.34, 0.8)
mk('cb', 50, 49, -29.5, 0.48, 0.28, 0.7)
mk('vln_mel', 20, 48, -25.0, -0.32, 0.44, 0.8)  # violins on the tune
mk('vln_fast', 20, 48, -27.0, -0.42, 0.30, 0.9)  # ostinati: the engine
mk('vla_fast', 30, 48, -30.0, 0.12, 0.28, 0.9)
mk('vc_fast', 40, 48, -28.0, 0.30, 0.24, 0.8)
mk('cb_fast', 50, 48, -29.0, 0.42, 0.20, 0.7)
mk('trem', 20, 44, -29.0, -0.30, 0.42, 1.0)
mk('lo_trem', 40, 44, -32.0, 0.30, 0.30, 0.8)
mk('pizz', 0, 45, -29.0, 0.05, 0.32, 1.2)
mk('horns', 0, 60, -24.5, -0.28, 0.44, 0.7)
mk('trumpets', 0, 56, -23.5, 0.22, 0.38, 0.6)
mk('trombones', 0, 57, -25.5, 0.36, 0.34, 0.6)
mk('tuba', 0, 58, -28.0, 0.42, 0.26, 0.5)
mk('brass', 0, 61, -25.5, 0.00, 0.36, 1.0)      # brass-section stabs
mk('piccolo', 0, 72, -26.5, 0.10, 0.36, 0.5)
mk('flute', 0, 73, -29.0, -0.08, 0.40, 0.5)
mk('choir', 0, 52, -25.0, 0.00, 0.52, 1.4)
mk('oohs', 0, 53, -30.0, 0.00, 0.56, 1.4)
mk('harp', 0, 46, -29.5, -0.50, 0.44, 0.9)
mk('celesta', 0, 8, -30.0, 0.35, 0.50, 0.9)
mk('glock', 0, 9, -31.5, 0.30, 0.46, 0.8)
mk('bells', 0, 14, -30.0, -0.20, 0.52, 0.8)
mk('piano', 0, 0, -29.0, 0.00, 0.40, 1.0)
mk('pad', 8, 48, -30.0, 0.00, 0.46, 1.6)
mk('timp', 0, 47, -26.5, -0.15, 0.30, 0.6)
mk('taiko', 0, 116, -24.5, 0.00, 0.28, 1.0)
mk('bigdrum', 8, 116, -28.0, 0.00, 0.30, 1.0)   # concert bass drum
mk('kit', 0, 48, -26.0, 0.00, 0.30, 1.0, drum=True)    # orchestra kit: 36 bass drum, 38 snare, 57 crash
mk('snare', 0, 56, -29.0, 0.10, 0.28, 0.8, drum=True)  # marching snare (fife & drum)

# Seat levels for the synthesized layers (relative dB inside a layer is kept).
FX_LEVEL = {'sub': -29.0, 'braam': -27.0, 'riser': -28.0, 'revcym': -30.0, 'whoosh': -29.0,
            'tick': -37.0, 'anvil': -30.0, 'chuff': -33.0, 'whistle': -29.0, 'zap': -30.0,
            'rumble': -25.0, 'pluck': -29.0, 'shepard': -31.0, 'heartbeat': -30.0, 'drone': -32.0}

PADS = ['vln1', 'vln2', 'vla', 'vc', 'cb', 'choir', 'oohs', 'pad', 'trem', 'lo_trem']
PP, PIANO, MP, MF, F, FF, FFF = 36, 50, 64, 80, 96, 110, 122


def hv(v, s=0.0):
    """A velocity (humanized later, per part, in compose())."""
    return float(np.clip(v, 1, 127))


def humanize(part, spread=2.5):
    """Small, deterministic velocity variation; each part has its own random
    stream, so editing one part never changes another (the stem cache relies on it)."""
    r = np.random.default_rng(sum(map(ord, part.name)) * 7919)
    for nt in sorted(part.notes, key=lambda x: (x[0], x[2])):
        nt[3] = int(np.clip(round(nt[3] + r.normal(0, spread)), 1, 127))


# =============================================================================
#  WRITING TOOLS
# =============================================================================
def mel(b, text, *targets, legato=0.94):
    """A tune in compact text — "A4 D5:2 E5 | F#5:3 E5:.5 D5:.5" (beats; default 1,
    'r' rests) — doubled on every (part, transpose, velocity) target."""
    events, t = [], float(b)
    for tok in text.replace('|', ' ').split():
        name, _, d = tok.partition(':')
        d = float(d) if d else 1.0
        if name != 'r':
            events.append((t, d, n(name)))
        t += d
    for part, tr, vel in targets:
        for s, d, p in events:
            downbeat = abs(s - round(s)) < 1e-6 and int(round(s)) % 4 == 0
            P[part].note(s, d * legato if d < 4 else d - 0.1, p + tr, hv(vel + (6 if downbeat else 0), 2))
    return t


LAST = {}


def lead(prev, ch, lo, hi, k):
    """The k-note voicing of `ch` in [lo, hi] that moves least from `prev`,
    keeping the root and third and avoiding close clusters."""
    tones = ch.tones(lo, hi)
    if len(tones) <= k:
        return tones
    if not prev:
        return ch.voicing(lo, hi, k)
    pv = sorted(prev)
    best, score = None, 1e9
    for c in combinations(tones, k):
        mv = sum(abs(a - b) for a, b in zip(c, pv)) if len(pv) == k else sum(min(abs(a - b) for b in pv) for a in c)
        pcs = {x % 12 for x in c}
        pen = (0 if ch.third is None or ch.third in pcs else 9) + (0 if ch.root in pcs else 5)
        pen += sum(4 for a, b in zip(c, c[1:]) if b - a < 3)
        if mv + pen < score:
            best, score = c, mv + pen
    return list(best)


PADR = {'vln1': ('C#5', 'A6', 2), 'vln2': ('F#4', 'E5', 2), 'vla': ('A3', 'A4', 2),
        'choir': ('A3', 'D5', 4), 'oohs': ('D4', 'A5', 3), 'horns': ('F3', 'E4', 3),
        'pad': ('D3', 'A4', 4), 'trem': ('A4', 'A6', 3), 'trombones': ('F2', 'D4', 2)}


def pad(name, b0, b1, vel, rng=None):
    """Sustained, voice-led chords through every harmony change in [b0, b1)."""
    lo, hi, k = rng or PADR[name]
    for s, e, ch in segments(b0, b1):
        v = lead(LAST.get(name), ch, lo, hi, k)
        P[name].chord(s, e - s, v, hv(vel, 2))
        LAST[name] = v


def bassline(name, b0, b1, lo, vel):
    for s, e, ch in segments(b0, b1):
        P[name].note(s, e - s, ch.bassnote(lo), hv(vel, 2))


def strings(b0, b1, vel, parts=('vln1', 'vln2', 'vla', 'vc', 'cb')):
    for p in parts:
        if p == 'vc':
            bassline('vc', b0, b1, 'D2', vel)
        elif p == 'cb':
            bassline('cb', b0, b1, 'D1', vel)
        else:
            pad(p, b0, b1, vel)


def deg(ch, r, d):
    """A chord degree above the reference note r ('1','3','5','7','8','10','12', ...)."""
    ints = sorted({(p - ch.root) % 12 for p in ch.pcs})
    third = next((i for i in ints if i in (3, 4)), next((i for i in ints if i in (2, 5)), 7))
    fifth = 7
    sev = next((i for i in ints if i in (10, 11)), 12)
    return r + {'1': 0, '3': third, '5': fifth, '7': sev, '8': 12, '10': third + 12, '12': fifth + 12,
                '15': 24, '-5': fifth - 12, '-1': -12, '-3': third - 12}[d]


ACC4 = [1.0, .80, .88, .80]
ACC332 = [1.0, .76, .76, 1.0, .76, .76, 1.0, .80]
LOW16 = ['1', '1', '8', '1', '1', '8', '1', '1']
HI16 = ['1', '5', '8', '5']


def osti(name, b0, b1, pat, lo, vel, step=0.25, leg=0.85, acc=None, use_bass=False):
    """A repeating figure that follows the harmony: `pat` lists chord degrees
    above the chord's root (or bass) at or above `lo`."""
    i = 0
    while b0 + i * step < b1 - 1e-9:
        b = b0 + i * step
        ch = H(b)
        r = ch.bassnote(lo) if use_bass else ch.rootnote(lo)
        d = pat[i % len(pat)]
        if d is not None:
            a = acc[i % len(acc)] if acc else 1.0
            P[name].note(b, step * leg, deg(ch, r, d), hv(vel * a))
        i += 1


def rhythm(name, b0, b1, onsets, period, pitches, vel, leg=0.9):
    """Repeat a rhythm [(offset, dur), ...] every `period` beats; pitches(chord) -> notes."""
    b = b0
    while b < b1 - 1e-9:
        for o, d in onsets:
            s = b + o
            if s < b1 - 1e-9:
                P[name].chord(s, d * leg, pitches(H(s)), hv(vel))
        b += period


def drums(name, b0, b1, pat, period=4, scale=1.0):
    """A drum pattern [(offset, note, velocity), ...] repeated every `period` beats."""
    b = b0
    while b < b1 - 1e-9:
        for o, note, v in pat:
            if b + o < b1 - 1e-9:
                P[name].note(b + o, 0.5, note, hv(v * scale))
        b += period


def oompah(name, b0, b1, bass_lo, lo, hi, vel, k=3):
    """Bass on beats 1 and 3, chord on 2 and 4."""
    for s in np.arange(b0, b1 - 1e-9, 1.0):
        ch = H(s)
        if int(round(s)) % 2 == 0:
            P[name].note(s, 0.6, ch.bassnote(bass_lo), hv(vel))
        else:
            P[name].chord(s, 0.6, ch.voicing(lo, hi, k), hv(vel - 10))


def stab(b, vel, dur=0.8, sym=None):
    """Brass-section chord stab (low brass on root and fifth)."""
    ch = Chord(sym) if sym else H(b)
    P['brass'].chord(b, dur, ch.voicing('A2', 'A4', 5), hv(vel))
    r = ch.rootnote('F2')
    P['trombones'].chord(b, dur, [r, r + 7], hv(vel))
    P['tuba'].note(b, dur, ch.bassnote('F1'), hv(vel - 4))


def tutti(b, dur, sym, vel):
    """Everything but the tune: brass, horns, low brass, strings and choir on one chord."""
    ch = Chord(sym)
    P['brass'].chord(b, dur, ch.voicing('A2', 'A4', 5), vel)
    P['horns'].chord(b, dur, ch.voicing('F3', 'E4', 3), vel - 4)
    r = ch.rootnote('F2')
    P['trombones'].chord(b, dur, [r, r + 7], vel)
    P['tuba'].note(b, dur, ch.bassnote('F1'), vel)
    for p in ('vln1', 'vln2', 'vla', 'choir'):
        P[p].chord(b, dur, ch.voicing(*PADR[p]), vel - 6)
    P['vc'].chord(b, dur, [ch.bassnote('D2'), ch.bassnote('D2') + 7], vel)
    P['cb'].note(b, dur, ch.bassnote('D1'), vel)


def arp_notes(name, b, notes, step, vel, dur=1.5):
    for i, p in enumerate(notes):
        P[name].note(b + i * step, dur, p, hv(vel))


def gliss(name, b0, b1, lo, hi, vel, scale=(0, 2, 4, 5, 7, 9, 11), key=2):
    """A diatonic harp-style glissando from lo up to hi, finishing at b1."""
    notes = [p for p in range(n(lo), n(hi) + 1) if (p - key) % 12 in scale]
    step = (b1 - b0) / len(notes)
    for i, p in enumerate(notes):
        P[name].note(b0 + i * step, 1.2, p, hv(vel * (0.75 + 0.25 * i / len(notes))))


TIMP_LO = n('D2')


def timp_pitch(ch):
    return next(p for p in range(TIMP_LO, TIMP_LO + 12) if p % 12 == ch.root)


def root_hz(ch, lo, hi):
    f = hz(60 + ch.root)
    while f >= hi:
        f /= 2
    while f < lo:
        f *= 2
    return f


# Drum patterns: (offset in beats, note, velocity) per bar.
TK_L, TK_M, TK_H = 38, 45, 52
TAIKO_DRIVE = [(0, TK_L, 118), (.5, TK_M, 78), (1, TK_M, 92), (1.5, TK_M, 78), (2, TK_L, 112),
               (2.5, TK_M, 80), (3, TK_M, 94), (3.5, TK_H, 86)]
TAIKO_WAR = [(0, TK_L, 124), (.75, TK_M, 92), (1.5, TK_M, 96), (2, TK_L, 118), (2.75, TK_M, 90),
             (3, TK_H, 92), (3.25, TK_H, 84), (3.5, TK_H, 98), (3.75, TK_H, 106)]
TAIKO_GALLOP = [(0, TK_L, 116), (1, TK_M, 90), (1.5, TK_M, 80), (1.75, TK_M, 84), (2, TK_L, 110),
                (3, TK_M, 92), (3.5, TK_M, 82), (3.75, TK_M, 88)]
SN, KS, BD, CR = 60, 38, 36, 57
FIFE_DRUM = ([(0, SN, 100), (.5, SN, 70), (.75, SN, 66), (1, SN, 96), (1.5, SN, 70), (1.75, SN, 54),
              (2, SN, 98), (2.5, SN, 70), (2.75, SN, 68), (3, SN, 96), (3.25, SN, 54), (3.5, SN, 72),
              (3.75, SN, 56), (4, SN, 100), (4.5, SN, 70), (4.75, SN, 66), (5, SN, 96), (5.5, SN, 72),
              (6, SN, 98), (6.5, SN, 70), (6.75, SN, 68)] + [(7 + i / 8, SN, 58 + 6 * i) for i in range(8)])
MARCH = [(0, KS, 104), (.75, KS, 70), (1, KS, 92), (2, KS, 100), (2.75, KS, 70), (3, KS, 90), (3.5, KS, 76)]


# =============================================================================
#  THE HYBRID LAYER — synthesized events placed in time
# =============================================================================
FX = []        # (start seconds, stereo signal, linear gain, reverb send, tag)


def fx(beat, x, db=0.0, pan=0.0, width=1.0, rev=0.12, end=False, tag='fx'):
    x = np.asarray(x, np.float64)
    if x.ndim == 1 or pan or width != 1.0:
        x = dsp.place(x, pan, width)
    t = beat * BEAT - (len(x) / SR if end else 0.0)
    FX.append((t, x, 10 ** (db / 20), rev, tag))


_CRASH = {}


def crash_sample(sf2, tmp):
    """One orchestral crash rendered through FluidSynth (for reversed swells)."""
    if 'x' not in _CRASH:
        part = Part('crash', 0, 48, drum=True)
        part.note(0, 1, CR, 118)
        mid, wav = os.path.join(tmp, 'crash.mid'), os.path.join(tmp, 'crash.wav')
        render_stem(part, sf2, mid, wav, BPM, 10)
        x = load_wav(wav, int(4.5 * SR)).astype(np.float64)
        _CRASH['x'] = x / (np.abs(x).max() + 1e-9)
    return _CRASH['x']


REVCYM = []    # (beat, length in beats, dB) — rendered once the crash sample exists


def revcym(beat, beats=2.0, db=-12.0):
    REVCYM.append((beat, beats, db))


def riser(beat, beats, db=-14.0, f0=160.0, f1=5200.0, tone=0.35, seed=0):
    fx(beat, dsp.riser(beats * BEAT, f0, f1, seed=seed or int(beat), tone=tone), db, rev=0.25, end=True, tag='riser')


def sub(beat, db=-8.0, big=True):
    ch = H(beat)
    f1 = root_hz(ch, 29, 58)
    x = dsp.sub_boom(3.8 if big else 2.0, f0=96 if big else 82, f1=f1, decay=1.15 if big else 0.55,
                     click=0.7 if big else 0.5, seed=int(beat))
    fx(beat, x, db, rev=0.03, tag='sub')


def braam(beat, db=-10.0, bright=1.0, dur=3.4):
    fx(beat, dsp.braam(root_hz(H(beat), 55, 110), dur, bright, seed=int(beat)), db, width=1.0, rev=0.3, tag='braam')


def whoosh(beat, dur=1.6, db=-16.0, p0=-0.7, p1=0.7, f0=2800.0, f1=320.0, peak=0.5):
    """A whoosh whose loudest moment lands on `beat`."""
    x = dsp.whoosh(dur, f0, f1, p0, p1, seed=int(beat * 7), peak=peak)
    fx(beat - peak * dur / BEAT, x, db, rev=0.2, tag='whoosh')


def tick(beat, db=-24.0, f=3150.0, pan=0.0, seed=0):
    fx(beat, dsp.tick(seed, f), db, pan=pan, rev=0.15, tag='tick')


# =============================================================================
#  THE SCORE, SCENE BY SCENE
# =============================================================================
def s_open():
    # 0–8 · darkness; light gathers around the torch
    P['cb'].chord(0, 8, [n('D1'), n('D2')], 74)
    P['vc'].chord(0, 8, [n('D2'), n('A2')], 70)
    P['trem'].chord(2, 6, [n('A5'), n('D6')], 50)
    P['oohs'].chord(3, 5, [n('D4'), n('A4'), n('D5')], 62)
    P['timp'].roll(4, 7.875, n('D2'), 26, 106, rate=8)
    t = dsp.T(8 * BEAT)
    drone = (np.sin(2 * np.pi * hz('D1') * t) + 0.3 * np.sin(4 * np.pi * hz('D1') * t)) * (t / t[-1]) ** 1.6
    fx(0, drone, -14, rev=0.0, tag='drone')
    riser(8, 8, -13, 120, 6000, tone=0.3)
    revcym(8, 3, -11)
    # 8 · "LIBERTY" — the torch ignites on a ♭VI chord (B♭ major)
    tutti(8, 3.9, 'Bb', FF)
    braam(8, -9)
    # 12 · "A NATION CONCEIVED IN LIBERTY." — D major dawn; a lone horn call
    strings(12, 16, MP)
    pad('choir', 12, 16, MP)
    mel(12, 'D4:2 A4:2', ('horns', 0, MF))
    arp_notes('harp', 12, [n(x) for x in ('D3', 'A3', 'D4', 'F#4', 'A4', 'D5', 'F#5', 'A5')], 0.25, MP)


def s_founding():
    # 16–24 · fife & drum: the theme as the Revolution heard it
    mel(16, 'A5 D6:2 E6 | F#6:3 E6:.5 D6:.5', ('piccolo', 0, F), ('flute', -12, MF))
    drums('snare', 16, 24, FIFE_DRUM, 8)
    drums('snare', 24, 32, FIFE_DRUM, 8, 0.82)
    drums('snare', 32, 36, [(.5, SN, 72), (1.5, SN, 70), (2.5, SN, 80), (3, SN, 84), (3.5, SN, 88)], 4)
    P['snare'].roll(36, 39.875, SN, 52, 118, rate=8)
    oompah('pizz', 16, 32, 'D2', 'F#3', 'D4', MF)
    strings(16, 40, PIANO, ('vla', 'vc', 'cb'))
    # 24 · "WE HOLD" / 26 · "THESE TRUTHS" — the orchestra answers on both slams
    strings(24, 40, MF, ('vln1', 'vln2'))
    mel(24, 'A4:2 D5:2 | F#5:3 E5:.5 D5:.5 | E5 D5 B4:2 | A4:4',
        ('horns', -12, FF), ('trumpets', 0, F), ('vln_mel', 0, F))
    mel(24, 'A5:2 D6:2 | F#6:3 E6:.5 D6:.5', ('piccolo', 0, MF))
    stab(24, FF, 1.0)
    stab(26, FF, 1.0)
    osti('vln_fast', 24, 40, ['8', '5'], 'D4', MF, step=0.5, leg=0.78)
    # 32 LIFE · 33 LIBERTY · 34 AND THE PURSUIT OF HAPPINESS.
    stab(32, F, 0.6)
    stab(33, F, 0.6)
    stab(34, FF, 1.6)
    osti('vc_fast', 32, 40, ['1'], 'D2', F, step=0.5, leg=0.78, use_bass=True)
    osti('cb_fast', 32, 40, ['1'], 'D1', F, step=0.5, leg=0.78, use_bass=True)
    P['timp'].roll(36, 39.875, n('A2'), 40, 112, rate=8)
    riser(40, 4, -17)
    revcym(40, 2, -14)


def s_constitution():
    # 40–56 · phrase B: "LIMITED GOVERNMENT." (44) → "UNLIMITED AMBITION." (48)
    mel(40, 'A4 D5:2 E5 | G5:1.5 A5:.5 B5:2 | A5:2 F#5 D5 | E5:4',
        ('trumpets', 0, FF), ('horns', -12, FF), ('vln_mel', 12, F))
    osti('vln_fast', 40, 56, HI16, 'D4', F, acc=ACC4)
    osti('vla_fast', 40, 56, ['5', '1'], 'A3', MF, step=0.5, leg=0.78)
    osti('vc_fast', 40, 56, ['1'], 'D2', F, step=0.5, leg=0.78, use_bass=True)
    osti('cb_fast', 40, 56, ['1'], 'D1', F, step=0.5, leg=0.78, use_bass=True)
    strings(40, 56, F, ('vln2', 'vla', 'vc', 'cb'))
    bassline('tuba', 40, 56, 'F1', MF)
    stab(44, FF, 1.2)
    pad('choir', 48, 56, FF)
    pad('vln1', 48, 56, F)
    P['bells'].chord(48, 4, [n('A4'), n('D5')], F)
    drums('taiko', 48, 56, TAIKO_DRIVE, 4)
    riser(48, 4, -15)
    revcym(48, 2, -12)
    P['kit'].roll(54, 55.875, KS, 50, 112, rate=8)


def s_expansion():
    # 56–72 · westward: a galloping string ostinato and the horns' variant of the theme
    gallop = [(0, .5), (.5, .25), (.75, .25)]
    rhythm('vc_fast', 56, 72, gallop, 1, lambda ch: [ch.bassnote('D2')], F, leg=0.9)
    rhythm('cb_fast', 56, 72, gallop, 1, lambda ch: [ch.bassnote('D1')], F, leg=0.9)
    drums('taiko', 56, 72, TAIKO_GALLOP, 4)
    mel(56, 'F#4 B4:2 C#5 | D5:3 B4 | A4:2 D5:2 | C#5:2 E5:2', ('horns', 0, FF), ('trombones', -12, F))
    mel(64, 'A4:2 D5:2 | C#5:2 E5:2', ('trumpets', 0, FF), ('vln_mel', 12, F))
    osti('vln_fast', 56, 64, ['8', '5'], 'B3', MF, step=0.5, leg=0.78)
    osti('vln_fast', 64, 72, HI16, 'D4', F, acc=ACC4)
    strings(56, 72, MF, ('vln1', 'vln2', 'vla'))
    strings(56, 72, F, ('vc', 'cb'))
    pad('choir', 64, 72, F)
    whoosh(56, 1.8, -17)
    riser(64, 4, -17)


def s_infra():
    # 72–88 · rails and roads: pizzicato machinery, hammer on steel, a whistle
    osti('pizz', 72, 88, HI16, 'D3', F, acc=ACC4, leg=0.78)
    osti('vc_fast', 72, 88, ['1'], 'D2', F, step=0.5, leg=0.78, use_bass=True)
    osti('cb_fast', 72, 88, ['1'], 'D1', MF, step=0.5, leg=0.78, use_bass=True)
    strings(72, 88, MF, ('vln1', 'vln2', 'vla'))
    pad('horns', 72, 88, F)
    hammer = [72, 74, 76, 78, 80, 81, 82, 83] + list(np.arange(84, 88, 0.5))
    for i, b in enumerate(hammer):
        fx(b, dsp.anvil(root_hz(H(b), 650, 1300), 1.4, seed=i), -19 + 4 * (b - 72) / 16, pan=0.25, rev=0.3, tag='anvil')
    for i, b in enumerate(np.arange(76, 88, 0.5)):
        fx(b, dsp.chuff(i), -23 + 9 * (b - 76) / 12, pan=-0.2, rev=0.15, tag='chuff')
    fx(84, dsp.whistle([hz('A4'), hz('C#5'), hz('E5')], 1.6), -15, pan=0.35, rev=0.4, tag='whistle')
    drums('kit', 80, 86, [(o, KS, 74 + 6 * o) for o in (0, .5, 1, 1.5, 2, 2.5, 3, 3.5)], 4)
    P['kit'].roll(86, 87.875, KS, 70, 120, rate=8)
    stab(80, FF, 1.2)
    riser(88, 4, -13, 200, 7000)
    revcym(88, 2, -10)


def s_industry():
    # 88–104 · "STEEL. RAIL. LIGHT." — the theme in steel; the city switches on at 100
    mel(88, 'A4 D5:2 E5 | F#5:3 E5:.5 D5:.5 | B4:2 C#5:2 | D5:4',
        ('trumpets', 0, FF), ('horns', -12, FF), ('vln_mel', 12, F))
    lowb = [(0, .7), (1.5, .7), (3, .7)]
    rhythm('trombones', 88, 100, lowb, 4, lambda ch: [ch.rootnote('F2'), ch.rootnote('F2') + 7], F)
    rhythm('tuba', 88, 100, lowb, 4, lambda ch: [ch.bassnote('F1')], F)
    osti('cb_fast', 88, 104, LOW16, 'D1', F, acc=ACC332, use_bass=True)
    osti('vc_fast', 88, 104, LOW16, 'D2', F, acc=ACC332, use_bass=True)
    osti('vln_fast', 88, 104, HI16, 'D4', F, acc=ACC4)
    strings(88, 104, F, ('vln1', 'vln2', 'vla'))
    for i, b in enumerate([89.5, 91.5, 93.5, 95.5]):
        fx(b, dsp.anvil(root_hz(H(b), 650, 1300), 1.2, seed=20 + i), -18, pan=-0.3, rev=0.3, tag='anvil')
    stab(96, FF, 1.6)
    stab(98, FF, 1.6)
    # 100 · LIGHT.
    fx(100, dsp.zap(), -13, pan=0.1, rev=0.35, tag='zap')
    arp_notes('glock', 100, [n(x) for x in ('D6', 'F#6', 'A6', 'D7', 'F#7', 'A7')], 0.125, F)
    P['celesta'].chord(100, 3, [n('D5'), n('F#5'), n('A5'), n('D6')], F)
    pad('choir', 100, 104, FF)
    P['bells'].chord(100, 4, [n('D5'), n('A4')], F)
    tutti(100, 3.6, 'D', FF)


def s_flight():
    # 104–120 · "WE TOOK TO THE AIR." — the violins soar; two jets cross the frame
    mel(104, 'E5 G5 B5:2 | A5:3 E5 | F#5:2 A5:2 | D6:2 B5:2', ('vln_mel', 0, F), ('flute', 0, MF), ('vln_mel', -12, MF))
    osti('vln_fast', 104, 120, HI16, 'E4', MF, acc=ACC4)
    osti('vla_fast', 104, 120, ['5', '1'], 'A3', MP, step=0.5, leg=0.78)
    strings(104, 120, MF, ('vln2', 'vla', 'vc', 'cb'))
    osti('harp', 104, 111, ['1', '5', '8', '10', '12', '10', '8', '5'], 'E3', MF, step=0.5, leg=1.6)
    gliss('harp', 111, 112, 'A3', 'A6', F)
    pad('horns', 112, 120, F)
    pad('oohs', 112, 120, MF)
    stab(112, FF, 1.4)
    whoosh(114.5 + 1.3 / BEAT, 2.6, -11, p0=0.85, p1=-0.85, f0=2600, f1=300)
    whoosh(116 + 1.3 / BEAT, 2.6, -11, p0=-0.85, p1=0.85, f0=2900, f1=330)


def s_abundance():
    # 120–136 · "ABUNDANCE." — a parade march; the sky darkens on G minor
    tune = 'A4:.75 A4:.25 D5 F#5 A5 | B5:2 G5:2 | A5 E5 C#5 E5 | D5:2 Bb4:2'
    mel(120, tune, ('trumpets', 0, FF), ('horns', -12, F), ('vln_mel', 12, F), ('glock', 12, MF))
    drums('kit', 120, 136, MARCH, 4)
    drums('kit', 120, 136, [(0, BD, 100), (2, BD, 90)], 4)
    for s in np.arange(120, 136, 2.0):                       # oom: root, then fifth
        ch = H(s)
        r = ch.bassnote('F1')
        P['tuba'].note(s, 0.7, r if int(s) % 4 == 0 else r + 7 - (12 if r + 7 > n('D2') else 0), hv(F))
    for s in np.arange(121, 136, 2.0):
        ch = H(s)
        P['trombones'].chord(s, 0.6, ch.voicing('A2', 'D4', 3), hv(MF))
    osti('vln_fast', 120, 136, ['8', '5'], 'D4', F, step=0.5, leg=0.78)
    strings(120, 136, MF)
    pad('choir', 124, 136, F)
    stab(124, FF, 1.2)


def s_arsenal():
    # 136–152 · war drums and D minor; THE ARSENAL OF DEMOCRACY breaks into D major
    mel(136, 'A3 D4:2 E4 | F4:3 D4 | G4:2 F4 D4 | F#4:4', ('trombones', 0, FFF), ('horns', 0, FF), ('tuba', -12, FF))
    drums('taiko', 136, 152, TAIKO_WAR, 4)
    drums('kit', 136, 148, [(3 + i / 4, KS, 70 + 12 * i) for i in range(4)], 4)
    osti('cb_fast', 136, 152, LOW16, 'D1', FF, acc=ACC332, use_bass=True)
    osti('vc_fast', 136, 152, LOW16, 'D2', FF, acc=ACC332, use_bass=True)
    pad('trem', 136, 152, F)
    pad('choir', 136, 152, FF)
    strings(136, 152, F, ('vla', 'vc', 'cb'))
    for b in (136, 140, 144):
        stab(b, FFF, 1.0)
    P['trumpets'].chord(148, 3.8, [n('D5'), n('F#5'), n('A5')], FF)
    P['bells'].chord(148, 4, [n('D5'), n('A4')], FF)
    braam(148, -9)
    riser(148, 4, -15)


def s_prosperity():
    # 152–167 · "PROSPERITY, AT SCALE." — open, warm, Americana; then the floor drops
    mel(152, 'B4:2 E5:2 | C#5 E5 A5:2 | F#5:3 E5:.5 D5:.5 | D5:3', ('trumpets', 0, MF), ('vln_mel', -12, MP))
    osti('piano', 152, 167, ['1', '5', '8', '10', '12', '10', '8', '5'], 'E3', MP, step=0.5, leg=0.95)
    osti('pizz', 152, 167, ['1'], 'D2', MF, step=1.0, use_bass=True)
    strings(152, 167.25, MF)
    pad('oohs', 152, 167.25, MP)
    pad('horns', 160, 167.25, MF)
    stab(160, F, 1.4)


def s_cosmos():
    # 168–176 · T-minus: a held A, a clock, a heartbeat; "4 · 3 · 2 · 1"
    P['cb'].note(168, 8, 'A1', MF)
    P['lo_trem'].chord(168, 8, [n('A2'), n('E3')], MP)
    P['trem'].chord(168, 8, [n('E6'), n('A6')], PIANO)
    for i, b in enumerate(np.arange(168, 176, 0.5)):
        tick(b, -25 + (6 if b >= 172 else 0) + (3 if i % 2 == 0 else 0), 3150 if i % 2 == 0 else 2500,
             pan=0.3 if i % 2 else -0.3, seed=i)
    for b in (168, 170):
        fx(b, dsp.heartbeat(), -8, rev=0.05, tag='heartbeat')
    for k, b in enumerate((172, 173, 174, 175)):
        v = 78 + 12 * k
        P['timp'].note(b, 0.9, 'A2', v)
        P['kit'].note(b, 0.5, BD, v)
        P['trombones'].chord(b, 0.5, [n('A2'), n('E3'), n('G3')], v)
        P['horns'].chord(b, 0.5, [n('C#4'), n('E4'), n('G4')], v - 4)
        fx(b, dsp.heartbeat(), -9 + 1.5 * k, rev=0.05, tag='heartbeat')
    riser(176, 8, -11, 120, 7000, tone=0.45)
    revcym(176, 2, -9)
    P['kit'].roll(174, 175.875, KS, 50, 118, rate=8)
    # 176 · LIFTOFF — the theme at full power over the roar of the engines
    t = dsp.T(9.0)
    roar = dsp.rumble(9.0, seed=69) * np.clip(t / 0.25, 0, 1) * np.clip((8.6 - t) / 4.5, 0, 1)
    fx(176, roar, -9, width=1.3, rev=0.08, tag='rumble')
    mel(176, 'A4 D5:2 E5 | F#5:3 E5:.5 D5:.5', ('trumpets', 0, FFF), ('horns', -12, FF), ('vln_mel', 12, FF))
    tutti(176, 4, 'D', FF)
    osti('vln_fast', 176, 184, HI16, 'D4', FF, acc=ACC4)
    osti('vc_fast', 176, 184, LOW16, 'D2', FF, acc=ACC332, use_bass=True)
    osti('cb_fast', 176, 184, LOW16, 'D1', FF, acc=ACC332, use_bass=True)
    drums('taiko', 176, 184, TAIKO_DRIVE, 4)
    strings(180, 184, FF)
    pad('choir', 180, 184, FF)
    # 184 · earthrise — "WE LEFT THE EARTH." Everything falls away but wonder
    mel(184, 'E5:2 D5 B4 | A4:4', ('vln_mel', 0, MF), ('flute', 12, MP))
    strings(184, 192, MP)
    pad('oohs', 184, 192, MP)
    osti('celesta', 184, 192, ['1', '5', '8', '10'], 'G5', MP, leg=0.9)
    osti('harp', 184, 192, ['1', '5', '8', '10', '12', '10', '8', '5'], 'G2', MP, step=0.5, leg=1.6)


def s_silicon():
    # 192–208 · "WE TAUGHT SAND TO THINK." — an infinite zoom: pulses, plucks, a Shepard tone
    pad('pad', 192, 208, MF)
    shape = [0, 2, 4, 2, 1, 3, 5, 3]
    for i, b in enumerate(np.arange(192, 208, 0.25)):
        tones = H(b).tones('B4', 'F#6')
        p = tones[shape[i % 8] % len(tones)]
        fx(b, dsp.pluck(hz(p), 0.45, bright=0.7 + 0.5 * (b - 192) / 16), -21 + 4 * (b - 192) / 16,
           pan=0.4 if i % 2 else -0.4, rev=0.3, tag='pluck')
    t = dsp.T(16 * BEAT)
    fx(192, dsp.shepard(16 * BEAT, rate=0.32) * np.clip(t / 1.5, 0, 1) * np.clip((t[-1] - t) / 0.4, 0, 1),
       -19, width=1.2, rev=0.3, tag='shepard')
    for i, b in enumerate(np.arange(192, 208, 0.25)):
        tick(b, -31 + (5 if i % 4 == 0 else 0), 5200, pan=0.5 if i % 2 else -0.5, seed=100 + i)
    mel(192, 'F#5 B5:2 C#6 | D6:3 B5 | A5:2 D6:2 | C#6:2 E6:2', ('celesta', 0, F), ('glock', 0, MF))
    osti('vln_fast', 192, 200, ['8', '5'], 'B3', MF, step=0.5, leg=0.78)
    strings(192, 208, MF)
    # 200 · the transistor: the pulse doubles and the engine room starts to turn over
    stab(200, FF, 1.2)
    fx(200, dsp.zap(), -15, rev=0.3, tag='zap')
    osti('vln_fast', 200, 208, HI16, 'B3', MF, acc=ACC4)
    osti('cb_fast', 200, 208, ['1'], 'D1', F, step=0.5, leg=0.78, use_bass=True)
    osti('vc_fast', 204, 208, ['1', '1', '8', '1'], 'D2', F, acc=ACC4, use_bass=True)
    drums('taiko', 204, 208, [(0, TK_L, 104), (1, TK_M, 84), (2, TK_L, 100), (3, TK_M, 88), (3.5, TK_M, 96)], 4)
    pad('oohs', 200, 208, MF)
    riser(208, 4, -16)


def s_innovation():
    # 208–224 · "WE CAUGHT THE ROCKET." — the engine room: everything in sixteenths
    osti('cb_fast', 208, 224, LOW16, 'D1', FF, acc=ACC332, use_bass=True)
    osti('vc_fast', 208, 224, LOW16, 'D2', FF, acc=ACC332, use_bass=True)
    osti('vln_fast', 208, 224, HI16, 'B3', F, acc=ACC4)
    osti('vla_fast', 208, 224, ['5', '3', '1', '3'], 'F#3', F, acc=ACC4)
    drums('taiko', 208, 224, TAIKO_DRIVE, 4)
    mel(208, 'F#4:.75 F#4:.25 B4:2 C#5 | D5:3 B4 | A4:2 D5:2 | C#5:2 E5:2',
        ('horns', 0, FF), ('trombones', -12, F), ('trumpets', 0, F))
    strings(208, 224, F)
    pad('choir', 216, 224, F)
    braam(208, -11, 0.8)
    braam(212, -12, 0.7)
    fx(216, dsp.anvil(hz('D3'), 3.2, seed=216, decay=2.6), -4, rev=0.4, tag='anvil')   # the arms close: clang
    P['bells'].chord(216, 4, [n('D5'), n('A4')], F)
    riser(216, 4, -15)
    riser(224, 4, -14)
    revcym(224, 2, -11)
    P['kit'].roll(222, 223.875, KS, 60, 120, rate=8)


def s_frontier():
    # 224–248 · ENERGY · WORLDS · MINDS — the frontier theme, three booms
    mel(224, 'A4 D5:2 E5 | F#5:3 E5 | D5:2 F5:2 | E5 G5:3 | F#5 A5:3 | A5:2 G5 E5',
        ('trumpets', 0, FFF), ('horns', -12, FF), ('vln_mel', 12, FF))
    osti('vln_fast', 224, 248, HI16, 'D4', FF, acc=ACC4)
    osti('vla_fast', 224, 248, ['5', '1', '5', '3'], 'A3', F, acc=ACC4)
    osti('vc_fast', 224, 248, LOW16, 'D2', FF, acc=ACC332, use_bass=True)
    osti('cb_fast', 224, 248, LOW16, 'D1', FF, acc=ACC332, use_bass=True)
    strings(224, 248, FF)
    pad('choir', 224, 248, FF)
    rhythm('trombones', 224, 248, [(0, 1.9), (2, 1.9)], 4, lambda ch: [ch.rootnote('F2'), ch.rootnote('F2') + 7], F)
    bassline('tuba', 224, 248, 'F1', F)
    drums('taiko', 224, 248, TAIKO_WAR, 4)
    for b in (224, 232, 240):
        ch = H(b)
        P['bells'].chord(b, 4, [ch.rootnote('A4'), ch.rootnote('A4') + 7], FF)
        if b > 224:                                          # (224's roll ends innovation)
            P['kit'].roll(b - 1, b - 0.125, KS, 60, 116, rate=8)
    braam(232, -8)
    riser(232, 4, -16)
    riser(240, 4, -15)
    riser(248, 4, -14, 300, 8000)
    revcym(248, 4, -10)


def s_memory():
    # 248–256 · time runs backwards: 2024 … 1776, one plate per beat over a walking bass
    walk = ['D2', 'C#2', 'B1', 'A1', 'G1', 'F#1', 'E1']
    for i, nb in enumerate(walk):
        d = 2 if i == 6 else 1
        P['cb'].note(248 + i, d, nb, F)
        P['vc'].note(248 + i, d, n(nb) + 12, F)
    mel(248, 'F#5 E5 D5 C#5 B4 A4 G4:2', ('vln_mel', 0, F), ('vln_mel', -12, MF))
    for b in range(248, 256):
        ch = H(b)
        P['piano'].chord(b, 0.95, [ch.bassnote('D2')] + ch.voicing('F#3', 'D5', 3), hv(F - 2 * (b - 248)))
        if b > 248:
            revcym(b, 1, -21)
    for i, b in enumerate(np.arange(248, 256, 0.5)):
        tick(b, -23, 2400 if i % 2 else 2900, pan=-0.3 if i % 2 else 0.3, seed=200 + i)
    whoosh(250, 8 * BEAT, -17, p0=0.6, p1=-0.6, f0=6500, f1=260, peak=0.25)
    # 256 · "250" / "YEARS" — the soft swell
    gliss('harp', 255.25, 256, 'G3', 'G6', F, key=7)
    strings(256, 264, MF)
    pad('choir', 256, 264, MF)
    pad('oohs', 256, 260, MF)
    P['bells'].chord(256, 4, [n('G4'), n('D5')], F)
    osti('celesta', 256, 260, ['1', '5', '8', '10'], 'G5', MP, leg=0.9)
    mel(256, 'D5:2 B4:2 | E5:3 C#5', ('vln_mel', 0, F), ('horns', -12, MF))
    # 260–264 · the last breath before ONWARD.
    P['timp'].roll(260, 263.875, n('A2'), 50, 124, rate=8)
    P['kit'].roll(262, 263.875, KS, 50, 120, rate=8)
    pad('horns', 260, 264, F)
    pad('trombones', 260, 264, F)
    pad('trem', 260, 264, F)
    riser(264, 8, -11, 140, 8000, tone=0.45)
    revcym(264, 4, -8)


def s_final():
    # 264 · ONWARD. — the theme one last time, climbing to the high D
    mel(264, 'D5:4 | A4 D5:2 E5 | G5:2 A5 B5 | A5:2 B5 C#6 | D6:6',
        ('trumpets', 0, FFF), ('horns', -12, FF), ('vln_mel', 0, FF), ('piccolo', 12, MF))
    tutti(264, 3.9, 'D', FFF)
    osti('vln_fast', 264, 280, HI16, 'D4', FF, acc=ACC4)
    osti('vla_fast', 264, 280, ['5', '1', '5', '3'], 'A3', F, acc=ACC4)
    osti('vc_fast', 264, 280, LOW16, 'D2', FF, acc=ACC332, use_bass=True)
    osti('cb_fast', 264, 280, LOW16, 'D1', FF, acc=ACC332, use_bass=True)
    strings(268, 280, FF)
    pad('choir', 268, 280, FF)
    rhythm('trombones', 268, 280, [(0, 1.9), (2, 1.9)], 4, lambda ch: [ch.rootnote('F2'), ch.rootnote('F2') + 7], FF)
    bassline('tuba', 268, 280, 'F1', F)
    drums('taiko', 264, 280, TAIKO_WAR, 4)
    P['bells'].chord(264, 4, [n('D5'), n('A4')], FF)
    P['bells'].chord(272, 4, [n('D5'), n('G4')], F)
    P['kit'].roll(279, 279.875, KS, 70, 122, rate=8)
    # 280 · the last chord, and the last low note
    tutti(280, 6.5, 'D', FF)
    P['bells'].chord(280, 6, [n('D5'), n('A4'), n('D4')], FF)
    P['timp'].roll(280, 284, n('D2'), 112, 36, rate=8)
    fx(280, dsp.sub_boom(6.0, 70, hz('D1'), 0.15, 2.4, 0.4, seed=280), -8, rev=0.03, tag='sub')


def s_hits():
    """The shared vocabulary of every hit in the timeline."""
    for beat, kind, scene in HITS:
        ch = H(beat)
        tp = timp_pitch(ch)
        if kind == 'boom':
            P['kit'].note(beat, 1, BD, 127)
            P['kit'].note(beat, 2, CR, 116)
            P['timp'].chord(beat, 2, [tp, tp + 7 if tp + 7 <= 52 else tp - 5], 124)
            P['taiko'].chord(beat, 1, [TK_L, TK_M], 124)
            P['bigdrum'].note(beat, 2, 36, 127)
            sub(beat, -7, True)
            if not any(r[0] == beat for r in REVCYM):
                revcym(beat, 2, -13)
        elif kind == 'slam':
            P['kit'].note(beat, 1, BD, 114)
            P['timp'].note(beat, 1.5, tp, 112)
            P['taiko'].note(beat, 1, TK_M, 116)
            P['bigdrum'].note(beat, 1.5, 40, 104)
            sub(beat, -13, False)
        elif kind == 'accent':
            P['timp'].note(beat, 1, tp, 92)
            P['kit'].note(beat, 0.5, BD, 82)
        elif kind == 'soft':
            revcym(beat, 4, -11)
            P['glock'].chord(beat, 2, [ch.rootnote('D6'), ch.rootnote('D6') + 7], MF)
            fx(beat, dsp.sub_boom(3.0, 60, root_hz(ch, 29, 58), 0.2, 1.4, 0.1, seed=int(beat)), -15, rev=0.05, tag='sub')
        elif kind == 'end':
            P['kit'].note(beat, 1, BD, 116)
            P['kit'].note(beat, 2, CR, 104)
            P['bigdrum'].note(beat, 2, 36, 120)


SECTIONS = [s_open, s_founding, s_constitution, s_expansion, s_infra, s_industry, s_flight, s_abundance,
            s_arsenal, s_prosperity, s_cosmos, s_silicon, s_innovation, s_frontier, s_memory, s_final, s_hits]


def compose():
    for f in SECTIONS:
        f()
    for part in P.values():
        humanize(part)
    # Common tones hold across chord changes in the sustained parts.
    for name in PADS:
        notes = sorted(P[name].notes, key=lambda x: (x[2], x[0]))
        out = []
        for nt in notes:
            if out and out[-1][2] == nt[2] and abs(out[-1][1] - nt[0]) < 0.02:
                out[-1][1] = max(out[-1][1], nt[1])
            else:
                out.append(list(nt))
        P[name].notes = out
    # Expression: sustained parts follow the intensity curve.
    for name in PADS:
        last = None
        for b in np.arange(0, END + 1e-9, 0.125):
            v = int(round(34 + 93 * intensity(b) ** 0.8))
            if v != last:
                P[name].cc(b, 11, v)
                last = v
    # Everything else releases with the last chord.
    for name, part in P.items():
        if name not in PADS and not part.drum and name not in ('timp', 'taiko', 'bigdrum', 'bells'):
            part.env([(280, 127), (283, 104), (286.5, 40), (288, 0)])


# =============================================================================
#  RENDER · MIX · MASTER
# =============================================================================
def render_parts(sf2, stem_dir, jobs):
    busy = [p for p in P.values() if p.busy()]

    def one(part):
        mid = os.path.join(stem_dir, part.name + '.mid')
        wav = os.path.join(stem_dir, part.name + '.wav')
        new = os.path.join(stem_dir, part.name + '.new.mid')
        write_midi([part], new, BPM, END + 8)
        same = os.path.exists(wav) and os.path.exists(mid) and open(new, 'rb').read() == open(mid, 'rb').read()
        os.replace(new, mid)
        if not same:                      # re-render only parts whose notes changed
            render_stem(part, sf2, mid, wav, BPM, END + 8)
        return part.name, wav
    with ThreadPoolExecutor(jobs) as ex:
        return dict(ex.map(one, busy))


GROUPS = {
    'brass': ['horns', 'trumpets', 'trombones', 'tuba', 'brass'],
    'strings': ['vln1', 'vln2', 'vla', 'vc', 'cb', 'vln_mel', 'trem', 'lo_trem'],
    'engine': ['vln_fast', 'vla_fast', 'vc_fast', 'cb_fast', 'pizz'],
    'choir': ['choir', 'oohs'],
    'winds': ['piccolo', 'flute'],
    'colour': ['harp', 'celesta', 'glock', 'bells', 'piano', 'pad'],
    'drums': ['timp', 'taiko', 'bigdrum', 'kit', 'snare'],
}


def kpower(x):
    """K-weighted power per sample (BS.1770 pre-filter), for loudness over any span."""
    return (dsp.kweight(x) ** 2).sum(axis=1)


def loudness_table(buses, title):
    """Mean loudness of each bus in each scene (LUFS-like, pre-master)."""
    names = list(SC)
    cols = list(buses)
    pw = {c: np.concatenate([[0.0], np.cumsum(kpower(buses[c]))]) for c in cols}
    print(f'\n  {title}\n  {"scene":13s}' + ''.join(f'{c[:7]:>8s}' for c in cols))
    for i, name in enumerate(names):
        b0, b1 = SC[name], (SC[names[i + 1]] if i + 1 < len(names) else END)
        i0, i1 = int(b0 * BEAT * SR), int(b1 * BEAT * SR)
        row = []
        for c in cols:
            m = (pw[c][i1] - pw[c][i0]) / (i1 - i0)
            row.append(-0.691 + 10 * np.log10(m) if m > 1e-12 else -99)
        print(f'  {name:13s}' + ''.join(f'{v:8.1f}' if v > -90 else '       ·' for v in row))


def mix(stems, N, sf2, stem_dir, report):
    dry = np.zeros((N, 2), np.float64)
    send = np.zeros((N, 2), np.float64)
    group_of = {p: g for g, ps in GROUPS.items() for p in ps}
    gbus = {g: np.zeros((N, 2), np.float64) for g in GROUPS} if report else {}
    levels = []
    for name, wav in stems.items():
        part = P[name]
        x = dsp.place(load_wav(wav, N).astype(np.float64), part.pan, part.width)
        raw = dsp.lufs(x)
        if np.isfinite(raw):
            x *= 10 ** ((part.level - raw) / 20)
        dry += x
        send += x * part.rev
        if report:
            gbus[group_of.get(name, 'colour')] += x
            levels.append((name, dsp.lufs(x), 20 * np.log10(np.abs(x).max() + 1e-12)))
    # Reversed cymbals, now that the crash sample exists.
    crash = crash_sample(sf2, stem_dir)
    for beat, beats, db in REVCYM:
        L = int(beats * BEAT * SR)
        x = crash[:L][::-1].copy()
        x *= (np.linspace(0, 1, len(x)) ** 1.2)[:, None]
        fx(beat, x, db, rev=0.35, end=True, tag='revcym')
    hyb = np.zeros((N, 2), np.float64)
    hsend = np.zeros((N, 2), np.float64)
    tags = {}
    for tag in sorted({e[4] for e in FX}):
        bus, bsend = np.zeros((N, 2), np.float64), np.zeros((N, 2), np.float64)
        for t, x, g, rv, tg in FX:
            if tg == tag:
                dsp.add(bus, x, t, g)
                dsp.add(bsend, x, t, g * rv)
        raw = dsp.lufs(bus)
        k = 10 ** ((FX_LEVEL.get(tag, -30.0) - raw) / 20) if np.isfinite(raw) else 1.0
        hyb += k * bus
        hsend += k * bsend
        if report:
            tags[tag] = k * bus
    ir = dsp.hall_ir()
    wet = dsp.reverb(dsp.filt(send + hsend, 'hp', 140), ir)
    orch = dry + 0.62 * wet
    if report:
        print('\n  part              LUFS    peak dBFS   (dry, after gain)')
        for name, lu, pk in sorted(levels, key=lambda r: -r[1]):
            print(f'  {name:14s} {lu:7.1f}   {pk:7.1f}')
        for tag, x in sorted(tags.items()):
            print(f'  fx:{tag:11s} {dsp.lufs(x):7.1f}   {20 * np.log10(np.abs(x).max() + 1e-12):7.1f}')
        print(f'  {"HYBRID":14s} {dsp.lufs(hyb):7.1f}   {20 * np.log10(np.abs(hyb).max()):7.1f}')
        print(f'  {"ORCHESTRA dry":14s} {dsp.lufs(dry):7.1f}   {20 * np.log10(np.abs(dry).max()):7.1f}')
        print(f'  {"reverb":14s} {dsp.lufs(0.62 * wet):7.1f}')
        gbus['hybrid'] = hyb
        loudness_table(gbus, 'group loudness by scene (pre-master)')
        loudness_table(tags, 'hybrid layers by scene (pre-master)')
    return orch, hyb


def soft_clip(x, k=0.75):
    a = np.abs(x)
    over = a > k
    y = x.copy()
    y[over] = np.sign(x[over]) * (k + (1 - k) * np.tanh((a[over] - k) / (1 - k)))
    return y


def master(orch, hyb, target=-14.0, ceiling=-1.7):
    x = orch + hyb
    x = dsp.filt(x, 'hp', 24)
    x = dsp.filt(x, 'lowshelf', 90, 0.7, 0.5)
    x = dsp.filt(x, 'peak', 2800, 0.7, 1.5)       # presence: the soundfont samples are dark
    x = dsp.filt(x, 'highshelf', 5200, 0.7, 3.5)  # air
    x *= 10 ** ((target - 2 - dsp.lufs(x)) / 20)
    x, gr = dsp.glue(x, thresh_db=-17, ratio=2.0)
    gain = 10 ** ((target - dsp.lufs(x)) / 20)
    for _ in range(3):
        y, lim = dsp.limiter(soft_clip(x * gain), ceiling)
        err = target - dsp.lufs(y)
        if abs(err) < 0.15:
            break
        gain *= 10 ** (err / 20)
    # Natural ending: the picture fades over the last 1.4 s; the music a breath longer.
    fo = int(1.8 * SR)
    y[-fo:] *= (np.cos(np.linspace(0, np.pi / 2, fo)) ** 2)[:, None]
    y[:int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))[:, None]
    return y, gr, lim


def write_wav16(path, x, seed=7):
    """16-bit PCM with TPDF dither."""
    r = np.random.default_rng(seed)
    d = (r.random(x.shape) - r.random(x.shape)) / 32768.0
    q = np.clip(np.round((x + d) * 32767), -32768, 32767).astype(np.int16)
    wavfile.write(path, SR, q)


def scene_report(y):
    t, st = dsp.short_term(y, 3.0, 0.25)
    print('\n  scene           beats      short-term LUFS  (mean / max)')
    names = list(SC)
    for i, name in enumerate(names):
        b0 = SC[name]
        b1 = SC[names[i + 1]] if i + 1 < len(names) else END
        m = (t >= b0 * BEAT) & (t < b1 * BEAT)
        if m.any():
            print(f'  {name:14s} {b0:4d}–{b1:<4d}   {st[m].mean():6.1f} / {st[m].max():6.1f}')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[1])
    ap.add_argument('--sf2', default=next((p for p in SF2_CANDIDATES if os.path.exists(p)), SF2_CANDIDATES[0]))
    ap.add_argument('--out', default=os.path.join(ROOT, 'out'))
    ap.add_argument('--jobs', type=int, default=min(8, os.cpu_count() or 2))
    ap.add_argument('--target', type=float, default=-14.0, help='integrated loudness, LUFS')
    ap.add_argument('--clean', action='store_true', help='delete the stem cache (out/stems) afterwards')
    ap.add_argument('--midi-only', action='store_true')
    a = ap.parse_args()

    t0 = time.time()
    compose()
    os.makedirs(a.out, exist_ok=True)
    busy = [p for p in P.values() if p.busy()]
    write_midi(busy, os.path.join(a.out, 'score.mid'), BPM, END, multitrack=True)
    print(f'composed {sum(len(p.notes) for p in busy)} notes in {len(busy)} parts, '
          f'{len(FX)} hybrid events, {len(HITS)} hits · {DUR:.2f} s at {BPM} BPM')
    if a.midi_only:
        return
    if not shutil.which('fluidsynth'):
        sys.exit('fluidsynth not found (apt install fluidsynth)')
    stem_dir = os.path.join(a.out, 'stems')
    os.makedirs(stem_dir, exist_ok=True)
    stems = render_parts(a.sf2, stem_dir, a.jobs)
    print(f'rendered {len(stems)} stems with {os.path.basename(a.sf2)} in {time.time() - t0:.1f} s')

    N = int(round(DUR * SR))
    orch, hyb = mix(stems, N, a.sf2, stem_dir, True)
    wavfile.write(os.path.join(stem_dir, 'hybrid.wav'), SR, hyb.astype(np.float32))
    y, gr, lim = master(orch, hyb, a.target)
    out = os.path.join(a.out, 'score.wav')
    write_wav16(out, y)
    if a.clean:
        shutil.rmtree(stem_dir, ignore_errors=True)
    scene_report(y)
    print(f'\nwrote {out}: {len(y) / SR:.3f} s · {dsp.lufs(y):.1f} LUFS · true peak {dsp.true_peak_db(y):.1f} dBTP'
          f' · glue {gr:.1f} dB · limiter {lim:.1f} dB · {time.time() - t0:.0f} s total')


if __name__ == '__main__':
    main()
