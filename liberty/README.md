# LIBERTY — The American Project · Epic Cut

A 2:15 short film about 250 years of the United States, from 1776 into the near future, with its own orchestral score. Everything is made in code:

- **Picture.** Every frame is drawn on an HTML Canvas: gold linework on black, surveyor-plate framing, blueprint and celestial-chart diagrams, kinetic serif type, a letterboxed 2.18:1 frame and a timeline bar that runs 1776 → 2076. There is no footage, no photography and no generated imagery.
- **Music.** The score is written as Python: harmony, melodies, ostinati and percussion for 33 orchestral parts. They are rendered through FluidSynth with the free MuseScore General soundfont, layered with sound design synthesized in numpy, then mixed and mastered in numpy too.
- **Sync.** Picture and music read the same file, `timeline.js` (128 BPM, 72 bars). Every title slam, flash and camera punch lands on the same downbeat as its drum hit, by construction.

```
liberty/
├── index.html          player shell: preview, scrubbing, plays out/score.wav in sync
├── timeline.js         THE master timeline: tempo, scene lengths, hits (read by picture and music)
├── js/core.js          engine: canvas, palette, pens, type, light & particles, 3D, charts, map data
├── js/plates.js        reusable drawings: seal, torch, Capitol, bridge, Flyer, Saturn V, chip, tower …
├── js/scenes.js        the 16 scenes (camera, world, HUD for each)
├── js/film.js          scene table, hit FX, letterbox chrome, renderAt(), preview UI
├── render.mjs          headless renderer → MP4 with the score, PNG sequence, or stills
├── score/compose.py    the score: harmony, one cue per scene, hits → MIDI → FluidSynth → mix → master
├── score/music.py      notes, chords, voice-leading, MIDI parts, FluidSynth stem rendering
├── score/dsp.py        hybrid sound design, hall reverb, compressor, limiter, LUFS meter
└── fonts/              Cinzel, Cormorant Garamond, IBM Plex Mono (SIL OFL), latin subset
```

**Quick start**

```bash
cd liberty
python3 score/compose.py                     # → out/score.wav (+ out/score.mid)   ≈ 3 min the first time
node render.mjs --audio out/score.wav        # → out/liberty.mp4                    ≈ 7 min on 4 cores
```

---

## 1. Storyboard

The cut runs at **128 BPM in 4/4**: 1 bar = 1.875 s, 72 bars = 135 s. Scenes are 4 bars (7.5 s) or 6 bars (11.25 s). Hits are moments where picture and music strike together:

- **boom**: flash, shake, sub drop, cymbal, taiko.
- **slam**: title slam with a brass stab.
- **accent**: a small pulse.
- **soft**: a glow over a swell.
- **end**: the last low note.

| Time | Bars | Chapter | Picture | Type · hits |
|------|------|---------|---------|-------------|
| 0:00 | 0–3 | *Prologue* | Embers gather into a compass seal and a wireframe torch. The flame ignites on the first boom: god rays, shockwave, sparks. | **LIBERTY** (boom 0:03.75) · *A NATION CONCEIVED IN LIBERTY.* |
| 0:07.5 | 4–9 | I · FOUNDING | Close on the quill writing the Declaration, then a pull-back. Quote lines, the signature flourish, a ring of 13 stars. | **WE HOLD** · **THESE TRUTHS** (slams 0:11.25 / 0:12.19) · *LIFE · LIBERTY* (accents) · *AND THE PURSUIT OF HAPPINESS.* (slam 0:15.94) |
| 0:18.75 | 10–13 | II · CONSTITUTION | Tilt up the Capitol as it rises over a *We the People* watermark. Searchlights sweep on the boom; Bill of Rights I–X arc above the dome. | **LIMITED GOVERNMENT.** (slam) · **UNLIMITED AMBITION.** (boom 0:22.5) |
| 0:26.25 | 14–17 | III · EXPANSION | Conic-projection map: the frontier sweeps west 1784 → 1853 while territory hatches in. Lewis & Clark's route in red, acquisition labels, an area counter. | **WE CROSSED A CONTINENT.** (boom 0:30) |
| 0:33.75 | 18–21 | IV · INFRASTRUCTURE | A locomotive comes head-on down converging rails past telegraph poles. Ledger: 1807 Clermont · 1825 Erie Canal · 1830 B&O · 1844 Telegraph · 1869 Golden Spike. White-out. | **WE BUILT THE ROADS.** (slam 0:37.5) |
| 0:41.25 | 22–25 | V · INDUSTRY | The Brooklyn Bridge rises out of a close-up; a steel-output chart climbs; on LIGHT the city's windows switch on. | **STEEL.** · **RAIL.** (slams) · **LIGHT.** (boom 0:46.88) |
| 0:48.75 | 26–29 | VI · FLIGHT | The Wright Flyer assembles on its rail and lifts off; two jets streak across the frame. | **WE TOOK TO THE AIR.** (slam 0:52.5) |
| 0:56.25 | 30–33 | VII · ABUNDANCE | Model T assembly line through four stations; counters for assembly minutes, price and cars built. | **ABUNDANCE.** (slam 0:58.13) |
| 1:03.75 | 34–37 | VIII · ARSENAL | Willow Run in red; a sky filling with 296,000 aircraft; 2,710 Liberty ships. Three slams, then red searchlights. | **WE BUILT THE ARSENAL.** · **THE ARSENAL OF DEMOCRACY** (boom 1:09.38) |
| 1:11.25 | 38–41 | IX · PROSPERITY | Interstates draw across the map, miles counting to 41,000; a real median family income chart. The floor drops out at the end. | **PROSPERITY, AT SCALE.** (slam 1:15) |
| 1:18.75 | 42–47 | X · COSMOS | Saturn V on the pad with its umbilical tower and searchlights. T-minus 4 · 3 · 2 · 1, liftoff in billowing exhaust, then Earthrise over the lunar limb with *Eagle*. | **LIFTOFF** (boom 1:22.5) · **WE LEFT THE EARTH.** (soft 1:26.25) |
| 1:30 | 48–51 | XI · SILICON | An infinite zoom (×75): chip → cores → standard cells → one FinFET transistor with electrons in the channel. Moore's-law chart and a counter to 208 billion. | **WE TAUGHT SAND TO THINK.** (slam 1:33.75) |
| 1:37.5 | 52–55 | XII · ACCELERATED INNOVATION | The booster descends on its plume (descent velocity 612 → 0 km/h) and the tower's arms close on it. | **WE CAUGHT THE ROCKET.** (boom 1:41.25) |
| 1:45 | 56–61 | XIII · FRONTIER | Three 2-bar plates: a tokamak and the U.S. electricity curve (history solid, projection dashed, Kardashev K 0.728 → 0.800); an Earth→Mars transfer with Starship; a 3D neural lattice. | **ABUNDANT ENERGY.** · **NEW WORLDS.** · **MINDS, AUGMENTED.** (booms 1:45 / 1:48.75 / 1:52.5) |
| 1:56.25 | 62–65 | XIV · TWO HUNDRED FIFTY YEARS | Rewind, one plate per beat: 2024 · 1971 · 1969 · 1903 · 1883 · 1830 · 1800 · 1776. Then **250** inside the 13 stars. | 8 accents · **250 YEARS** (soft 2:00) · *1776 — 2026* |
| 2:03.75 | 66–71 | *Final card* | The torch returns ablaze, the timeline sweeps to 2076, the image dims and fades to black. | **ONWARD.** (boom 2:03.75) · *THE BEST IS STILL AHEAD.* · last low note 2:11.25 |

Every chapter shows a small-caps marker and location in the top bar, a plate number on the right, and a year marker on the timeline bar at the bottom (dashed after 2026).

---

## 2. The score — *"Onward"*

D major, 128 BPM. A main theme built on a rising fourth (A–D–E | F♯…) is stated by fife and drum in *Founding*, grows through the brass and returns at full power at liftoff, in *Frontier* and on the final card, where it climbs to a high D.

**Orchestra (FluidSynth, MuseScore General):**
- strings: violin I/II, viola, cello and bass sections, sustained and voice-led, with fast ostinati, tremolo and pizzicato;
- brass: horns, trumpets, trombones, tuba and brass section;
- winds: piccolo and flute;
- choir: "aah" and "ooh";
- colour: harp, celesta, glockenspiel, tubular bells and piano;
- percussion: timpani, taiko, concert bass drum, orchestral kit and marching snare.

**Hybrid layer (synthesized in `dsp.py`):**
- sub drops tuned to each hit's chord, braams, risers and reversed cymbals that end exactly on the hit;
- whooshes (the jets in *Flight*), clock ticks, heartbeats;
- anvils and a steam whistle (*Infrastructure*), electric zaps (*LIGHT.*), rocket rumble (liftoff);
- analog-style synth plucks and a Shepard–Risset glissando for the endless zoom in *Silicon*.

| Time | Scene | Music |
|------|-------|-------|
| 0:00 | Prologue | Low D drone, rising tremolo, a timpani roll and riser into the ignition, which lands on a ♭VI chord (B♭ major) with a braam. A lone horn call on D major under *A NATION CONCEIVED…* |
| 0:07.5 | Founding | Fife (piccolo) and marching snare play the theme over pizzicato. Brass answer both slams; the theme's cadence lands word by word on LIFE · LIBERTY · PURSUIT. |
| 0:18.75 | Constitution | Sixteenth-note violins, the second phrase of the theme in trumpets and horns; full choir, bells and taiko on UNLIMITED AMBITION. |
| 0:26.25 | Expansion | Galloping low strings and taiko; horns carry a variant of the theme, trumpets join on the boom. |
| 0:33.75 | Infrastructure | Pizzicato machinery, hammer-on-steel anvils, train chuffs, a steam whistle (A major), a riser into the white-out. |
| 0:41.25 | Industry | Syncopated low brass, the theme in steel; brass slams on STEEL and RAIL, then the tutti, zap and glockenspiel on LIGHT. |
| 0:48.75 | Flight | Violins soar over harp arpeggios; a harp glissando into the slam; whooshes pan with the two jets. |
| 0:56.25 | Abundance | A parade march: snare, oom-pah tuba, trumpets and glockenspiel; it darkens on G minor. |
| 1:03.75 | Arsenal | D minor war drums: taiko, snare rolls, sixteenth-note low strings, trombones, choir. It breaks into D major (Picardy) on THE ARSENAL OF DEMOCRACY. |
| 1:11.25 | Prosperity | Open Americana: solo trumpet, piano arpeggios, warm strings. Then silence. |
| 1:18.75 | Cosmos | A held A, a ticking clock, a heartbeat; four countdown hits growing louder; LIFTOFF brings the theme at full power over the rocket's roar. Earthrise: everything falls away but strings, voices, celesta and harp. |
| 1:30 | Silicon | Synth plucks ping-pong in sixteenths with digital ticks, a Shepard tone under the zoom, theme variant on celesta. The pulse doubles at the transistor. |
| 1:37.5 | Innovation | The engine room: every string section in sixteenths, taiko, braams, horns; a metallic clang as the arms close. |
| 1:45 | Frontier | The climax: the theme's frontier variant (D · F♯m · B♭ · C · D · A) in trumpets, horns, violins and choir, three booms, a braam on B♭. |
| 1:56.25 | Memory | Time runs backwards: a walking bass (D C♯ B A G F♯ E) with violins in tenths and a piano chord on each plate, ticks and reversed swells. A glow on 250, then the last build on A. |
| 2:03.75 | Final | ONWARD.: the theme one last time, climbing A–B–C♯ to the high D; the last chord and the last low note at 2:11.25, then the fade to black. |

**Mix and master.** Every part has a *seat level*: the mixer measures each rendered stem (BS.1770 loudness) and sets its gain, so the balance doesn't depend on the soundfont's preset levels. The chain is:

1. A synthetic stereo concert-hall reverb (RT60 ≈ 2.7 s) on a send.
2. Presence and air EQ.
3. Gentle glue compression.
4. Soft clip and a look-ahead limiter.

The output is 48 kHz, exactly 135.000 s, ≈ −14 LUFS integrated, true peak ≤ −1 dBTP.

**Editing the score** (`score/compose.py`):
- `HARM` holds the chord changes.
- One function per scene (`s_founding`, `s_cosmos`, …) writes its cue. Tunes are compact text, for example `mel(40, 'A4 D5:2 E5 | G5:1.5 A5:.5 B5:2', ('trumpets', 0, FF))`.
- `s_hits()` turns every timeline hit into the same sound vocabulary.

Stems are cached in `out/stems/`, so after a change only the parts whose notes changed are re-rendered. `--midi-only` writes `out/score.mid`, a type-1 file with one named track per part, if you want to re-orchestrate in a DAW with other sample libraries.

---

## 3. Previewing and editing

Open `index.html` in Chrome or Edge. Files load over `file://`, so no server is needed. If `out/score.wav` exists, it plays in sync with the picture.

- **Controls:** Space plays or pauses. ←/→ jump 5 s, Shift+←/→ jump one bar. There is a scrub bar and a chapter menu.
- **URL parameters:**
  - `?t=82` starts at 1:22.
  - `?autoplay` starts playing at once.
  - `?final=ACCELERATE.` swaps the last word.
  - `?noglow` or `?nofx` speed up preview on weak GPUs.
  - `?scale=2` renders a 4K canvas.

**Retiming.** Scene lengths and hits live in `timeline.js`. Change a scene's `bars`, or move a hit, and both the picture and the score follow; re-run `score/compose.py` to re-score. Within a scene, animation beats are written in beats (`bt(8)` = the scene's third bar) or seconds, using `seg(t, start, end)` windows.

**How it is built.** `renderAt(t)` is a pure function of time. All randomness is seeded and nothing accumulates between frames, so scrubbing, preview and the offline render produce identical frames. Plates take `(position, scale, progress 0→1)`, which is why the same drawing can assemble in its own scene and flash by again in the rewind.

---

## 4. Rendering and exporting

**Picture** needs Node 18+, Playwright with Chromium (`npm i playwright && npx playwright install chromium`, or an existing install) and FFmpeg on your PATH.

**Music** needs Python 3.10+ with `numpy scipy mido`, FluidSynth and the MuseScore General soundfont. On Debian/Ubuntu:

```bash
apt install fluidsynth musescore-general-soundfont-lossless
pip install numpy scipy mido
```

`MuseScore_General.sf2` or `FluidR3_GM.sf2` also work through `--sf2`, but only MuseScore General has the section-string banks.

```bash
cd liberty

# Music → out/score.wav (48 kHz, 135.000 s) and out/score.mid
python3 score/compose.py
python3 score/compose.py --target -16    # quieter master (LUFS)
python3 score/compose.py --midi-only     # MIDI only, no rendering

# Film → out/liberty.mp4 (1920×1080, 30 fps, H.264 CRF 14, AAC 320k)
node render.mjs --audio out/score.wav --workers 4

# Other masters
node render.mjs --audio out/score.wav --scale 2   # 3840×2160 4K UHD
node render.mjs --fps 60                          # 60 fps
node render.mjs --start 78.75 --end 90 --audio out/score.wav   # just Cosmos (audio is offset to match)
node render.mjs --stills 3.75,46.88,82.5          # review stills (PNG)
node render.mjs --frames                          # PNG sequence in out/frames/ (no encode)
```

A full 1080p30 render is 4,050 frames. With 4 workers it takes about 7 minutes on a 4-core machine. Frames are piped straight into FFmpeg, so no intermediate frames touch the disk. Set `CHROMIUM_PATH=/path/to/chrome` to use a specific browser binary.

### Manual FFmpeg steps (from a PNG sequence)

```bash
# 1. Frames → video
ffmpeg -framerate 30 -i out/frames/f_%05d.png \
  -c:v libx264 -preset slow -crf 14 -tune animation -pix_fmt yuv420p \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -movflags +faststart out/liberty.mp4

# 2. Add the score (already exactly 135 s with its own ending; the fades are a safety net)
ffmpeg -i out/liberty.mp4 -i out/score.wav -map 0:v -map 1:a \
  -c:v copy -c:a aac -b:a 320k -ar 48000 \
  -af "afade=t=in:d=0.02,afade=t=out:st=133.5:d=1.5" -shortest \
  out/liberty_scored.mp4

# Editing master (ProRes 422 HQ + PCM) instead of H.264
ffmpeg -framerate 30 -i out/frames/f_%05d.png -i out/score.wav -c:v prores_ks -profile:v 3 \
  -pix_fmt yuv422p10le -c:a pcm_s24le out/liberty_master.mov
```

Fine gold lines on black are hard on encoders. Keep CRF at 18 or lower; 14 is the default. For YouTube, upload the 4K master (`--scale 2`) even if your audience watches at 1080p: YouTube gives 4K uploads a higher bitrate, which keeps the hairlines crisp.

---

## 5. Refinements for even more impact

1. **Re-orchestrate the MIDI.** `out/score.mid` has one named track per part. Loaded into a DAW with a professional orchestral library, the same notes will sound far richer than the free soundfont, especially the brass and choir.
2. **One live player.** A real trumpet or horn on the theme lifts a sampled orchestra more than any plug-in can.
3. **Foley.** Quill scratch, rivet guns, telegraph clicks and a fuller Saturn V crackle under the hybrid layer. Each one sells its scene in under a second.
4. **Motion blur.** Render at 120 fps and blend groups of 4 frames (`ffmpeg -vf tmix=frames=4,fps=30`). Liftoff, the booster descent and the rewind will feel more filmic.
5. **A vertical cut.** The plates are position-parametric. For 9:16 social, re-anchor the scenes instead of cropping; the timeline and score carry over unchanged.
6. **Alternate ending.** `?final=ACCELERATE.` gives a sharper, more tech-forward close. *ONWARD.* plays warmer and more universal.
7. **Retime to taste.** Because hits live in one file, a different pacing (a longer *Cosmos*, a shorter *Abundance*) is a one-line change for both picture and music.

### Fact notes

The figures on screen are rounded, commonly cited values, chosen for a highlight reel rather than a textbook:

- territorial area by acquisition;
- ~296,000 U.S. military aircraft and 2,710 Liberty ships (1940–45);
- Model T assembly time and price;
- Interstate authorization of 41,000 miles;
- transistor counts from the Intel 4004 (2,300) to a 208-billion-transistor GPU;
- the booster catch of 13 October 2024.

The 2026–2076 electricity curve and the Kardashev value are labelled **PROJECTED** and are aspirational, not forecasts.
