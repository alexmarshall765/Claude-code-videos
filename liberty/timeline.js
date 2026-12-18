/* =============================================================================
 *  LIBERTY — shared master timeline (picture + music)
 *
 *  One source of truth for the cut. The picture (js/film.js) and the score
 *  generator (score/compose.py) both read this file, so every scene change and
 *  every "hit" lands on the same downbeat in image and sound.
 *
 *  128 BPM in 4/4  →  1 beat = 0.46875 s, 1 bar = 1.875 s, 72 bars = 135 s.
 *
 *  scenes[].bars   scene length in bars (4 bars = 7.5 s, 6 bars = 11.25 s)
 *  scenes[].hits   [localBeat, kind] — moments the picture and music strike together
 *                    boom    full impact: sub drop, braam, taiko ensemble, cymbal, flash + shake
 *                    slam    title slam: taiko + brass stab, small shake
 *                    accent  short accent: timpani / brass / piano, small pulse
 *                    soft    swell: reversed cymbal + shimmer, glow but no shake
 *                    end     the last low note of the film
 *
 *  Keep everything after the "=" strict JSON (double quotes, no comments,
 *  no trailing commas): Python parses it with json.loads.
 * ========================================================================== */
window.LIBERTY_TIMELINE = {
  "bpm": 128,
  "beatsPerBar": 4,
  "scenes": [
    {"id": "open",         "bars": 4, "hits": [[8, "boom"]]},
    {"id": "founding",     "bars": 6, "hits": [[8, "slam"], [10, "slam"], [16, "accent"], [17, "accent"], [18, "slam"]]},
    {"id": "constitution", "bars": 4, "hits": [[4, "slam"], [8, "boom"]]},
    {"id": "expansion",    "bars": 4, "hits": [[8, "boom"]]},
    {"id": "infra",        "bars": 4, "hits": [[8, "slam"]]},
    {"id": "industry",     "bars": 4, "hits": [[0, "slam"], [8, "slam"], [10, "slam"], [12, "boom"]]},
    {"id": "flight",       "bars": 4, "hits": [[8, "slam"]]},
    {"id": "abundance",    "bars": 4, "hits": [[4, "slam"]]},
    {"id": "arsenal",      "bars": 4, "hits": [[0, "slam"], [4, "slam"], [8, "slam"], [12, "boom"]]},
    {"id": "prosperity",   "bars": 4, "hits": [[8, "slam"]]},
    {"id": "cosmos",       "bars": 6, "hits": [[8, "boom"], [16, "soft"]]},
    {"id": "silicon",      "bars": 4, "hits": [[8, "slam"]]},
    {"id": "innovation",   "bars": 4, "hits": [[8, "boom"]]},
    {"id": "frontier",     "bars": 6, "hits": [[0, "boom"], [8, "boom"], [16, "boom"]]},
    {"id": "memory",       "bars": 4, "hits": [[0, "accent"], [1, "accent"], [2, "accent"], [3, "accent"], [4, "accent"], [5, "accent"], [6, "accent"], [7, "accent"], [8, "soft"]]},
    {"id": "final",        "bars": 6, "hits": [[0, "boom"], [16, "end"]]}
  ]
};
