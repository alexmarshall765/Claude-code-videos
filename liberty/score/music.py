"""
LIBERTY — EPIC CUT · score/music.py

The musical data layer: note names, chord symbols and voicings, MIDI "parts"
(one General MIDI instrument each), MIDI file writing and FluidSynth stem
rendering. Time is measured in beats; the tempo comes from timeline.js.
"""
import itertools
import re
import subprocess

import mido
import numpy as np
from scipy.io import wavfile

NOTE_PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def pc_of(name):
    """'F#' -> 6, 'Bb' -> 10."""
    return (NOTE_PC[name[0]] + name[1:].count('#') - name[1:].count('b')) % 12


def n(note):
    """Note name -> MIDI number ('C4' = 60, 'F#5' = 78). Integers pass through."""
    if isinstance(note, (int, np.integer)):
        return int(note)
    m = re.fullmatch(r'([A-G][#b]?)(-?\d)', note)
    if not m:
        raise ValueError(f'bad note {note!r}')
    return 12 * (int(m[2]) + 1) + pc_of(m[1])


def hz(note):
    return 440.0 * 2 ** ((n(note) - 69) / 12)


QUALITY = {
    '': (0, 4, 7), 'm': (0, 3, 7), '5': (0, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10),
    'maj7': (0, 4, 7, 11), 'sus4': (0, 5, 7), '7sus4': (0, 5, 7, 10), 'add9': (0, 2, 4, 7),
    'm9': (0, 2, 3, 7, 10), 'sus2': (0, 2, 7),
}


class Chord:
    """A chord symbol such as 'D', 'Bm', 'Em7', 'A7sus4', 'D/F#' or 'Bb'."""

    def __init__(self, sym):
        m = re.fullmatch(r'([A-G][#b]?)(maj7|m7|m9|7sus4|sus4|sus2|add9|m|7|5)?(?:/([A-G][#b]?))?', sym)
        if not m:
            raise ValueError(f'bad chord {sym!r}')
        self.sym = sym
        self.root = pc_of(m[1])
        self.pcs = sorted({(self.root + i) % 12 for i in QUALITY[m[2] or '']})
        self.bass = pc_of(m[3]) if m[3] else self.root
        self.third = next((p for p in self.pcs if (p - self.root) % 12 in (3, 4)), None)

    def tones(self, lo, hi, omit=()):
        """Every chord tone between two notes (inclusive)."""
        return [p for p in range(n(lo), n(hi) + 1) if p % 12 in self.pcs and p % 12 not in omit]

    def bassnote(self, lo):
        """Lowest bass note (root, or the slash bass) at or above `lo`."""
        return next(p for p in range(n(lo), n(lo) + 12) if p % 12 == self.bass)

    def rootnote(self, lo):
        return next(p for p in range(n(lo), n(lo) + 12) if p % 12 == self.root)

    def fifthnote(self, lo):
        return next(p for p in range(n(lo), n(lo) + 12) if p % 12 == (self.root + 7) % 12)

    def voicing(self, lo, hi, k):
        """k chord tones spread evenly through [lo, hi] (a full, open voicing)."""
        t = self.tones(lo, hi)
        if len(t) <= k:
            return t
        idx = np.round(np.linspace(0, len(t) - 1, k)).astype(int)
        return sorted({t[i] for i in idx})


class Part:
    """One instrument: notes and controller events, in beats."""

    def __init__(self, name, bank=0, prog=0, drum=False, gain=0.0, pan=0.0, rev=0.25, width=1.0, cc11=127):
        self.name, self.bank, self.prog, self.drum = name, bank, prog, drum
        self.gain, self.pan, self.rev, self.width = gain, pan, rev, width
        self.notes = []   # [start, end, pitch, vel]
        self.ccs = []     # [beat, controller, value]
        self.cc11 = cc11

    def note(self, beat, dur, pitch, vel):
        if dur <= 0:
            return
        self.notes.append([float(beat), float(beat + dur), n(pitch), int(np.clip(round(vel), 1, 127))])

    def chord(self, beat, dur, pitches, vel):
        for p in pitches:
            self.note(beat, dur, p, vel)

    def line(self, beat, seq, vel, legato=1.0):
        """A melody: seq = [(note | None, beats), ...]; returns the end beat."""
        for item in seq:
            p, d = item[0], item[1]
            v = item[2] if len(item) > 2 else vel
            if p is not None:
                self.note(beat, d * legato, p, v)
            beat += d
        return beat

    def cc(self, beat, ctrl, val):
        self.ccs.append([float(beat), int(ctrl), int(np.clip(round(val), 0, 127))])

    def env(self, pts, ctrl=11, step=0.125):
        """Piecewise-linear controller envelope through (beat, value) points."""
        for (b0, v0), (b1, v1) in zip(pts, pts[1:]):
            k = max(1, int(round((b1 - b0) / step)))
            for i in range(k):
                self.cc(b0 + (b1 - b0) * i / k, ctrl, v0 + (v1 - v0) * i / k)
        self.cc(pts[-1][0], ctrl, pts[-1][1])

    def roll(self, b0, b1, pitch, v0, v1, rate=8):
        """Drum / timpani roll: `rate` strokes per beat with a velocity ramp."""
        k = max(1, int(round((b1 - b0) * rate)))
        for i in range(k):
            u = i / max(1, k - 1)
            self.note(b0 + i / rate, 1 / rate, pitch, v0 + (v1 - v0) * u)

    def busy(self):
        return bool(self.notes)


TPB = 960


def write_midi(parts, path, bpm, end_beat, multitrack=False):
    """Write one part (stem render) or many parts (a type-1 file for a DAW)."""
    mid = mido.MidiFile(ticks_per_beat=TPB, type=1 if multitrack else 0)
    tick = lambda b: int(round(b * TPB))
    chans = itertools.cycle([c for c in range(16) if c != 9])  # >15 parts share channels
    for i, part in enumerate(parts):
        ch = 9 if part.drum else (next(chans) if multitrack else 0)
        ev = []
        if i == 0:
            ev.append((0, 0, mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(bpm))))
        if multitrack:
            ev.append((0, 0, mido.MetaMessage('track_name', name=part.name)))
        if not part.drum:
            ev.append((0, 1, mido.Message('control_change', channel=ch, control=0, value=part.bank)))
        ev.append((0, 2, mido.Message('program_change', channel=ch, program=part.prog)))
        ev.append((0, 3, mido.Message('control_change', channel=ch, control=7, value=110)))
        ev.append((0, 3, mido.Message('control_change', channel=ch, control=11, value=part.cc11)))
        # Same-pitch overlaps: cut the earlier note so note-ons never stack.
        notes = sorted(part.notes, key=lambda x: (x[2], x[0]))
        for a, b in zip(notes, notes[1:]):
            if a[2] == b[2] and a[1] > b[0] - 0.01:
                a[1] = max(a[0] + 0.02, b[0] - 0.01)
        for s, e, p, v in notes:
            ev.append((tick(s), 6, mido.Message('note_on', channel=ch, note=p, velocity=v)))
            ev.append((tick(e), 5, mido.Message('note_off', channel=ch, note=p, velocity=0)))
        for b, c, v in part.ccs:
            ev.append((tick(b), 4, mido.Message('control_change', channel=ch, control=c, value=v)))
        # Keep the file running past the last note so release tails render.
        ev.append((tick(end_beat), 7, mido.Message('control_change', channel=ch, control=11, value=part.cc11)))
        ev.sort(key=lambda x: (x[0], x[1]))
        tr = mido.MidiTrack()
        last = 0
        for t, _, msg in ev:
            tr.append(msg.copy(time=t - last))
            last = t
        mid.tracks.append(tr)
    mid.save(path)


def render_stem(part, sf2, mid_path, wav_path, bpm, end_beat, sr=48000):
    """Render one part through FluidSynth (dry: its reverb and chorus are off)."""
    write_midi([part], mid_path, bpm, end_beat)
    subprocess.run(['fluidsynth', '-ni', '-q', '-r', str(sr), '-g', '0.3',
                    '-o', 'audio.file.format=float', '-o', 'synth.reverb.active=0',
                    '-o', 'synth.chorus.active=0', '-o', 'synth.polyphony=1024',
                    '-F', wav_path, sf2, mid_path], check=True, capture_output=True)


def load_wav(path, length, sr=48000):
    """Read a stem as float32 stereo, padded or trimmed to `length` samples."""
    rate, x = wavfile.read(path)
    if rate != sr:
        raise ValueError(f'{path}: {rate} Hz')
    x = x.astype(np.float32)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    out = np.zeros((length, 2), np.float32)
    k = min(length, len(x))
    out[:k] = x[:k]
    return out
