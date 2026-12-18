/* =============================================================================
 *  LIBERTY — EPIC CUT · film.js
 *  Master timeline, hit effects, cameras, letterbox chrome, renderAt() and the
 *  interactive preview.
 *
 *  Scene lengths and hit points come from timeline.js — the same file the
 *  score generator (score/compose.py) reads — so every slam on screen lands on
 *  a drum hit in the music. Re-time the film there, not here.
 * ========================================================================== */
'use strict';

// ---------------------------------------------------------------------------
// Scene metadata: chapter markers, the year shown on the timeline bar, fades,
// and a location line for the surveyor-plate header.
// ---------------------------------------------------------------------------
const MEM_YEARS = [2024, 1971, 1969, 1903, 1883, 1830, 1800, 1776];
const META = {
  open:         { chapter: null, years: [1776, 1776], fadeIn: 1.0, stars: 0.8 },
  founding:     { chapter: ['I', 'FOUNDING'], years: [1776, 1776], loc: 'PHILADELPHIA · 39°57′N 75°09′W' },
  constitution: { chapter: ['II', 'CONSTITUTION'], years: [1787, 1791], loc: 'WASHINGTON · 38°53′N 77°00′W' },
  expansion:    { chapter: ['III', 'EXPANSION'], years: [1791, 1853], loc: 'ST. LOUIS → THE PACIFIC',
    yearFn: t => Math.max(1791, expYear(t)) },
  infra:        { chapter: ['IV', 'INFRASTRUCTURE'], years: [1807, 1869], loc: 'PROMONTORY SUMMIT · 41°37′N 112°33′W', fadeOut: 0, stars: 0.4 },
  industry:     { chapter: ['V', 'INDUSTRY'], years: [1869, 1883], loc: 'BROOKLYN · 40°42′N 73°59′W', fadeIn: 0 },
  flight:       { chapter: ['VI', 'FLIGHT'], years: [1903, 1903], loc: 'KITTY HAWK · 36°01′N 75°40′W', stars: 0.35 },
  abundance:    { chapter: ['VII', 'ABUNDANCE'], years: [1908, 1927], loc: 'HIGHLAND PARK · 42°24′N 83°06′W' },
  arsenal:      { chapter: ['VIII', 'ARSENAL'], years: [1941, 1945], loc: 'DETROIT · 42°20′N 83°03′W', accent: 'red', fadeIn: 0.15 },
  prosperity:   { chapter: ['IX', 'PROSPERITY'], years: [1950, 1970], loc: 'THE INTERSTATES · 41,000 MILES' },
  cosmos:       { chapter: ['X', 'COSMOS'], years: [1969, 1969], stars: 1.2,
    loc: t => (t < EARTH0 ? 'KENNEDY SPACE CENTER · 28°36′N 80°36′W' : 'SEA OF TRANQUILITY · 0°41′N 23°26′E') },
  silicon:      { chapter: ['XI', 'SILICON'], years: [1971, 2024], loc: 'SANTA CLARA VALLEY · 37°22′N 121°58′W', stars: 0.3,
    yearFn: t => lerp(1971, 2024, seg(t, 0.8, 7.2, E.inOut)) },
  innovation:   { chapter: ['XII', 'ACCELERATED INNOVATION'], years: [2024, 2024], loc: 'STARBASE · 25°59′N 97°09′W' },
  frontier:     { chapter: ['XIII', 'FRONTIER'], years: [2026, 2076], loc: 'EARTH · MARS · BEYOND', fadeIn: 0.1, stars: 1.0 },
  memory:       { chapter: ['XIV', 'TWO HUNDRED FIFTY YEARS'], years: [2024, 1776], loc: '1776 — 2026', fadeIn: 0.05, stars: 0.9,
    yearFn: t => {                                    // snap to each montage plate's year, on the beat
      const i = Math.min(7, Math.floor(t / BEAT));
      if (t >= bt(8)) return 1776;
      return lerp(i ? MEM_YEARS[i - 1] : 2076, MEM_YEARS[i], seg(t - i * BEAT, 0, 0.14, E.out));
    } },
  final:        { chapter: null, years: [1776, 2076], fadeIn: 0, fadeOut: 0, stars: 1.0,
    yearFn: t => lerp(1776, 2076, seg(t, 0.6, 6.5, E.inOut)) },
};

let acc = 0;
const SCENES = TL.scenes.map(s => {
  const sc = { ...META[s.id], ...SCN[s.id], id: s.id, start: acc, dur: s.bars * BAR, bars: s.bars };
  sc.hits = s.hits.map(([beat, kind]) => ({ t: acc + bt(beat), kind }));
  acc += sc.dur;
  return sc;
});
const DURATION = acc;                                  // 72 bars at 128 BPM = 135 s
const HITS = SCENES.flatMap(s => s.hits).map((h, i) => ({ ...h, i }));
const CHAPTERS = SCENES.filter(s => s.chapter);
const sceneAt = T => SCENES.find(s => T >= s.start && T < s.start + s.dur) || SCENES[SCENES.length - 1];
function yearAt(T) {
  const s = sceneAt(T), local = T - s.start;
  if (s.yearFn) return s.yearFn(local);
  return lerp(s.years[0], s.years[1], E.inOut(clamp(local / s.dur)));
}

// ---------------------------------------------------------------------------
// Hit effects: every drum hit in the score kicks the camera — a shake, a zoom
// punch and a flash of light, weighted by the kind of hit.
// ---------------------------------------------------------------------------
const HIT_KIND = {
  boom:   { shake: 15, punch: 0.045, flash: 0.30, life: 1.0 },
  slam:   { shake: 7,  punch: 0.026, flash: 0.15, life: 0.6 },
  accent: { shake: 3,  punch: 0.012, flash: 0.05, life: 0.35 },
  soft:   { shake: 0,  punch: 0.010, flash: 0.07, life: 1.2 },
  end:    { shake: 3,  punch: 0.008, flash: 0.00, life: 1.0 },
};
function hitFX(T) {
  let sx = 0, sy = 0, sr = 0, punch = 0, flash = 0;
  for (const h of HITS) {
    const dt = T - h.t, k = HIT_KIND[h.kind];
    if (dt < 0 || dt > k.life) continue;
    const env = Math.exp(-dt * 7) * (1 - dt / k.life);
    sx += k.shake * env * noise1(T * 37 + h.i * 7.31, 11);
    sy += k.shake * env * noise1(T * 41 + h.i * 3.17, 12);
    sr += k.shake * 0.0007 * env * noise1(T * 23 + h.i, 13);
    punch += k.punch * Math.exp(-dt * 5.5);
    flash += k.flash * Math.exp(-dt * 9);
  }
  return { sx, sy, sr, punch, flash: Math.min(0.6, flash) };
}

// ---------------------------------------------------------------------------
// Backdrop: deep black, warm haze, parallax starfield and a faint surveyor grid
// that both ride the camera, so even a slow push reads as motion.
// ---------------------------------------------------------------------------
const STARS = (() => {
  const r = rng(250);
  return Array.from({ length: 420 }, () => ({ x: r() * W, y: r() * H, r: 0.25 + r() * r() * 1.6, ph: r() * TAU, a: 0.15 + r() * 0.6, par: 0.03 + r() * r() * 0.3 }));
})();
const mkLayer = draw => { const c = mkCanvas(W * SCALE, H * SCALE), g = c.getContext('2d'); g.scale(SCALE, SCALE); draw(g); return c; };
const VIGNETTE = mkLayer(g => {
  const v = g.createRadialGradient(CX, CY, H * 0.3, CX, CY, H * 1.02);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.65, 'rgba(0,0,0,0.25)'); v.addColorStop(1, 'rgba(0,0,0,0.78)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
});
const GRAIN = Array.from({ length: 6 }, (_, k) => {
  const c = mkCanvas(256, 256), g = c.getContext('2d'), img = g.createImageData(256, 256), r = rng(99 + k);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = r() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = r() * 110;
  }
  g.putImageData(img, 0, 0);
  return c;
});
const wrap = (v, m) => ((v % m) + m) % m;
function backdrop(T, s, cam) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  light(() => {
    glowDisc(CX, AY1 + 160, 1100, C.ember, 0.06);
    glowDisc(CX, CY - 60, 900, C.deep, 0.05);
  });
  const [cx, cy, z] = cam, sa = s.stars ?? 0.6;
  if (sa > 0) {
    ctx.save();
    STARS.forEach(st => {
      const k = 1 + (z - 1) * st.par * 2;
      const x = CX + (wrap(st.x - (cx - CX) * st.par, W) - CX) * k, y = CY + (wrap(st.y - (cy - CY) * st.par, H) - CY) * k;
      const a = st.a * sa * (0.6 + 0.4 * Math.sin(T * 1.3 + st.ph));
      ctx.fillStyle = col(st.r > 1.2 ? C.white : C.bright, Math.min(1, a));
      ctx.beginPath(); ctx.arc(x, y, st.r, 0, TAU); ctx.fill();
    });
    ctx.restore();
  }
  // Surveyor grid at 35 % parallax: minor every 80 px, major every 400 px.
  const par = 0.35, gz = 1 + (z - 1) * par, step = 80 * gz;
  const ox = CX - (cx - CX) * par * gz, oy = CY - (cy - CY) * par * gz;
  [[step, 0.026], [step * 5, 0.05]].forEach(([sp, a]) => {
    ctx.strokeStyle = col(C.gold, a);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = wrap(ox, sp); x <= W; x += sp) { ctx.moveTo(x, AY0); ctx.lineTo(x, AY1); }
    for (let y = AY0 + wrap(oy - AY0, sp); y <= AY1; y += sp) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  });
}

// ---------------------------------------------------------------------------
// Letterbox chrome: chapter marker and plate number in the top bar, the
// 1776 → 2076 timeline in the bottom bar, ruled edges like an engraved plate.
// ---------------------------------------------------------------------------
const TY0 = 1776, TY1 = 2076, TLX0 = 220, TLX1 = 1700, TLY = 1026;
const tlx = y => lerp(TLX0, TLX1, (y - TY0) / (TY1 - TY0));
function chrome(T, s, local, env) {
  const intro = seg(T, 0.6, 2.4, E.linear) * (1 - seg(T, DURATION - 2.2, DURATION - 0.8, E.linear));
  if (intro <= 0) return;
  ctx.save();
  ctx.globalAlpha = intro;
  // Ruled picture edges with ruler ticks pointing into the bars
  pen(C.gold, 0.32, 1);
  ctx.beginPath();
  ctx.moveTo(60, AY0 - 6.5); ctx.lineTo(W - 60, AY0 - 6.5);
  ctx.moveTo(60, AY1 + 6.5); ctx.lineTo(W - 60, AY1 + 6.5);
  ctx.stroke();
  pen(C.gold, 0.2, 1);
  ctx.beginPath();
  for (let x = 60; x <= W - 60; x += 20) {
    const L = x % 100 === 60 % 100 ? 7 : 3;
    ctx.moveTo(x + 0.5, AY0 - 6.5); ctx.lineTo(x + 0.5, AY0 - 6.5 - L);
    ctx.moveTo(x + 0.5, AY1 + 6.5); ctx.lineTo(x + 0.5, AY1 + 6.5 + L);
  }
  ctx.stroke();
  [[60, AY0 - 6.5], [W - 60, AY0 - 6.5], [60, AY1 + 6.5], [W - 60, AY1 + 6.5]].forEach(([x, y]) => {
    pen(C.gold, 0.55, 1); circleP(x, y, 4);
  });
  // Chapter marker (small caps) · plate number · location
  if (s.chapter) {
    const a = env, idx = CHAPTERS.indexOf(s) + 1;
    txt(`CHAPTER ${s.chapter[0]}`, 84, 34, { size: 11, align: 'left', track: 5, a: a * 0.65 });
    txt(s.chapter[1], 84, 60, { size: 20, font: F.display, weight: 600, align: 'left', track: 8, rgb: s.accent === 'red' ? C.red : C.bright, a, glow: 6 });
    txt(`PLATE ${String(idx).padStart(2, '0')} / ${CHAPTERS.length}`, W - 84, 34, { size: 11, align: 'right', track: 5, a: a * 0.65 });
    const loc = typeof s.loc === 'function' ? s.loc(local) : s.loc;
    if (loc) txt(loc, W - 84, 60, { size: 12, align: 'right', track: 3, a: a * 0.8 });
  }
  // Timeline bar
  const vis = seg(T, 6.2, 7.5);
  if (vis > 0) {
    ctx.globalAlpha = intro * vis;
    const y = clamp(yearAt(T), TY0, TY1);
    pen(C.gold, 0.35, 1);
    lineP(TLX0, TLY, tlx(2026), TLY, 1, false);
    ctx.setLineDash([4, 6]); lineP(tlx(2026), TLY, TLX1, TLY, 1, false); ctx.setLineDash([]);
    ctx.beginPath();
    for (let yy = 1780; yy <= 2070; yy += 10) { const L = yy % 50 === 0 ? 8 : 3; ctx.moveTo(tlx(yy), TLY - L); ctx.lineTo(tlx(yy), TLY); }
    ctx.stroke();
    [1776, 1800, 1850, 1900, 1950, 2000, 2026, 2076].forEach(yy =>
      txt(yy === 2026 ? 'NOW' : String(yy), tlx(yy), TLY + 20, { size: 11, track: 2, a: 0.6, rgb: yy === 2026 ? C.bright : C.gold }));
    CHAPTERS.forEach(x => {
      if (x.id === 'memory') return;
      const on = T >= x.start;
      dot(tlx(x.years[0]), TLY, on ? 3 : 2, on ? C.bright : C.gold, on ? 0.9 : 0.35, on ? 6 : 0);
    });
    pen(C.bright, 1, 2.4, 12);
    lineP(TLX0, TLY, tlx(y), TLY, 1, false);
    noGlow();
    const mx = tlx(y);
    ctx.fillStyle = col(C.bright, 1); ctx.shadowColor = col(C.bright, 0.9); ctx.shadowBlur = 14 * GLOW;
    ctx.beginPath(); ctx.moveTo(mx, TLY - 8); ctx.lineTo(mx + 6, TLY); ctx.lineTo(mx, TLY + 8); ctx.lineTo(mx - 6, TLY); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    txt(String(Math.round(y)), mx, TLY - 22, { size: 15, font: F.display, weight: 600, rgb: C.bright, track: 2 });
  }
  ctx.restore();
}
function grain(T) {
  const fi = Math.floor(T * 24), r = rng(fi + 7);      // grain changes at film rate
  const tile = GRAIN[fi % GRAIN.length], ox = Math.floor(r() * 256), oy = Math.floor(r() * 256);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, AY0, W, AH); ctx.clip();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.11;
  for (let x = -ox; x < W; x += 256) for (let y = AY0 - oy; y < AY1; y += 256) ctx.drawImage(tile, x, y);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Frame renderer — the single entry point. Order: backdrop → world (through
// the scene camera + hit shake) → HUD → bloom → flash → vignette → letterbox →
// chrome → grain → fades.
// ---------------------------------------------------------------------------
function resetCtx() {
  ctx.shadowBlur = 0; ctx.setLineDash([]); ctx.letterSpacing = '0px';
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  LWK = 1;
}
function renderAt(T) {
  T = clamp(T, 0, DURATION - 1e-6);
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  resetCtx();
  const s = sceneAt(T), local = T - s.start;
  const fi = s.fadeIn ?? 0.3, fo = s.fadeOut ?? 0.3;
  const env = Math.min(fi ? clamp(local / fi) : 1, fo ? clamp((s.dur - local) / fo) : 1);
  const fx = hitFX(T);
  const cam = s.cam ? s.cam(local, s.dur) : [CX, CY, 1, 0];
  const z = cam[2] * (1 + fx.punch);
  backdrop(T, s, [cam[0], cam[1], z]);

  ctx.save();
  ctx.globalAlpha = env;
  ctx.translate(CX + fx.sx, CY + fx.sy);
  ctx.rotate((cam[3] || 0) + fx.sr);
  ctx.scale(z, z);
  ctx.translate(-cam[0], -cam[1]);
  s.world(local, s.dur);
  ctx.restore();
  resetCtx();

  ctx.save();
  ctx.globalAlpha = env;
  ctx.translate(fx.sx * 0.45, fx.sy * 0.45);
  if (s.hud) s.hud(local, s.dur);
  ctx.restore();
  resetCtx();

  bloom(0.6, 0.55);
  if (fx.flash > 0.004) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(CX, CY, 0, CX, CY, W * 0.62);
    g.addColorStop(0, col(C.white, fx.flash)); g.addColorStop(1, col(C.bright, fx.flash * 0.35));
    ctx.fillStyle = g; ctx.fillRect(0, AY0, W, AH);
    ctx.restore();
  }
  ctx.drawImage(VIGNETTE, 0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, AY0); ctx.fillRect(0, AY1, W, H - AY1);
  chrome(T, s, local, env);
  grain(T);
  const out = seg(T, DURATION - 1.4, DURATION, E.inOut);
  if (out > 0) { ctx.fillStyle = `rgba(0,0,0,${out})`; ctx.fillRect(0, 0, W, H); }
  resetCtx();
}

// ---------------------------------------------------------------------------
// Boot: wait for fonts, then expose the API (render) or play the preview.
// ---------------------------------------------------------------------------
const fontsReady = Promise.all([
  document.fonts.load(`600 64px ${F.display}`),
  document.fonts.load(`700 64px ${F.display}`),
  document.fonts.load(`italic 500 32px ${F.serif}`),
  document.fonts.load(`500 32px ${F.serif}`),
  document.fonts.load(`400 16px ${F.mono}`),
  document.fonts.load(`500 16px ${F.mono}`),
]).catch(() => {});

window.LIBERTY = {
  W, H, DURATION, renderAt,
  scenes: SCENES.map(s => ({ id: s.id, start: s.start, dur: s.dur, chapter: s.chapter && s.chapter[1] })),
  hits: HITS.map(h => ({ t: h.t, kind: h.kind })),
  ready: fontsReady.then(() => true),
};

if (RENDER) {
  document.body.classList.add('render');
  fontsReady.then(() => renderAt(0));
} else {
  // Interactive preview. Plays out/score.wav (or ?audio=URL) in sync when present.
  const ui = {
    play: document.getElementById('play'), clock: document.getElementById('clock'),
    scrub: document.getElementById('scrub'), jump: document.getElementById('jump'),
  };
  const audio = new Audio(params.get('audio') || 'out/score.wav');
  let hasAudio = false;
  audio.addEventListener('canplaythrough', () => { hasAudio = true; }, { once: true });
  audio.addEventListener('error', () => { hasAudio = false; });
  ui.scrub.max = DURATION;
  SCENES.forEach(s => {
    const o = document.createElement('option');
    o.value = s.start;
    o.textContent = `${s.start.toFixed(1).padStart(5, ' ')}s  ${s.chapter ? s.chapter[1] : s.id.toUpperCase()}`;
    ui.jump.appendChild(o);
  });
  let playing = false, t = parseFloat(params.get('t') || '0'), last = null;
  const seek = v => { t = clamp(v, 0, DURATION - 0.01); if (hasAudio) audio.currentTime = t; };
  const setPlaying = on => {
    playing = on;
    ui.play.textContent = playing ? 'PAUSE' : 'PLAY';
    if (hasAudio) { if (playing) { audio.currentTime = t; audio.play().catch(() => {}); } else audio.pause(); }
  };
  ui.play.onclick = () => setPlaying(!playing);
  ui.scrub.oninput = () => seek(parseFloat(ui.scrub.value));
  ui.jump.onchange = () => seek(parseFloat(ui.jump.value));
  addEventListener('keydown', e => {
    if (e.code === 'Space') { setPlaying(!playing); e.preventDefault(); }
    if (e.code === 'ArrowRight') seek(t + (e.shiftKey ? BAR : 5));
    if (e.code === 'ArrowLeft') seek(t - (e.shiftKey ? BAR : 5));
  });
  function loop(now) {
    if (playing) {
      if (hasAudio && !audio.paused) t = audio.currentTime;
      else if (last != null) t += (now - last) / 1000;
      if (t >= DURATION) { t = 0; if (hasAudio) audio.currentTime = 0; }
    }
    last = now;
    renderAt(t);
    ui.scrub.value = t;
    ui.clock.textContent = `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    requestAnimationFrame(loop);
  }
  fontsReady.then(() => { setPlaying(params.has('autoplay')); requestAnimationFrame(loop); });
}
