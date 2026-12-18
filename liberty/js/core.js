/* =============================================================================
 *  LIBERTY — The American Project · EPIC CUT
 *  core.js — the engine.
 *
 *  The film is split over classic <script>s that share one global scope:
 *    timeline.js   shared picture + music timeline (also read by score/compose.py)
 *    js/core.js    canvas, palette, math, RNG, pen primitives, typography,
 *                  light & particle effects, 3D projection, charts, map data
 *    js/plates.js  reusable drawings (torch, Capitol, bridge, Saturn V, chip ...)
 *    js/scenes.js  the sixteen scenes
 *    js/film.js    master timeline, letterbox chrome, renderAt(), preview UI
 *
 *  Everything is a pure function of time: renderAt(t) draws frame t (seconds)
 *  and nothing accumulates between frames. All randomness is seeded, so the
 *  preview, scrubbing and the offline renderer produce identical frames.
 *
 *  URL parameters
 *    ?render       headless mode for render.mjs (no UI, no animation loop)
 *    ?t=42.5       start the preview at a given time
 *    ?scale=2      supersample the canvas (2 = 3840×2160 / 4K UHD)
 *    ?noglow       drop per-stroke glow (faster preview)
 *    ?nofx         drop bloom & particles too (fastest preview)
 *    ?final=ACCELERATE.   swap the last word
 * ========================================================================== */
'use strict';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
const TL = window.LIBERTY_TIMELINE;
const W = 1920, H = 1080;
const LB = 100;                                // letterbox bar height → 2.18:1 picture
const AY0 = LB, AY1 = H - LB, AH = AY1 - AY0;  // active picture spans y 100 … 980
const CX = W / 2, CY = (AY0 + AY1) / 2;
const params = new URLSearchParams(location.search);
const RENDER = params.has('render');
const SCALE = Math.max(1, parseFloat(params.get('scale')) || 1);
const FX = !params.has('nofx');                // bloom + particles
const GLOW = params.has('noglow') || !FX ? 0 : SCALE; // shadowBlur ignores the transform
const FINAL_WORD = params.get('final') || 'ONWARD.';

const canvas = document.getElementById('c');
canvas.width = W * SCALE;
canvas.height = H * SCALE;
const ctx = canvas.getContext('2d');

// Palette: "r,g,b" strings so any alpha can be applied. Gold on black, with
// white for heat and light, and red used sparingly (Lewis & Clark, the war years, Mars).
const C = {
  bg: '#030304', gold: '212,175,55', bright: '247,221,140', white: '255,248,232',
  red: '206,46,56', ink: '3,3,4', deep: '128,92,24', ember: '255,176,84',
};
const col = (rgb, a = 1) => `rgba(${rgb},${a})`;

const F = {
  display: '"Cinzel", "Trajan Pro", Georgia, serif',
  serif: '"Cormorant Garamond", Garamond, Georgia, serif',
  mono: '"IBM Plex Mono", "DejaVu Sans Mono", monospace',
};

// ---------------------------------------------------------------------------
// Math, easing, randomness, musical time
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2, D2R = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const E = {
  linear: x => x,
  out: x => 1 - Math.pow(1 - x, 3),
  in: x => x * x * x,
  inOut: x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  expoOut: x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
  expoIn: x => (x <= 0 ? 0 : Math.pow(2, 10 * x - 10)),
  sine: x => 0.5 - 0.5 * Math.cos(Math.PI * x),
  back: x => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2),
};
/** Eased progress of t through the window [a, b]. */
const seg = (t, a, b, e = E.inOut) => e(clamp((t - a) / (b - a)));
/** Linear sub-progress of p through [a, b] — stages the parts of a drawing. */
const st = (p, a, b) => clamp((p - a) / (b - a));
const fmt = n => Math.round(n).toLocaleString('en-US');

/** Deterministic PRNG (mulberry32), so every render is identical. */
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth 1D value noise in [-1, 1] (camera drift, flicker). */
function noise1(x, seed = 0) {
  const h = n => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}

// Musical time, from the shared timeline: everything is cut to the score.
const BPM = TL.bpm, BEAT = 60 / BPM, BAR = BEAT * TL.beatsPerBar;
/** Beats → seconds. */
const bt = n => n * BEAT;

// ---------------------------------------------------------------------------
// Pen & primitive drawing (all progressive: p = 0..1 of the stroke drawn)
// ---------------------------------------------------------------------------
/** Line-width multiplier: a scene that zooms a plate 50× sets LWK = 1/zoom so lines stay hairlines. */
let LWK = 1;
function pen(rgb = C.gold, a = 1, w = 2, glow = 0) {
  ctx.strokeStyle = col(rgb, a);
  ctx.lineWidth = w * LWK;
  ctx.shadowColor = col(rgb, 0.75);
  ctx.shadowBlur = glow * GLOW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}
const noGlow = () => { ctx.shadowBlur = 0; };

/** Stroke a polyline up to fraction p of its length. Returns the pen tip. */
function polyP(pts, p = 1, closed = false, tip = true) {
  if (p <= 0 || pts.length < 2) return null;
  const P = closed ? pts.concat([pts[0]]) : pts;
  let total = 0;
  const L = [];
  for (let i = 1; i < P.length; i++) {
    const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    L.push(d); total += d;
  }
  let rem = total * clamp(p);
  let end = P[0];
  ctx.beginPath();
  ctx.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) {
    const d = L[i - 1];
    if (rem >= d) { ctx.lineTo(P[i][0], P[i][1]); rem -= d; end = P[i]; }
    else {
      const f = d ? rem / d : 0;
      end = [lerp(P[i - 1][0], P[i][0], f), lerp(P[i - 1][1], P[i][1], f)];
      ctx.lineTo(end[0], end[1]);
      break;
    }
  }
  ctx.stroke();
  // A bright "drafting pen" head while the stroke is still being drawn.
  if (tip && p < 1) {
    const sb = ctx.shadowBlur;
    ctx.fillStyle = col(C.white, 0.95);
    ctx.shadowBlur = 12 * GLOW;
    ctx.beginPath(); ctx.arc(end[0], end[1], 2.6 * LWK, 0, TAU); ctx.fill();
    ctx.shadowBlur = sb;
  }
  return end;
}
const lineP = (x1, y1, x2, y2, p = 1, tip = true) => polyP([[x1, y1], [x2, y2]], p, false, tip);
const rectP = (x, y, w, h, p = 1) => polyP([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], p, true);
function arcP(cx, cy, r, a0, a1, p = 1) {
  if (p <= 0 || r <= 0) return;
  ctx.beginPath();
  ctx.arc(cx, cy, r, a0, a0 + (a1 - a0) * clamp(p), a1 < a0);
  ctx.stroke();
}
const circleP = (cx, cy, r, p = 1, a0 = -Math.PI / 2) => arcP(cx, cy, r, a0, a0 + TAU, p);
function ellipseP(cx, cy, rx, ry, rot, a0, a1, p = 1) {
  if (p <= 0) return;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.01, rx), Math.max(0.01, ry), rot, a0, a0 + (a1 - a0) * clamp(p), a1 < a0);
  ctx.stroke();
}
function dot(x, y, r, rgb = C.bright, a = 1, glow = 0) {
  if (a <= 0 || r <= 0) return;
  ctx.fillStyle = col(rgb, a);
  ctx.shadowColor = col(rgb, 0.9);
  ctx.shadowBlur = glow * GLOW;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.shadowBlur = 0;
}
/** Sample a parametric curve fn(u) -> [x, y] into n+1 points. */
function sample(fn, n = 48) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(fn(i / n));
  return pts;
}
function bez(p0, p1, p2, p3, u) {
  const v = 1 - u;
  return [
    v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0],
    v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1],
  ];
}
/** Diagonal engraving hatch inside a rectangle. */
function hatch(x, y, w, h, gap = 8, p = 1, a = 0.35) {
  if (p <= 0) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w * clamp(p), h); ctx.clip();
  pen(C.gold, a, 1);
  ctx.beginPath();
  for (let k = -h; k < w; k += gap) { ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + h, y); }
  ctx.stroke();
  ctx.restore();
}
/** Five-pointed star outline. */
function star(x, y, r, p = 1, rot = 0) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.4 : r;
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  polyP(pts, p, true, false);
}

// ---------------------------------------------------------------------------
// Typography
// ---------------------------------------------------------------------------
function setFont(size, font, weight = 400, italic = false) {
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`;
}
/** Static text with optional tracking (letter-spacing). */
function txt(s, x, y, o = {}) {
  const { size = 16, font = F.mono, weight = 400, italic = false, align = 'center',
    rgb = C.gold, a = 1, track = 0, base = 'middle', glow = 0 } = o;
  if (a <= 0) return;
  setFont(size, font, weight, italic);
  ctx.letterSpacing = `${track}px`;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillStyle = col(rgb, a);
  ctx.shadowColor = col(rgb, 0.6);
  ctx.shadowBlur = glow * GLOW;
  // letter-spacing adds trailing space after the last glyph; re-centre.
  const dx = align === 'center' ? track / 2 : align === 'right' ? track : 0;
  ctx.fillText(s, x + dx, y);
  ctx.letterSpacing = '0px';
  ctx.shadowBlur = 0;
}
/**
 * Kinetic typography: letters rise and resolve one by one, then (optionally)
 * dissolve at `out`. t is local scene time, t0 is when the line starts.
 */
function kinetic(s, x, y, t, t0, o = {}) {
  const { size = 64, font = F.display, weight = 600, track = 8, rgb = C.bright,
    stagger = 0.03, dur = 0.7, out = Infinity, outDur = 0.5, rise = 0.35,
    glow = 22, align = 'center', italic = false } = o;
  if (t < t0) return;
  const aOut = Number.isFinite(out) ? 1 - seg(t, out, out + outDur) : 1;
  if (aOut <= 0) return;
  setFont(size, font, weight, italic);
  ctx.letterSpacing = '0px';
  const chars = [...s];
  const widths = chars.map(c => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + track * (chars.length - 1);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = col(rgb, 0.55);
  ctx.shadowBlur = glow * GLOW;
  chars.forEach((c, i) => {
    const k = seg(t, t0 + i * stagger, t0 + i * stagger + dur, E.out);
    if (k > 0) {
      ctx.fillStyle = col(rgb, k * aOut);
      ctx.fillText(c, cx, y + (1 - k) * size * rise);
    }
    cx += widths[i] + track;
  });
  ctx.shadowBlur = 0;
}
/** Width of a tracked line, matching kinetic()'s layout. */
function textWidth(s, size, font = F.display, weight = 600, track = 8) {
  setFont(size, font, weight);
  ctx.letterSpacing = '0px';
  return [...s].reduce((a, c) => a + ctx.measureText(c).width, 0) + track * (s.length - 1);
}
/** Small mono annotation with a leader line from (ax, ay) to the label. */
function annot(label, ax, ay, lx, ly, a = 1, align = 'left', p = 1) {
  if (a <= 0 || p <= 0) return;
  pen(C.gold, 0.55 * a, 1);
  lineP(ax, ay, lx, ly, p, false);
  dot(ax, ay, 2.5, C.bright, a);
  txt(label, lx + (align === 'left' ? 8 : -8), ly, { size: 14, align, a: a * st(p, 0.6, 1), track: 1.5 });
}
/** Blueprint dimension line with end ticks and centred label. */
function dimension(x1, y1, x2, y2, label, p = 1, a = 0.75) {
  if (p <= 0) return;
  pen(C.gold, a, 1);
  const ang = Math.atan2(y2 - y1, x2 - x1), nx = -Math.sin(ang) * 8, ny = Math.cos(ang) * 8;
  lineP(x1 - nx, y1 - ny, x1 + nx, y1 + ny, 1, false);
  lineP(x1, y1, x2, y2, p, false);
  if (p >= 1) lineP(x2 - nx, y2 - ny, x2 + nx, y2 + ny, 1, false);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(Math.abs(ang) > Math.PI / 2 ? ang + Math.PI : ang);
  txt(label, 0, -14, { size: 13, a: a * st(p, 0.7, 1), track: 2 });
  ctx.restore();
}

/** Width of a tracked title line (ctx.letterSpacing layout, as title() uses). */
function titleWidth(s, size, font = F.display, weight = 600, track = 12) {
  setFont(size, font, weight);
  ctx.letterSpacing = `${track}px`;
  const w = ctx.measureText(s).width - track;
  ctx.letterSpacing = '0px';
  return w;
}
/**
 * Metallic title that slams in on a hit: it starts large and transparent,
 * lands on an expo ease with a fading echo, flashes white-hot, then a specular
 * sheen sweeps across while the tracking keeps widening (the trailer "drift").
 * t = local time, t0 = the landing moment (put it on a beat).
 */
function title(s, x, y, t, t0, o = {}) {
  const { size = 72, font = F.display, weight = 600, track = 12, drift = 3, align = 'center',
    from = 1.4, dur = 0.32, out = Infinity, outDur = 0.45, glow = 24, hotDur = 0.6,
    sheen = 1, echo = 1, rgb = null, italic = false } = o;
  if (t < t0) return;
  const lt = t - t0;
  const aOut = Number.isFinite(out) ? 1 - seg(t, out, out + outDur) : 1;
  const a = clamp(lt / 0.06) * aOut;
  if (a <= 0) return;
  const k = E.expoOut(clamp(lt / dur));
  const sc = lerp(from, 1, k);
  const tr = track + drift * lt;
  setFont(size, font, weight, italic);
  ctx.letterSpacing = `${tr}px`;
  const w = ctx.measureText(s).width - tr;
  const ox = align === 'center' ? -w / 2 : align === 'right' ? -w : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const draw = (scale, fill, alpha, blur, op) => {
    if (alpha <= 0) return;
    ctx.save();
    if (op) ctx.globalCompositeOperation = op;
    ctx.scale(scale, scale);
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = fill;
    ctx.shadowColor = col(C.bright, 0.75);
    ctx.shadowBlur = blur * GLOW;
    ctx.fillText(s, ox, 0);
    ctx.restore();
  };
  // Echo trail while landing
  if (echo && lt < dur * 1.8) draw(sc * (1 + 0.16 * (1 - k)), col(C.bright, 1), 0.2 * (1 - k) * a, 0);
  // Metallic body: white-gold crown, gold middle, deep bronze foot
  const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
  if (rgb) { g.addColorStop(0, col(C.white, 1)); g.addColorStop(0.45, col(rgb, 1)); g.addColorStop(1, col(rgb, 1)); }
  else { g.addColorStop(0, col(C.white, 1)); g.addColorStop(0.4, col(C.bright, 1)); g.addColorStop(0.62, col(C.gold, 1)); g.addColorStop(1, col(C.deep, 1)); }
  draw(sc, g, a, glow);
  // White-hot flash on landing
  const hot = 1 - clamp(lt / hotDur);
  if (hot > 0) draw(sc, col(C.white, 1), a * hot * hot * 0.95, glow * 1.4);
  // Specular sheen sweeping across
  if (sheen) {
    const u = seg(lt, 0.15, 1.3, E.inOut);
    if (u > 0 && u < 1) {
      const bx = ox + lerp(-0.2, 1.2, u) * w;
      const sg = ctx.createLinearGradient(bx - size * 0.9, -size * 0.6, bx + size * 0.9, size * 0.6);
      sg.addColorStop(0, col(C.white, 0)); sg.addColorStop(0.5, col(C.white, 0.85)); sg.addColorStop(1, col(C.white, 0));
      draw(sc, sg, a * sheen, 0, 'lighter');
    }
  }
  ctx.restore();
  ctx.letterSpacing = '0px';
}
/** Several title words on one line, each slamming at its own time. */
function titleWords(words, x, y, t, times, o = {}) {
  const { size = 72, font = F.display, weight = 600, track = 12, gap = size * 0.55 } = o;
  const ws = words.map(w => titleWidth(w, size, font, weight, track));
  let cx = x - (ws.reduce((a, b) => a + b, 0) + gap * (words.length - 1)) / 2;
  words.forEach((w, i) => {
    title(w, cx + ws[i] / 2, y, t, times[i], { ...o, drift: 0, ...(o.styles ? o.styles[i] : {}) });
    cx += ws[i] + gap;
  });
}

// ---------------------------------------------------------------------------
// Light: glows, god rays, searchlights, lens flares, shockwaves, bloom
// ---------------------------------------------------------------------------
/** Soft radial glow (use inside light() for additive light). */
function glowDisc(x, y, r, rgb = C.bright, a = 0.5) {
  if (a <= 0.002 || r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col(rgb, a)); g.addColorStop(0.3, col(rgb, a * 0.4)); g.addColorStop(1, col(rgb, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}
/** Run fn with additive blending ("light adds to light"). */
function light(fn, a = 1) {
  if (a <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= a;
  fn();
  ctx.restore();
}
/** Volumetric god rays: a fan of soft wedges radiating from (x, y). */
function godRays(x, y, o = {}) {
  const { n = 24, len = 900, a = 0.16, width = 0.035, rot = 0, seed = 7, rgb = C.bright,
    a0 = 0, a1 = TAU, inner = 0 } = o;
  if (a <= 0.002 || len <= 0) return;
  const r = rng(seed);
  const g = ctx.createRadialGradient(x, y, inner, x, y, len);
  g.addColorStop(0, col(rgb, a)); g.addColorStop(0.3, col(rgb, a * 0.45)); g.addColorStop(1, col(rgb, 0));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const ang = a0 + (a1 - a0) * ((i + r()) / n) + rot, w = width * (0.35 + r() * 1.3), L = len * (0.55 + 0.45 * r());
    ctx.moveTo(x + Math.cos(ang) * inner, y + Math.sin(ang) * inner);
    ctx.lineTo(x + Math.cos(ang - w) * L, y + Math.sin(ang - w) * L);
    ctx.lineTo(x + Math.cos(ang + w) * L, y + Math.sin(ang + w) * L);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}
/** A searchlight / xenon beam from (x, y) at angle ang (−π/2 = straight up). */
function searchlight(x, y, ang, len = 1100, spread = 0.045, a = 0.2, rgb = C.bright) {
  if (a <= 0.002) return;
  const ex = Math.cos(ang), ey = Math.sin(ang), nx = -ey, ny = ex;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  [[spread, a * 0.55], [spread * 0.35, a]].forEach(([sp, aa]) => {
    const w1 = Math.tan(sp) * len;
    const g = ctx.createLinearGradient(x, y, x + ex * len, y + ey * len);
    g.addColorStop(0, col(rgb, aa)); g.addColorStop(0.5, col(rgb, aa * 0.4)); g.addColorStop(1, col(rgb, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + nx * 2, y + ny * 2);
    ctx.lineTo(x + ex * len + nx * w1, y + ey * len + ny * w1);
    ctx.lineTo(x + ex * len - nx * w1, y + ey * len - ny * w1);
    ctx.lineTo(x - nx * 2, y - ny * 2);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
}
/** Anamorphic lens flare: hot core, long horizontal streak, ghosts mirrored through frame centre. */
function flare(x, y, k = 1, a = 1, rgb = C.bright) {
  if (a <= 0.01 || !FX) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glowDisc(x, y, 130 * k, rgb, 0.45 * a);
  glowDisc(x, y, 28 * k, C.white, 0.9 * a);
  const L = 860 * k;
  const g = ctx.createLinearGradient(x - L, 0, x + L, 0);
  g.addColorStop(0, col(rgb, 0)); g.addColorStop(0.4, col(rgb, 0.16 * a)); g.addColorStop(0.5, col(C.white, 0.85 * a));
  g.addColorStop(0.6, col(rgb, 0.16 * a)); g.addColorStop(1, col(rgb, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - L, y - 1.3 * k, 2 * L, 2.6 * k);
  ctx.globalAlpha *= 0.3;
  ctx.fillRect(x - L * 0.75, y - 8 * k, 1.5 * L, 16 * k);
  ctx.globalAlpha /= 0.3;
  const gx = CX - x, gy = CY - y;
  [[0.6, 38, 0.09], [1.15, 74, 0.05], [1.5, 20, 0.11], [1.95, 120, 0.03]].forEach(([f, r0, aa]) => {
    const px = x + gx * f, py = y + gy * f, rr = r0 * k;
    const gr = ctx.createRadialGradient(px, py, rr * 0.55, px, py, rr);
    gr.addColorStop(0, col(rgb, 0)); gr.addColorStop(0.75, col(rgb, aa * a)); gr.addColorStop(1, col(rgb, 0));
    ctx.fillStyle = gr;
    ctx.fillRect(px - rr, py - rr, 2 * rr, 2 * rr);
  });
  ctx.restore();
}
/** Expanding shockwave ring; u = 0..1 progress. */
function shock(x, y, u, R = 1000, a = 0.9, rgb = C.bright, w = 3) {
  if (u <= 0 || u >= 1) return;
  const e = E.expoOut(u);
  pen(rgb, a * Math.pow(1 - u, 1.5), w * (1 - u) + 0.6, 24);
  circleP(x, y, R * e);
  pen(rgb, a * 0.3 * Math.pow(1 - u, 2), 1);
  circleP(x, y, R * e * 0.85);
  noGlow();
}

/** A dark instrument panel behind HUD read-outs, with a hairline gold edge. */
function panel(x, y, w, h, a = 1) {
  if (a <= 0) return;
  ctx.save();
  ctx.fillStyle = col(C.ink, 0.74 * a);
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = col(C.gold, 0.2 * a); ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.restore();
}
/** A billowing cloud puff: soft inner light plus an engraved cumulus crown. */
function billow(x, y, r, a = 1, rgb = C.gold, seed = 0) {
  if (a <= 0.004 || r <= 0) return;
  light(() => glowDisc(x, y, r * 1.25, rgb, 0.1 * a));
  pen(rgb, 0.45 * a, 1.2);
  const k = 3 + (seed % 3);
  for (let i = 0; i < k; i++) {
    const u = (i + 0.5) / k, cx = x + (u - 0.5) * r * 1.3, rr = r * (0.42 + 0.18 * Math.sin(seed * 1.7 + i * 2.3));
    arcP(cx, y - r * 0.12 * Math.sin(u * Math.PI), rr, Math.PI * 1.05, Math.PI * 1.95);
  }
}

// Bloom: the frame is thresholded (contrast), downsampled and blurred twice,
// then added back on top — every bright line gets a soft halo of light.
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
const BL1 = mkCanvas((W * SCALE) / 4, (H * SCALE) / 4), BL2 = mkCanvas((W * SCALE) / 8, (H * SCALE) / 8);
const blg1 = BL1.getContext('2d'), blg2 = BL2.getContext('2d');
function bloom(a1 = 0.55, a2 = 0.5) {
  if (!FX) return;
  blg1.globalCompositeOperation = 'copy';
  blg1.filter = `contrast(1.75) blur(${2.4 * SCALE}px)`;
  blg1.drawImage(canvas, 0, 0, BL1.width, BL1.height);
  blg2.globalCompositeOperation = 'copy';
  blg2.filter = `blur(${4 * SCALE}px)`;
  blg2.drawImage(BL1, 0, 0, BL2.width, BL2.height);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = a1; ctx.drawImage(BL1, 0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = a2; ctx.drawImage(BL2, 0, 0, canvas.width, canvas.height);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Particles — deterministic streams: particle i is born at i / rate seconds and
// its whole life is a closed-form function of its age, so any frame can be
// drawn in isolation.
// ---------------------------------------------------------------------------
function stream(T, rate, life, seed, fn, t0 = -1e9, t1 = 1e9) {
  const lo = Math.max(T - life, t0), hi = Math.min(T, t1);
  if (hi < lo || !FX) return;
  const i0 = Math.ceil(lo * rate), i1 = Math.floor(hi * rate);
  for (let i = i0; i <= i1; i++) {
    const age = T - i / rate;
    fn(i, age, age / life, rng((seed * 9973 + i * 7919) | 0), i / rate);
  }
}
/** Rising embers inside a w×h box centred on (x, y). */
function embers(T, x, y, w, h, o = {}) {
  const { rate = 24, life = 3.5, seed = 1, rise = 90, size = 1.8, a = 1, rgb = C.bright, t0, t1, drift = 0, sway = 1 } = o;
  if (a <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  stream(T, rate, life, seed, (i, age, u, r) => {
    const px0 = x + (r() - 0.5) * w, py0 = y + (r() - 0.5) * h;
    const sp = 0.5 + r(), ph = r() * TAU, sw = (8 + r() * 22) * sway, fq = 0.8 + r() * 1.4, ff = 9 + r() * 8;
    const px = px0 + Math.sin(age * fq + ph) * sw + drift * age;
    const py = py0 - age * rise * sp;
    const al = a * Math.sin(Math.PI * u) * (0.55 + 0.45 * Math.sin(age * ff + ph));
    ctx.fillStyle = col(r() < 0.25 ? C.white : rgb, al);
    ctx.beginPath(); ctx.arc(px, py, size * (0.5 + r() * 0.9), 0, TAU); ctx.fill();
  }, t0, t1);
  ctx.restore();
}
/**
 * Ballistic sparks with gravity, drawn as short streaks. `at` may be a point
 * [x, y] or a function of birth time returning one (a moving emitter).
 */
function sparks(T, at, o = {}) {
  const { rate = 60, life = 1.2, seed = 2, speed = 260, g = 700, spread = Math.PI, dir = -Math.PI / 2,
    size = 1.4, a = 1, t0, t1, rgb = C.bright, trail = 0.035 } = o;
  if (a <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  stream(T, rate, life, seed, (i, age, u, r, tb) => {
    const [x, y] = typeof at === 'function' ? at(tb) : at;
    const ang = dir + (r() - 0.5) * spread, v = speed * (0.35 + r() * 0.85);
    const P = s => [x + Math.cos(ang) * v * s, y + Math.sin(ang) * v * s + 0.5 * g * s * s];
    const [px, py] = P(age), [qx, qy] = P(Math.max(0, age - trail));
    ctx.strokeStyle = col(r() < 0.3 ? C.white : rgb, a * (1 - u));
    ctx.lineWidth = size;
    ctx.beginPath(); ctx.moveTo(qx, qy); ctx.lineTo(px, py); ctx.stroke();
  }, t0, t1);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3D: a pinhole camera for the perspective shots (maps, rails, fleets, lattices)
// World axes: x = east, y = up, z = north/forward.
// ---------------------------------------------------------------------------
const v3sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const v3add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const v3mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const v3dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const v3cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const v3norm = a => v3mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
/**
 * Perspective camera at `pos` looking at `target`. Returns a projector
 * P(point) -> [screenX, screenY, depth], or null behind the near plane.
 */
function cam3(pos, target, fov = 50, roll = 0) {
  const f = v3norm(v3sub(target, pos));
  let r = v3norm(v3cross([0, 1, 0], f));
  let u = v3cross(f, r);
  if (roll) {
    const c = Math.cos(roll), s = Math.sin(roll);
    [r, u] = [v3add(v3mul(r, c), v3mul(u, s)), v3add(v3mul(u, c), v3mul(r, -s))];
  }
  const foc = AH / 2 / Math.tan((fov * D2R) / 2);
  const P = p => {
    const d = v3sub(p, pos), z = v3dot(d, f);
    if (z < 4) return null;
    return [CX + (v3dot(d, r) / z) * foc, CY - (v3dot(d, u) / z) * foc, z];
  };
  P.foc = foc;
  return P;
}
/** Stroke a 3D polyline through projector P; parts behind the camera are dropped. */
function poly3(P, pts, p = 1, closed = false) {
  const pr = (closed ? pts.concat([pts[0]]) : pts).map(P);
  const runs = [];
  let run = [];
  pr.forEach(q => { if (q) run.push(q); else { if (run.length > 1) runs.push(run); run = []; } });
  if (run.length > 1) runs.push(run);
  runs.forEach(rn => polyP(rn, p, false, false));
}
/** Trace a projected polygon as the current path (for fill/clip). Returns false if any vertex is hidden. */
function path3(P, pts) {
  const pr = pts.map(P);
  if (pr.some(q => !q)) return false;
  ctx.beginPath();
  pr.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  return true;
}

// ---------------------------------------------------------------------------
// Charts
// ---------------------------------------------------------------------------
/**
 * Progressive chart. data = [[x, y], ...]. Returns tip position & value so
 * counters can stay synced with the curve. dashFrom: x value after which the
 * curve is drawn dashed (projections).
 */
function chart(o) {
  const { x, y, w, h, p, data, xr, yr, log = false, xticks = [], yticks = [], title = '',
    dashFrom = null, rgb = C.bright, area = true } = o;
  const X = v => x + ((v - xr[0]) / (xr[1] - xr[0])) * w;
  const nrm = v => (log ? (Math.log10(v) - Math.log10(yr[0])) / (Math.log10(yr[1]) - Math.log10(yr[0])) : (v - yr[0]) / (yr[1] - yr[0]));
  const Y = v => y + h - nrm(v) * h;
  const pa = st(p, 0, 0.25), pc = st(p, 0.2, 1);
  // Axes & grid
  pen(C.gold, 0.7, 1.4);
  polyP([[x, y], [x, y + h], [x + w, y + h]], pa, false, false);
  pen(C.gold, 0.12, 1);
  yticks.forEach(([v]) => lineP(x, Y(v), x + w * pa, Y(v), 1, false));
  xticks.forEach(([v, l]) => txt(l, X(v), y + h + 20, { size: 12, a: pa * 0.8 }));
  yticks.forEach(([v, l]) => txt(l, x - 10, Y(v), { size: 12, a: pa * 0.8, align: 'right' }));
  if (title) txt(title, x, y - 22, { size: 13, align: 'left', a: pa, track: 2.5 });
  // Curve
  const pts = data.map(([a, b]) => [X(a), Y(b)]);
  if (pc <= 0) return { X, Y, tip: pts[0], val: data[0][1], xval: data[0][0] };
  // Find tip by x-extent (curve reveals left-to-right in data-space)
  const xEnd = lerp(data[0][0], data[data.length - 1][0], pc);
  const visible = [];
  for (let i = 0; i < data.length; i++) {
    if (data[i][0] <= xEnd) visible.push(data[i]);
    else {
      const a = data[i - 1], b = data[i];
      const f = (xEnd - a[0]) / (b[0] - a[0]);
      const v = log ? Math.pow(10, lerp(Math.log10(a[1]), Math.log10(b[1]), f)) : lerp(a[1], b[1], f);
      visible.push([xEnd, v]);
      break;
    }
  }
  const vpts = visible.map(([a, b]) => [X(a), Y(b)]);
  if (area && vpts.length > 1) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, col(C.gold, 0.18)); g.addColorStop(1, col(C.gold, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(vpts[0][0], y + h);
    vpts.forEach(q => ctx.lineTo(q[0], q[1]));
    ctx.lineTo(vpts[vpts.length - 1][0], y + h); ctx.closePath(); ctx.fill();
  }
  if (dashFrom == null) {
    pen(rgb, 1, 2.6, 12); polyP(vpts, 1, false, false);
  } else {
    const solid = vpts.filter((_, i) => visible[i][0] <= dashFrom);
    const iDash = Math.max(0, solid.length - 1);
    pen(rgb, 1, 2.6, 12); polyP(solid, 1, false, false);
    ctx.setLineDash([10, 9]); polyP(vpts.slice(iDash), 1, false, false); ctx.setLineDash([]);
  }
  data.forEach(([a, b]) => { if (a <= xEnd) dot(X(a), Y(b), 3, C.gold, 0.9); });
  const tip = vpts[vpts.length - 1];
  if (pc < 1 || true) dot(tip[0], tip[1], 5, C.bright, 1, 16);
  noGlow();
  return { X, Y, tip, val: visible[visible.length - 1][1], xval: xEnd };
}

// ---------------------------------------------------------------------------
// Map of the contiguous United States (simplified outline, conic projection)
// ---------------------------------------------------------------------------
const US_OUTLINE = [
  [-124.7, 48.4], [-123.0, 49.0], [-95.2, 49.0], [-95.0, 49.4], [-89.6, 48.0], [-84.8, 46.5],
  [-82.5, 45.3], [-82.4, 43.0], [-83.1, 42.3], [-82.5, 41.7], [-79.0, 42.8], [-79.1, 43.3],
  [-76.8, 43.6], [-75.0, 45.0], [-71.5, 45.0], [-70.0, 46.7], [-67.8, 47.1], [-67.0, 45.0],
  [-70.2, 43.6], [-70.6, 42.6], [-71.0, 42.3], [-70.0, 41.8], [-71.9, 41.3], [-74.0, 40.6],
  [-74.1, 39.6], [-74.9, 38.9], [-75.1, 38.4], [-75.9, 37.2], [-76.0, 36.9], [-75.5, 35.2],
  [-77.9, 33.9], [-79.9, 32.8], [-81.1, 32.0], [-81.4, 30.3], [-80.6, 28.5], [-80.1, 25.8],
  [-81.0, 25.1], [-81.8, 26.5], [-82.7, 27.9], [-83.0, 29.1], [-84.2, 30.0], [-85.4, 29.7],
  [-87.4, 30.3], [-88.1, 30.4], [-89.4, 30.2], [-89.4, 29.0], [-90.5, 29.1], [-92.0, 29.6],
  [-93.8, 29.7], [-94.8, 29.3], [-96.5, 28.3], [-97.3, 27.6], [-97.2, 25.9], [-99.5, 27.5],
  [-100.9, 29.4], [-102.4, 29.8], [-103.0, 29.0], [-104.5, 29.6], [-106.5, 31.8], [-108.2, 31.8],
  [-108.2, 31.3], [-111.1, 31.3], [-114.8, 32.5], [-117.1, 32.5], [-118.4, 33.9], [-120.6, 34.5],
  [-121.9, 36.6], [-122.5, 37.8], [-123.7, 39.0], [-124.4, 40.4], [-124.2, 42.0], [-124.0, 44.5],
  [-124.0, 46.2], [-124.7, 48.4],
];
/** Lambert-style conic: parallels are arcs, meridians converge northward. */
function makeProj(cx, cy, k) {
  const lat0 = 38, lon0 = -96, n = Math.sin(lat0 * D2R);
  const R0 = (k * Math.cos(lat0 * D2R)) / (n * D2R);
  return (lon, lat) => {
    const r = R0 - (lat - lat0) * k, th = (lon - lon0) * n * D2R;
    return [cx + r * Math.sin(th), cy - R0 + r * Math.cos(th)];
  };
}
function graticule(proj, a = 0.12, p = 1) {
  pen(C.gold, a, 1);
  for (let lon = -125; lon <= -65; lon += 5) polyP(sample(u => proj(lon, lerp(23, 51, u)), 12), p, false, false);
  for (let lat = 25; lat <= 50; lat += 5) polyP(sample(u => proj(lerp(-127, -63, u), lat), 40), p, false, false);
}
function outlinePath(proj) {
  ctx.beginPath();
  US_OUTLINE.forEach(([lo, la], i) => { const [x, y] = proj(lo, la); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.closePath();
}
const CITY = {
  SEA: [-122.3, 47.6], POR: [-122.7, 45.5], SAC: [-121.5, 38.6], SF: [-122.4, 37.8], LA: [-118.2, 34.05],
  SD: [-117.2, 32.7], PHX: [-112.1, 33.4], TUS: [-110.9, 32.2], ELP: [-106.5, 31.8], SAT: [-98.5, 29.4],
  HOU: [-95.4, 29.8], NOL: [-90.1, 29.95], MOB: [-88.0, 30.7], TLH: [-84.3, 30.4], JAX: [-81.7, 30.3],
  MIA: [-80.2, 25.8], SAV: [-81.1, 32.1], RIC: [-77.4, 37.5], DC: [-77.0, 38.9], BAL: [-76.6, 39.3],
  PHL: [-75.2, 39.95], NYC: [-74.0, 40.7], BOS: [-71.06, 42.36], PME: [-70.3, 43.7], SPK: [-117.4, 47.7],
  MSO: [-114.0, 46.9], BUT: [-112.5, 46.0], BIL: [-108.5, 45.8], SXF: [-96.7, 43.5], MAD: [-89.4, 43.1],
  CHI: [-87.6, 41.9], CLE: [-81.7, 41.5], BUF: [-78.9, 42.9], ALB: [-73.8, 42.65], RNO: [-119.8, 39.5],
  SLC: [-111.9, 40.8], CHY: [-104.8, 41.1], OMA: [-95.9, 41.3], DSM: [-93.6, 41.6], TOL: [-83.5, 41.65],
  BAR: [-117.0, 34.9], FLG: [-111.65, 35.2], ABQ: [-106.65, 35.1], AMA: [-101.8, 35.2], OKC: [-97.5, 35.5],
  LIT: [-92.3, 34.7], MEM: [-90.05, 35.15], NSH: [-86.8, 36.2], KNX: [-83.9, 35.95], RAL: [-78.6, 35.8],
  WIL: [-77.9, 34.2], LRD: [-99.5, 27.5], DAL: [-96.8, 32.8], KC: [-94.6, 39.1], MSP: [-93.3, 44.95],
  DUL: [-92.1, 46.8], DEN: [-105.0, 39.7], STL: [-90.2, 38.6], IND: [-86.2, 39.8], COL: [-83.0, 39.96],
  PIT: [-80.0, 40.4], TPA: [-82.5, 27.95], ATL: [-84.4, 33.75], CHA: [-85.3, 35.0], CIN: [-84.5, 39.1],
  DET: [-83.05, 42.3], LAS: [-115.15, 36.2], GTF: [-111.3, 47.5], UT: [-112.6, 38.6], PA: [-77.8, 41.0],
  MGM: [-86.3, 32.4],
};
const INTERSTATES = [
  'SD LA SAC POR SEA', 'SD BAR LAS SLC BUT GTF', 'LA PHX TUS ELP SAT HOU NOL MOB TLH JAX',
  'BAR FLG ABQ AMA OKC LIT MEM NSH KNX RAL WIL', 'SF SAC RNO SLC CHY OMA DSM CHI TOL CLE PA NYC',
  'SEA SPK MSO BUT BIL SXF MAD CHI TOL CLE BUF ALB BOS', 'LRD SAT DAL OKC KC DSM MSP DUL',
  'UT DEN KC STL IND COL PIT BAL', 'MIA TPA ATL CHA KNX CIN TOL DET',
  'MIA JAX SAV RIC DC BAL PHL NYC BOS PME', 'ELP ABQ DEN CHY', 'NOL MEM STL CHI', 'MOB MGM NSH IND CHI',
].map(r => r.split(' ').map(k => CITY[k]));
const LEWIS_CLARK = [
  [-90.2, 38.6], [-92.5, 38.8], [-94.6, 39.1], [-95.9, 41.3], [-97.4, 42.8], [-100.4, 44.4],
  [-100.8, 46.8], [-103.5, 48.0], [-107.0, 47.6], [-111.3, 47.5], [-112.4, 45.9], [-113.4, 45.0],
  [-114.5, 46.6], [-116.0, 46.5], [-117.0, 46.4], [-119.0, 46.0], [-121.2, 45.6], [-123.9, 46.1],
];
