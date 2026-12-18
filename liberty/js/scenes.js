/* =============================================================================
 *  LIBERTY — EPIC CUT · scenes.js
 *  The sixteen scenes. Each scene is an object in SCN:
 *    cam(t, d)    optional 2D camera framing [x, y, zoom, roll]: the world point
 *                 at frame centre. Hit shake / zoom punch are added globally.
 *    world(t, d)  drawn through the camera (and bloomed)
 *    hud(t, d)    screen-space type and data (also bloomed)
 *  t = local time in seconds, d = scene length. Beats are written with bt(n)
 *  (n beats → seconds) so every slam lands on the score's grid: bt(8) = bar 3.
 * ========================================================================== */
'use strict';

const SCN = {};
const logLerp = (a, b, u) => Math.exp(lerp(Math.log(a), Math.log(b), u));
/** Blend two framings [x, y, zoom, roll]; zoom interpolates in log space. */
const camMix = (A, B, u) => [lerp(A[0], B[0], u), lerp(A[1], B[1], u), logLerp(A[2], B[2], u), lerp(A[3] || 0, B[3] || 0, u)];

// --- 3D map of the contiguous U.S. (x = east, z = north; 20 units per degree)
const MAPP = makeProj(0, 0, 20);
const mapPt = (lon, lat, y = 0) => { const [x, z] = MAPP(lon, lat); return [x, y, -z]; };
const US_POLY = US_OUTLINE.slice(0, -1);
/** Southern- and northernmost latitude where the meridian `lon` crosses the outline. */
function meridianSpan(lon) {
  const lats = [];
  for (let i = 0; i < US_OUTLINE.length - 1; i++) {
    const [a0, b0] = US_OUTLINE[i], [a1, b1] = US_OUTLINE[i + 1];
    if (a0 !== a1 && (a0 - lon) * (a1 - lon) <= 0) lats.push(b0 + ((b1 - b0) * (lon - a0)) / (a1 - a0));
  }
  return lats.length > 1 ? [Math.min(...lats), Math.max(...lats)] : null;
}
/** The outline clipped to everything east of longitude f (Sutherland–Hodgman). */
function clipEast(poly, f) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const A = poly[i], B = poly[(i + 1) % poly.length], ia = A[0] >= f, ib = B[0] >= f;
    if (ia) out.push(A);
    if (ia !== ib) out.push([f, A[1] + ((B[1] - A[1]) * (f - A[0])) / (B[0] - A[0])]);
  }
  return out;
}
/** Graticule + outline of the 3D map through projector P. */
function map3(P, t, aGrid = 0.13, pOutline = 1) {
  pen(C.gold, aGrid, 1);
  for (let lon = -125; lon <= -65; lon += 5) poly3(P, sample(u => mapPt(lon, lerp(24, 50, u)), 12));
  for (let lat = 25; lat <= 50; lat += 5) poly3(P, sample(u => mapPt(lerp(-127, -64, u), lat), 32));
  pen(C.bright, 1, 2, 10);
  poly3(P, US_OUTLINE.map(([lo, la]) => mapPt(lo, la)), pOutline);
  noGlow();
}

// ===========================================================================
//  0 · PROLOGUE — dust gathers, the torch ignites on the first downbeat hit.
// ===========================================================================
/** Gold dust spiralling into (x, y), born until `until`. */
function gather(t, x, y, until) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  stream(t, 60, 1.9, 21, (i, age, u, r) => {
    const a0 = r() * TAU, r0 = 480 + r() * 560, spin = 1.4 + r() * 1.6;
    const rr = r0 * Math.pow(1 - u, 1.6), ang = a0 + u * spin;
    ctx.fillStyle = col(r() < 0.3 ? C.white : C.bright, Math.min(1, u * 3) * (0.3 + 0.6 * u));
    ctx.beginPath(); ctx.arc(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * 0.72, 0.9 + r() * 1.5, 0, TAU); ctx.fill();
  }, -2, until);
  ctx.restore();
}
SCN.open = {
  cam: (t, d) => [960, 520, lerp(1.0, 1.08, E.sine(clamp(t / d))), 0],
  world(t) {
    const cx = 960, cy = 430, H0 = bt(8);
    const ign = seg(t, H0, H0 + 0.3, E.out);
    gather(t, cx, cy - 90, H0);
    light(() => glowDisc(cx, cy - 40, 240, C.ember, 0.14 * seg(t, 1.2, H0)));
    if (ign > 0) {
      godRays(cx, cy - 110, { n: 40, len: 1450 * seg(t, H0, H0 + 1.0, E.expoOut), a: 0.11 * ign, rot: t * 0.045, seed: 11, width: 0.03 });
      godRays(cx, cy - 110, { n: 16, len: 1050 * seg(t, H0, H0 + 1.2, E.expoOut), a: 0.07 * ign, rot: -t * 0.03, seed: 12, width: 0.07 });
    }
    seal(cx, cy, 250, seg(t, 0.2, 3.4), t, ign);
    torch(cx, cy - 10, 1.0, seg(t, 0.5, 3.5, E.inOut), t, ign);
    shock(cx, cy - 110, (t - H0) / 1.5, 1500, 0.9);
    embers(t, cx, cy - 160, 240, 80, { rate: 34, life: 3.4, rise: 120, t0: H0, seed: 5 });
    sparks(t, [cx, cy - 120], { rate: 300, life: 1.4, speed: 560, g: 260, spread: TAU, t0: H0, t1: H0 + 0.12, seed: 6, size: 1.6 });
    flare(cx, cy - 105, 0.95, ign * (0.8 + 0.2 * Math.sin(t * 3.1)));
  },
  hud(t) {
    title('LIBERTY', 960, 815, t, bt(8), { size: 150, track: 44, drift: 4.5, from: 1.55, glow: 30 });
    kinetic('A NATION CONCEIVED IN LIBERTY.', 960, 905, t, bt(12), { size: 28, track: 12, weight: 500, stagger: 0.025, rgb: C.gold, glow: 10 });
    txt('THE AMERICAN PROJECT · MDCCLXXVI — MMXXVI', 960, 948, { size: 13, track: 6, a: seg(t, bt(13), bt(14.5)) * 0.7 });
  },
};

// ===========================================================================
//  I · FOUNDING — close on the quill writing; pull back on "WE HOLD".
// ===========================================================================
const DOC = { x0: 230, y0: 150, w: 560, h: 760 };
const docLines = t => seg(t, 0.35, 3.5, E.linear);
SCN.founding = {
  cam(t, d) {
    const ty = DOC.y0 + 205 + Math.min(17, docLines(t) * 18) * 24;
    const near = [lerp(480, 520, seg(t, 0, 3.6)), clamp(ty - 40, 330, 620), 1.8];
    const far = [960, 540, lerp(1.0, 1.045, seg(t, bt(8), d, E.linear))];
    return camMix(near, far, seg(t, bt(8) - 0.05, bt(8) + 0.95, E.inOut));
  },
  world(t) {
    const { x0, y0, w, h } = DOC;
    const lines = docLines(t), sig = seg(t, bt(12.5), bt(16), E.linear);
    let tip = declaration(x0, y0, w, h, { frame: seg(t, 0, 0.9), head: seg(t, 0.1, 1.2), lines, sig });
    if (!tip && t > 0.2) tip = sig >= 0.55 ? [x0 + 120, y0 + h - 74] : lines >= 1 ? [x0 + 40 + (w - 80) * 0.5, y0 + 205 + 17 * 24] : [x0 + 40, y0 + 205];
    if (tip) {
      light(() => glowDisc(tip[0] + 70, tip[1] - 90, 300, C.ember, 0.13 + 0.03 * noise1(t * 7, 3)));
      quill(tip[0], tip[1], 1, -1.0 + 0.07 * Math.sin(t * 13) * (sig > 0 && sig < 0.55 || (lines > 0 && lines < 1) ? 1 : 0.15), seg(t, 0.1, 0.5) * (1 - seg(t, bt(17), bt(19))));
    }
    embers(t, x0 + w / 2, y0 + h / 2, w + 200, h, { rate: 6, life: 5, rise: 18, size: 1.2, a: 0.5, seed: 14 });
  },
  hud(t) {
    const X = 1340;
    thirteen(X, 205, 58, 9.5, seg(t, bt(12), bt(18.5), E.linear));
    light(() => glowDisc(X, 205, 120, C.bright, 0.12 * seg(t, bt(18), bt(19))));
    title('WE HOLD', X, 338, t, bt(8), { size: 84, track: 14 });
    title('THESE TRUTHS', X, 446, t, bt(10), { size: 84, track: 12 });
    [['to be self-evident, that all men are created equal,', 11], ['that they are endowed by their Creator', 12], ['with certain unalienable Rights —', 13]]
      .forEach(([s, b], i) => txt(s, X, 548 + i * 44, { size: 30, font: F.serif, italic: true, a: seg(t, bt(b), bt(b) + 0.6), rgb: C.bright }));
    pen(C.gold, 0.6, 1);
    lineP(X - 260, 706, X + 260, 706, seg(t, bt(14), bt(15.5)), false);
    titleWords(['LIFE', '·', 'LIBERTY'], X, 766, t, [bt(16), bt(16), bt(17)], { size: 44, track: 10, gap: 22 });
    title('AND THE PURSUIT OF HAPPINESS.', X, 830, t, bt(18), { size: 27, track: 7, drift: 1.2 });
  },
};

// ===========================================================================
//  II · CONSTITUTION — tilt up the rising Capitol; searchlights on the boom.
// ===========================================================================
const RIGHTS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
SCN.constitution = {
  cam(t, d) {
    const c = camMix([960, 830, 1.55], [960, 560, 1.0], seg(t, 0.15, 3.6, E.inOut));
    c[2] *= 1 + 0.035 * seg(t, bt(8), d, E.linear);
    return c;
  },
  world(t) {
    const H8 = bt(8), sl = seg(t, H8, H8 + 0.7);
    txt('We the People', 960, 610, { size: 230, font: F.serif, italic: true, rgb: C.gold, a: 0.075 * seg(t, 0.6, 2.6) });
    if (sl > 0) [-0.62, -0.3, 0.3, 0.62].forEach((o, i) =>
      searchlight(960 + o * 760, 935, -Math.PI / 2 + o * 0.55 + Math.sin(t * 0.8 + i * 1.7) * 0.07, 1150, 0.035, 0.15 * sl));
    light(() => glowDisc(960, 560, 330, C.bright, 0.16 * seg(t, 3.0, 4.2) * (0.9 + 0.1 * Math.sin(t * 2))));
    capitol(960, 930, 0.82, seg(t, 0.1, 3.7, E.inOut));
    // The Bill of Rights crowns the dome, one amendment per eighth note.
    RIGHTS.forEach((n, i) => {
      const t0 = bt(10 + i * 0.5), k = seg(t, t0, t0 + 0.25, E.out);
      if (k <= 0) return;
      const ang = (-160 + (i * 140) / 9) * D2R, x = 960 + Math.cos(ang) * 235, y = 585 + Math.sin(ang) * 235;
      txt(n, x, y, { size: 26 + 8 * (1 - k), font: F.display, weight: 600, rgb: C.bright, a: k, glow: 10 });
      light(() => glowDisc(x, y, 40, C.white, 0.5 * (1 - seg(t, t0, t0 + 0.4))));
    });
    embers(t, 960, 700, 900, 200, { rate: 10, life: 4, rise: 50, size: 1.3, a: 0.6 * seg(t, 3, 4), seed: 22 });
  },
  hud(t) {
    title('LIMITED GOVERNMENT.', 960, 176, t, bt(4), { size: 58, track: 11 });
    title('UNLIMITED AMBITION.', 960, 258, t, bt(8), { size: 58, track: 11, rgb: C.white, glow: 34 });
    txt('CONSTITUTION SIGNED 1787 · RATIFIED 1788 · BILL OF RIGHTS 1791', 960, 958, { size: 13, track: 3, a: seg(t, 2.6, 3.4) * 0.8 });
  },
};

// ===========================================================================
//  III · EXPANSION — a wall of light sweeps the continent in perspective.
// ===========================================================================
const ACQ = [
  [1783, 888685, 'TREATY OF PARIS · 1783', -84, 37], [1803, 1715877, 'LOUISIANA PURCHASE · 1803', -99, 42.5],
  [1819, 1787880, 'FLORIDA · 1819', -82.2, 28.6], [1845, 2177046, 'TEXAS · 1845', -99.5, 31.5],
  [1846, 2463587, 'OREGON · 1846', -119.6, 44.8], [1848, 2992776, 'MEXICAN CESSION · 1848', -116.5, 37.5],
  [1853, 3022387, 'GADSDEN · 1853', -110.5, 32.2],
];
const expQ = t => seg(t, 0.25, 6.9, E.inOut);
const expYear = t => lerp(1783, 1853, expQ(t));
function expCam(t, d) {
  const tx = lerp(70, -150, seg(t, 0, d, E.inOut));
  return cam3([tx, 455 - 25 * seg(t, 0, d), -520 + 40 * seg(t, 0, d)], [tx, 0, -45], 46);
}
SCN.expansion = {
  world(t, d) {
    const q = expQ(t), f = lerp(-89.6, -125.5, q), year = expYear(t);
    const P = expCam(t, d);
    map3(P, t, 0.13 * seg(t, 0, 1), seg(t, 0, 1.4));
    // Territory east of the frontier: gold wash + engraved hatch
    const terr = clipEast(US_POLY, f);
    if (terr.length > 2 && path3(P, terr.map(([lo, la]) => mapPt(lo, la)))) {
      ctx.fillStyle = col(C.gold, 0.11);
      ctx.fill();
      ctx.save(); ctx.clip();
      pen(C.gold, 0.28, 1);
      ctx.beginPath();
      for (let c = -1100; c < 1100; c += 15) {
        const a = P([c - 320, 0, -320]), b = P([c + 320, 0, 320]);
        if (a && b) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      }
      ctx.stroke();
      ctx.restore();
    }
    // Lewis & Clark, 1804–1806, along the ground in red
    const lc = seg(t, 1.5, 4.6, E.linear);
    if (lc > 0) {
      const pts = LEWIS_CLARK.map(([lo, la]) => P(mapPt(lo, la))).filter(Boolean).map(q2 => [q2[0], q2[1]]);
      pen(C.red, 1, 2.2, 10);
      ctx.setLineDash([7, 6]);
      const tip = polyP(pts, lc, false, false);
      ctx.setLineDash([]);
      if (tip && lc < 1) { dot(tip[0], tip[1], 5, C.red, 1, 16); light(() => glowDisc(tip[0], tip[1], 40, C.red, 0.5)); }
      const c0 = P(mapPt(-104, 49.6));
      if (c0) txt('LEWIS & CLARK · 1804', c0[0], c0[1] - 18, { size: 12, track: 3, rgb: C.red, a: seg(t, 2.2, 2.8) });
    }
    // The frontier: a curtain of light standing on the meridian
    const span = meridianSpan(f);
    if (span && q > 0.002 && q < 0.998) {
      const base = sample(u => mapPt(f, lerp(span[0], span[1], u)), 16);
      const pb = base.map(P), pt = base.map(b => P([b[0], 75, b[2]]));
      if (pb.every(Boolean) && pt.every(Boolean)) {
        const m = 8, g = ctx.createLinearGradient(pb[m][0], pb[m][1], pt[m][0], pt[m][1]);
        g.addColorStop(0, col(C.white, 0.42)); g.addColorStop(0.3, col(C.bright, 0.16)); g.addColorStop(1, col(C.bright, 0));
        light(() => {
          ctx.fillStyle = g;
          ctx.beginPath();
          pb.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
          for (let i = pt.length - 1; i >= 0; i--) ctx.lineTo(pt[i][0], pt[i][1]);
          ctx.closePath(); ctx.fill();
        });
        pen(C.white, 0.95, 2.2, 18);
        polyP(pb.map(p => [p[0], p[1]]), 1, false, false);
        noGlow();
        // Dust thrown up along the line
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        stream(t, 70, 1.4, 33, (i, age, u, r) => {
          const k = r(), a = pb[Math.floor(k * 15)], b = pb[Math.floor(k * 15) + 1], f2 = (k * 15) % 1;
          const x = lerp(a[0], b[0], f2) + (r() - 0.5) * 6 - age * 40, y = lerp(a[1], b[1], f2) - age * (40 + r() * 70);
          ctx.fillStyle = col(r() < 0.3 ? C.white : C.bright, (1 - u) * 0.8);
          ctx.beginPath(); ctx.arc(x, y, 0.8 + r() * 1.3, 0, TAU); ctx.fill();
        }, 0.3, 6.9);
        ctx.restore();
      }
    }
    // Acquisitions: pins rise as the frontier passes them
    ACQ.forEach(([y, , label, lo, la]) => {
      const k = clamp((year - y) / 3);
      if (k <= 0) return;
      const g0 = P(mapPt(lo, la)), g1 = P(mapPt(lo, la, 26 * E.back(k)));
      if (!g0 || !g1) return;
      pen(C.bright, 0.8 * k, 1.2);
      lineP(g0[0], g0[1], g1[0], g1[1], 1, false);
      dot(g1[0], g1[1], 3.4, C.white, k, 10);
      txt(label, g1[0], g1[1] - 16, { size: 12, track: 1.5, a: k, rgb: C.bright });
    });
  },
  hud(t) {
    const year = expYear(t);
    let area = ACQ[0][1];
    ACQ.forEach(([y, a]) => { if (year >= y) area = a; });
    txt(String(Math.round(year)), 130, 880, { size: 64, font: F.display, weight: 600, align: 'left', rgb: C.bright, a: seg(t, 0.4, 1.0), glow: 12 });
    txt(`${fmt(area)} SQ. MI.`, 132, 934, { size: 18, align: 'left', track: 3, a: seg(t, 0.6, 1.2) });
    title('WE CROSSED A CONTINENT.', 960, 186, t, bt(8), { size: 62, track: 12 });
  },
};

// ===========================================================================
//  IV · INFRASTRUCTURE — riding the rails at dawn; a locomotive charges the lens.
// ===========================================================================
const RIDGE = sample(u => [u * W, 10 + 26 * (0.5 + 0.5 * noise1(u * 9, 4)) + 14 * (0.5 + 0.5 * noise1(u * 31, 5))], 120);
const LEDGER_IV = [['1807', 'CLERMONT'], ['1825', 'ERIE CANAL'], ['1830', 'B & O RAILROAD'], ['1844', 'TELEGRAPH'], ['1869', 'GOLDEN SPIKE']];
const RAIL_V = 520;                                       // camera speed, units / s
const trainGap = (t, d) => 2600 * Math.pow(1 - clamp(t / d), 1.25) + 9;
SCN.infra = {
  world(t, d) {
    const zc = t * RAIL_V;
    const P = cam3([0, 46, zc], [0, 33, zc + 400], 52);
    const vp = P([0, 0, zc + 1e5]);
    // Dawn on the horizon
    light(() => { glowDisc(vp[0], vp[1], 760, C.ember, 0.2); glowDisc(vp[0], vp[1], 220, C.white, 0.22); });
    godRays(vp[0], vp[1], { n: 34, len: 1250, a: 0.07, a0: Math.PI * 1.02, a1: Math.PI * 1.98, seed: 31, width: 0.028, rot: Math.sin(t * 0.3) * 0.02 });
    pen(C.gold, 0.35, 1);
    polyP(RIDGE.map(([x, y]) => [x, vp[1] - y]), seg(t, 0, 0.8), false, false);
    pen(C.gold, 0.55, 1.2);
    lineP(0, vp[1], W, vp[1], seg(t, 0, 0.6), false);
    // Ties stream toward the lens
    ctx.beginPath();
    for (let z = Math.ceil((zc + 8) / 40) * 40; z < zc + 2600; z += 40) {
      const a = P([-40, 0, z]), b = P([40, 0, z]);
      if (a && b) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    }
    pen(C.gold, 0.5, 1.4);
    ctx.stroke();
    pen(C.bright, 1, 1.8, 8);
    [-27, 27].forEach(x => poly3(P, [[x, 0, zc + 8], [x, 0, zc + 6000]]));
    noGlow();
    // Telegraph poles, wires and pulses of light running down the line
    const poles = [];
    for (let k = Math.ceil((zc + 20) / 300); k * 300 < zc + 4200; k++) poles.push(k * 300);
    poles.forEach(z => {
      const b = P([-175, 0, z]), tp = P([-175, 150, z]), al = P([-210, 138, z]), ar = P([-140, 138, z]);
      if (!b || !tp || !al || !ar) return;
      pen(C.gold, 0.85, 1.3);
      lineP(b[0], b[1], tp[0], tp[1], 1, false);
      lineP(al[0], al[1], ar[0], ar[1], 1, false);
    });
    pen(C.gold, 0.4, 1);
    [-205, -175, -145].forEach(x => poly3(P, sample(u => { const z = zc + 20 + u * 4100; return [x, 138 - 9 * Math.abs(Math.sin((z / 300) * Math.PI)), z]; }, 160)));
    for (let k = 0; k < 6; k++) {
      const z = zc + ((t * 900 + k * 700) % 4000) + 60, q = P([-175, 138 - 9 * Math.abs(Math.sin((z / 300) * Math.PI)), z]);
      if (q) dot(q[0], q[1], Math.max(1.2, 900 / q[2]), C.white, 0.9, 10);
    }
    // Smoke left hanging in the air behind the engine
    const gap = trainGap(t, d);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    stream(t, 5, 3.2, 41, (i, age, u, r, tb) => {
      const zb = tb * RAIL_V + trainGap(tb, d), q = P([(r() - 0.5) * 10 + age * 22, 140 + age * 46, zb]);
      if (!q) return;
      pen(C.gold, 0.45 * (1 - u), 1.2);
      circleP(q[0], q[1], ((10 + age * 34) * P.foc) / q[2]);
    }, -3, d);
    ctx.restore();
    // The engine itself
    const g = P([0, 0, zc + gap]);
    if (g) {
      const s = P.foc / gap, lamp = locoFront(g[0], g[1], s, 1);
      light(() => glowDisc(lamp[0], lamp[1], 60 + s * 40, C.bright, 0.35));
      flare(lamp[0], lamp[1], clamp(0.3 + s * 0.12, 0.3, 2.4), clamp(0.45 + s * 0.12, 0, 1));
    }
  },
  hud(t, d) {
    title('WE BUILT THE ROADS.', 960, 188, t, bt(8), { size: 62, track: 12 });
    LEDGER_IV.forEach(([y, l], i) => {
      const a = seg(t, bt(9 + i * 0.75), bt(9 + i * 0.75) + 0.35), yy = 650 + i * 52;
      txt(y, 1470, yy, { size: 24, font: F.display, weight: 600, align: 'left', rgb: C.bright, a, glow: 8 });
      txt(l, 1560, yy + 1, { size: 12, align: 'left', track: 3, a: a * 0.85 });
    });
    const wo = seg(t, d - 0.3, d, E.in);       // the engine fills the lens
    if (wo > 0) { ctx.fillStyle = col(C.white, 0.9 * wo); ctx.fillRect(0, AY0, W, AH); }
  },
};

// ===========================================================================
//  V · INDUSTRY — the bridge rises from a close-up; LIGHT. electrifies the city.
// ===========================================================================
const STEEL = [[1870, 0.07], [1875, 0.4], [1880, 1.25], [1885, 1.7], [1890, 4.3], [1895, 6.1], [1900, 10.2], [1905, 20.0], [1910, 26.1]];
SCN.industry = {
  cam(t, d) {
    const c = camMix([683, 400, 2.3], [960, 565, 1.0], seg(t, 0.1, 3.5, E.inOut));
    c[2] *= 1 + 0.03 * seg(t, 3.6, d, E.linear);
    return c;
  },
  world(t) {
    const p = seg(t, 0.1, 3.7, E.inOut), lit = seg(t, bt(12), bt(12) + 1.1, E.inOut);
    skyline(700, 0.2 + 0.1 * lit, lit, t);
    light(() => glowDisc(960, 560, 700, C.bright, 0.1 * lit));
    bridge(960, 640, 0.95, p, t);
    // Lamps along the deck come on with the wave
    for (let x = -700; x <= 700; x += 50) {
      const px = 960 + x * 0.95, on = clamp((lit * 2200 - 120 - px) / 160);
      if (on > 0) { dot(px, 631, 2.2, C.white, on, 10); light(() => glowDisc(px, 631, 26, C.bright, 0.35 * on)); }
    }
    [[700, 0.8], [960, 1.5], [1220, 2.2]].forEach(([x, t0], i) =>
      sparks(t, [x, 641], { rate: 70, life: 0.9, dir: Math.PI / 2, spread: 1.4, speed: 170, g: 900, t0, t1: t0 + 1.5, seed: 40 + i }));
    sparks(t, [960 - 285, 355], { rate: 50, life: 1.1, dir: Math.PI / 2, spread: 2, speed: 140, g: 800, t0: 0.4, t1: 1.6, seed: 44 });
  },
  hud(t) {
    [['1869', 'TRANSCONTINENTAL RAILROAD'], ['1876', 'TELEPHONE'], ['1879', 'INCANDESCENT LAMP'], ['1883', 'BROOKLYN BRIDGE']].forEach(([y, l], i) => {
      const a = seg(t, bt(2 + i), bt(2 + i) + 0.4);
      txt(y, 120, 150 + i * 30, { size: 15, align: 'left', rgb: C.bright, a });
      txt(l, 180, 150 + i * 30, { size: 15, align: 'left', track: 2, a: a * 0.85 });
    });
    const c = chart({ x: 1470, y: 160, w: 300, h: 120, p: seg(t, 1.0, 6.0, E.inOut), data: STEEL, xr: [1870, 1910], yr: [0, 34],
      xticks: [[1870, '1870'], [1890, '1890'], [1910, '1910']], yticks: [[0, '0'], [30, '30M']], title: 'U.S. STEEL OUTPUT · TONS' });
    txt(`${c.val.toFixed(1)}M`, c.tip[0] - 10, c.tip[1] - 20, { size: 15, align: 'right', rgb: C.bright, a: seg(t, 1.4, 2.0) });
    dimension(675, 850, 1245, 850, '1,595 FT · LONGEST SPAN ON EARTH, 1883', seg(t, 3.0, 4.2));
    titleWords(['STEEL.', 'RAIL.', 'LIGHT.'], 960, 912, t, [bt(8), bt(10), bt(12)], { size: 64, track: 13, gap: 54,
      styles: [{}, {}, { rgb: C.white, glow: 36 }] });
  },
};

// ===========================================================================
//  VI · FLIGHT — assembled on the rail, airborne on the downbeat; the camera follows.
// ===========================================================================
const flyU = (t, d) => seg(t, bt(8), d, E.in);
const flyPos = u => [640 + u * 1500, 640 - Math.pow(u, 1.5) * 420];
const DUNES = sample(u => [lerp(-300, 3700, u), 822 - Math.sin(u * 11) * 34 - Math.sin(u * 37) * 7], 240);
const CLOUDS = (() => { const r = rng(1903); return Array.from({ length: 26 }, () => [r() * 3600 - 300, 150 + r() * 380, 80 + r() * 260, r()]); })();
SCN.flight = {
  cam(t, d) {
    const u = flyU(t, d), [fx, fy] = flyPos(u);
    return [lerp(960, fx + 90, clamp(u * 1.6)), lerp(545, fy - 20, clamp(u * 1.25)), lerp(1.03, 0.9, u)];
  },
  world(t, d) {
    const u = flyU(t, d), [fx, fy] = flyPos(u), camX = this.cam(t, d)[0];
    // Clouds (parallax: they lag the camera)
    pen(C.gold, 0.22, 1);
    CLOUDS.forEach(([x, y, w, k]) => {
      const px = x + (camX - 960) * (0.55 + k * 0.3) - t * 12;
      lineP(px, y, px + w, y, 1, false);
      lineP(px + w * 0.2, y + 7, px + w * 0.85, y + 7, 1, false);
    });
    pen(C.gold, 0.5, 1.2);
    polyP(DUNES, seg(t, 0, 1.2), false, false);
    // Launching rail, in the airframe's projection
    const RP = flyerProj(640, 640, 1.2);
    pen(C.gold, 0.7, 1.4);
    lineP(...RP(0, -64, -320), ...RP(0, -64, 420), seg(t, 0.2, 1.0), false);
    for (let z = -300; z < 420; z += 30) lineP(...RP(-14, -64, z), ...RP(14, -64, z), seg(t, 0.4, 1.2), false);
    // Wind
    const wa = seg(t, bt(6), bt(8));
    if (wa > 0) {
      pen(C.gold, 0.2 * wa, 1);
      for (let k = 0; k < 16; k++) {
        const y = 200 + k * 42, off = (t * (600 + u * 900) + k * 211) % 2600;
        lineP(camX + 1300 - off, y, camX + 1500 - off, y, 1, false);
      }
    }
    // The century of flight: jets streak high overhead
    [[bt(10.5), 240, 1], [bt(12), 300, -1]].forEach(([t0, y, dir], k) => {
      const v = seg(t, t0, t0 + 2.6, E.linear);
      if (v <= 0 || v >= 1) return;
      const x = camX + dir * lerp(1300, -1300, v);
      pen(C.white, 0.35, 1.4, 8);
      lineP(x, y, x + dir * 900 * Math.min(1, v * 3), y, 1, false);
      noGlow();
      ctx.save(); ctx.translate(x, y); ctx.rotate(dir > 0 ? -Math.PI / 2 : Math.PI / 2); plane(0, 0, 0.55, 0.9); ctx.restore();
    });
    // Trajectory and the Flyer
    if (u > 0) {
      pen(C.bright, 0.5, 1.4);
      ctx.setLineDash([6, 8]);
      polyP(sample(v => { const [x, y] = flyPos(v * u); return [x, y + 70]; }, 40), 1, false, false);
      ctx.setLineDash([]);
    }
    flyer(fx, fy, 1.2, seg(t, 0.1, 3.2, E.inOut), t);
    const wt = flyerProj(fx, fy, 1.2)(200, 45, 0);
    annot('40 FT 4 IN WINGSPAN · 605 LB', wt[0], wt[1], wt[0] + 90, wt[1] - 90, seg(t, 1.6, 2.3) * (1 - seg(t, bt(7.5), bt(8))));
  },
  hud(t) {
    title('WE TOOK TO THE AIR.', 960, 188, t, bt(8), { size: 62, track: 12 });
    txt('DECEMBER 17, 1903 · KILL DEVIL HILLS, NORTH CAROLINA', 130, 905, { size: 15, align: 'left', track: 3, a: seg(t, 0.6, 1.3) });
    txt('12 SECONDS · 120 FEET · THE FIRST POWERED, CONTROLLED FLIGHT', 130, 935, { size: 15, align: 'left', track: 3, rgb: C.bright, a: seg(t, bt(9), bt(9) + 0.6) });
  },
};

// ===========================================================================
//  VII · ABUNDANCE — assembly lines stacked to the horizon.
// ===========================================================================
const ROWS = [
  { y: 440, s: 0.42, a: 0.3, v: 55, gap: 150, n: 14 },
  { y: 585, s: 0.68, a: 0.58, v: 95, gap: 235, n: 9 },
  { y: 790, s: 1.12, a: 1, v: 150, gap: 340, n: 7 },
];
SCN.abundance = {
  cam: (t, d) => [960, 540, lerp(1.0, 1.05, t / d)],
  world(t) {
    light(() => glowDisc(960, 300, 900, C.ember, 0.07));
    ROWS.forEach((r0, ri) => {
      ctx.save();
      ctx.globalAlpha *= r0.a;
      pen(C.gold, 0.9, 1.6);
      lineP(40, r0.y + 4, 1880, r0.y + 4, seg(t, ri * 0.1, 0.8 + ri * 0.1), false);
      lineP(40, r0.y + 4 + 24 * r0.s, 1880, r0.y + 4 + 24 * r0.s, seg(t, 0.1 + ri * 0.1, 0.9 + ri * 0.1), false);
      pen(C.gold, 0.5, 1);
      for (let x = 60; x < 1880; x += 44 * r0.s) {
        const cy = r0.y + 4 + 12 * r0.s;
        circleP(x, cy, 9 * r0.s, seg(t, 0.2, 1.0));
        const a = t * 4 * (r0.v / 150) + x;
        lineP(x, cy, x + Math.cos(a) * 9 * r0.s, cy + Math.sin(a) * 9 * r0.s, seg(t, 0.4, 1.0), false);
      }
      const span = r0.gap * r0.n;
      for (let i = 0; i < r0.n; i++) {
        const x = ((t * r0.v + i * r0.gap) % span) - 160;
        const stage = ri === 2 ? clamp((x - 200) / 370, 0, 4) + (x > 1500 ? 1 : 0) : 4;
        modelT(x, r0.y, r0.s, Math.min(stage, 4), x / (30 * r0.s));
      }
      ctx.restore();
    });
    [330, 700, 1070, 1440].forEach((x, i) => sparks(t, [x, 760], { rate: 26, life: 0.7, speed: 150, g: 700, spread: 1.6, seed: 60 + i, a: 0.8 }));
  },
  hud(t) {
    ['FRAME', 'AXLES', 'BODY', 'TOP'].forEach((l, i) => {
      const x = 330 + i * 370, a = seg(t, 0.4 + i * 0.12, 1.0 + i * 0.12);
      pen(C.gold, 0.5 * a, 1); lineP(x, 828, x, 840, 1, false);
      txt(`STATION ${i + 1} · ${l}`, x, 852, { size: 11, track: 2, a: a * 0.8 });
    });
    title('ABUNDANCE.', 960, 228, t, bt(4), { size: 120, track: 32, drift: 4, glow: 30 });
    const k = seg(t, bt(5), bt(14));
    [['CHASSIS ASSEMBLY', `${fmt(lerp(750, 93, k))} MIN`, 300, 'left'], ['MODEL T PRICE', `$${fmt(lerp(850, 260, k))}`, 960, 'center'],
      ['BUILT 1908–1927', fmt(lerp(0, 15000000, k)), 1620, 'right']].forEach(([l, v, x, al], i) => {
      const a = seg(t, bt(5 + i), bt(5 + i) + 0.4);
      txt(l, x, 898, { size: 13, align: al, track: 3, a });
      txt(v, x, 938, { size: 32, font: F.display, weight: 600, align: al, rgb: C.bright, a, glow: 10 });
    });
  },
};

// ===========================================================================
//  VIII · ARSENAL — four hard cuts, one per bar, each on a drum hit.
// ===========================================================================
const SQUAD = (() => { const r = rng(1942); const out = []; for (let c = 0; c < 7; c++) for (let k = 0; k < 6; k++) out.push([(c - 3) * 150 + (k % 2) * 75 + (r() - 0.5) * 30, 330 + r() * 120, 260 + k * 170 + r() * 60]); return out; })();
const arsShot = t => Math.min(3, Math.floor(t / bt(4) + 1e-6));
SCN.arsenal = {
  accent: 'red',
  cam(t) { const sh = arsShot(t), lt = t - sh * bt(4); return [960, 540, lerp(1.0, 1.07, lt / bt(4)), 0]; },
  world(t) {
    const sh = arsShot(t), lt = t - sh * bt(4);
    if (sh === 0) {
      light(() => glowDisc(960, 640, 800, C.red, 0.12));
      factory(960, 760, 1.0, seg(lt, 0, 1.1), t);
      [-500, -100, 300].forEach((x, i) => sparks(t, [960 + x, 700], { rate: 45, life: 0.8, speed: 180, g: 800, spread: 1.8, seed: 70 + i }));
    } else if (sh === 1) {
      const P = cam3([0, 0, 0], [0, 230, 600], 56);
      [[-0.55, 0.3], [0.1, -0.2], [0.6, 0.15]].forEach(([o, ph], i) => searchlight(960 + o * 900, 990, -Math.PI / 2 + o * 0.6 + Math.sin(t * 1.3 + ph * 6) * 0.12, 1200, 0.03, 0.2, i === 1 ? C.red : C.bright));
      SQUAD.forEach(([x, y, z0]) => {
        const z = z0 - lt * 520;
        const q = P([x, y, z]);
        if (!q || q[2] < 60) return;
        ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(Math.PI);
        plane(0, 0, Math.min(3.2, P.foc / q[2] * 0.55), clamp(1.6 - q[2] / 1200));
        ctx.restore();
      });
    } else if (sh === 2) {
      pen(C.gold, 0.5, 1); lineP(40, 600, 1880, 600, 1, false);
      for (let k = 5; k >= 0; k--) {
        const s = 0.09 + k * 0.035, y = 612 + k * k * 4.5, n = Math.ceil(1840 / (700 * s));
        for (let i = 0; i < n; i++) libertyShip(80 + (i + 0.5) * (1840 / n) + ((k % 2) * 40), y, s, seg(lt, 0.1 + k * 0.05, 0.6 + k * 0.05), 0.45 + k * 0.06);
      }
      pen(C.gold, 0.3, 1);
      for (let k = 0; k < 5; k++) polyP(sample(u => [lerp(40, 1880, u), 860 + k * 14 + Math.sin(u * 40 + t * 2 + k) * 2.5], 80), 1, false, false);
      libertyShip(960, 850, 1.0, seg(lt, 0, 0.9), 1);
    } else {
      light(() => glowDisc(960, 640, 900, C.red, 0.16));
      [-0.42, -0.18, 0.18, 0.42].forEach((o, i) => searchlight(960 + o * 1500, 990, -Math.PI / 2 - o * 0.9 + Math.sin(t * 1.1 + i) * 0.05, 1300, 0.03, 0.2, i % 3 ? C.bright : C.red));
      embers(t, 960, 760, 1600, 300, { rate: 40, life: 2.5, rise: 120, rgb: C.ember, seed: 77 });
    }
  },
  hud(t) {
    const sh = arsShot(t), lt = t - sh * bt(4);
    if (sh < 3) {
      title('WE BUILT THE ARSENAL.', 960, 186, t, 0, { size: 62, track: 12 });
      txt('THE ARSENAL OF DEMOCRACY · 1941 — 1945', 960, 248, { size: 14, track: 6, rgb: C.red, a: seg(t, 0.3, 0.9) });
    }
    if (sh === 0) txt('WILLOW RUN · ONE B-24 BOMBER OFF THE LINE EVERY HOUR', 960, 880, { size: 15, track: 3, a: seg(lt, 0.4, 0.9) });
    if (sh === 1 || sh === 2) {
      const [n, l] = sh === 1 ? [296000, 'MILITARY AIRCRAFT · 1940–1945'] : [2710, 'LIBERTY SHIPS · THE FASTEST BUILT IN UNDER FIVE DAYS'];
      txt(fmt(seg(lt, 0, 1.6, E.out) * n), 960, sh === 1 ? 860 : 452, { size: 66, font: F.display, weight: 700, rgb: C.red, glow: 18 });
      txt(l, 960, sh === 1 ? 914 : 506, { size: 15, track: 4 });
    }
    if (sh === 3) {
      title('THE ARSENAL', 960, 470, t, bt(12), { size: 96, track: 18, glow: 34 });
      title('OF DEMOCRACY', 960, 580, t, bt(12) + 0.08, { size: 96, track: 18, glow: 34 });
      txt('296,000 AIRCRAFT · 2,710 LIBERTY SHIPS · 1941 — 1945', 960, 680, { size: 15, track: 5, rgb: C.red, a: seg(lt, 0.3, 0.8) });
    }
  },
};

// ===========================================================================
//  IX · PROSPERITY — the interstates light up a continent at night.
// ===========================================================================
const INCOME = [[1947, 30], [1950, 31], [1955, 36.5], [1960, 41], [1965, 47], [1970, 55], [1973, 58]];
function prosCam(t, d) {
  const yaw = lerp(-0.14, 0.1, seg(t, 0, d, E.inOut)), el = 0.98, dist = 900, tg = [150, 0, -10];
  return cam3([tg[0] + Math.sin(yaw) * dist * Math.cos(el), dist * Math.sin(el), tg[2] - Math.cos(yaw) * dist * Math.cos(el)], tg, 44);
}
SCN.prosperity = {
  world(t, d) {
    const P = prosCam(t, d);
    map3(P, t, 0.1 * seg(t, 0, 1), seg(t, 0, 1.2));
    INTERSTATES.forEach((route, i) => {
      const pts = route.map(([lo, la]) => P(mapPt(lo, la))).filter(Boolean).map(q => [q[0], q[1]]);
      const q = seg(t, 0.5 + i * 0.16, 2.3 + i * 0.16, E.inOut);
      pen(C.bright, 1, 2.2, 10);
      const tip = polyP(pts, q, false, false);
      noGlow();
      if (tip && q < 1) light(() => glowDisc(tip[0], tip[1], 30, C.white, 0.6));
      if (q >= 1) {                                     // traffic: pulses of light along every route
        const L = pts.length - 1;
        for (let k = 0; k < 3; k++) {
          const u = ((t * 0.22 + k / 3 + i * 0.13) % 1) * L, j = Math.min(L - 1, Math.floor(u)), f = u - j;
          dot(lerp(pts[j][0], pts[j + 1][0], f), lerp(pts[j][1], pts[j + 1][1], f), 2.4, C.white, 0.9, 10);
        }
      }
    });
    Object.values(CITY).forEach(([lo, la], i) => {
      const q = P(mapPt(lo, la));
      if (!q) return;
      const a = seg(t, 1.8 + (i % 10) * 0.12, 2.6 + (i % 10) * 0.12);
      dot(q[0], q[1], 2.6, C.bright, a);
      light(() => glowDisc(q[0], q[1], 22, C.bright, 0.25 * a));
    });
  },
  hud(t) {
    const mi = seg(t, 0.5, 5.6, E.inOut);
    txt(fmt(mi * 41000), 1620, 330, { size: 58, font: F.display, weight: 600, rgb: C.bright, glow: 12, a: seg(t, 0.5, 1.1) });
    txt('MILES OF INTERSTATE · AUTHORIZED 1956', 1620, 380, { size: 13, track: 2, a: seg(t, 0.7, 1.3) });
    const c = chart({ x: 1470, y: 500, w: 300, h: 170, p: seg(t, 1.6, 6.5, E.inOut), data: INCOME, xr: [1947, 1973], yr: [20, 60],
      xticks: [[1947, '1947'], [1960, '1960'], [1973, '1973']], yticks: [[20, ''], [40, ''], [60, '']], title: 'REAL MEDIAN FAMILY INCOME' });
    txt(`×${(c.val / 30).toFixed(2)}`, c.tip[0] - 12, c.tip[1] - 20, { size: 16, align: 'right', rgb: C.bright, a: seg(t, 2.2, 2.6) });
    txt('LIFE EXPECTANCY 65.9 → 70.8 · 1945–1970', 1620, 745, { size: 13, track: 1.5, a: seg(t, 4.2, 5.0) });
    title('PROSPERITY, AT SCALE.', 960, 186, t, bt(8), { size: 62, track: 12 });
  },
};

// ===========================================================================
//  X · COSMOS — countdown on the beat, liftoff on the boom, then Earthrise.
// ===========================================================================
const LIFT0 = bt(8), EARTH0 = bt(16);
const cosLift = t => Math.pow(clamp((t - LIFT0) / (EARTH0 - LIFT0)), 2.2) * 1750;
/** A rocket flame: hot core trapezoid, glow and flickering streaks. */
function flameCore(x, y, len, wid, a, t) {
  if (a <= 0) return;
  const g = ctx.createLinearGradient(x, y, x, y + len);
  g.addColorStop(0, col(C.white, 0.95 * a)); g.addColorStop(0.25, col(C.bright, 0.6 * a)); g.addColorStop(1, col(C.gold, 0));
  light(() => {
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - wid * 0.5, y); ctx.lineTo(x + wid * 0.5, y); ctx.lineTo(x + wid * 1.25, y + len); ctx.lineTo(x - wid * 1.25, y + len);
    ctx.closePath(); ctx.fill();
    glowDisc(x, y + 24, wid * 2.4, C.bright, 0.5 * a);
  });
  pen(C.white, 0.8 * a, 1.5, 16);
  for (let k = 0; k < 9; k++) {
    const xx = x + (k - 4) * wid * 0.11, L = len * (0.5 + 0.4 * Math.abs(Math.sin(t * 47 + k * 1.9)));
    lineP(xx, y, x + (xx - x) * 2.6, y + L, 1, false);
  }
  noGlow();
}
function cosLaunch(t) {
  const by = 900, ry = by - cosLift(t), full = seg(t, LIFT0, LIFT0 + 0.3), ign = seg(t, bt(7), LIFT0, E.in);
  const sl = (1 - seg(t, LIFT0 + 0.5, LIFT0 + 2)) * seg(t, 0.3, 1.2);
  [[-0.7, 0], [-0.35, 1], [0.35, 2], [0.7, 3]].forEach(([o, i]) =>
    searchlight(960 + o * 720, by, -Math.PI / 2 + o * 0.38 + Math.sin(t * 0.5 + i) * 0.05, 1350, 0.04, 0.16 * sl));
  pen(C.gold, 0.8, 1.4);
  lineP(260, by, 1660, by, seg(t, 0, 0.8), false);
  const tx = 770;                                   // launch umbilical tower and its swing arms
  pen(C.gold, 0.65, 1.3);
  lineP(tx, by, tx, by - 640, seg(t, 0, 1.2), false);
  lineP(tx - 44, by, tx - 44, by - 640, seg(t, 0, 1.2), false);
  pen(C.gold, 0.3, 1);
  for (let k = 0; k < 15; k++) lineP(tx - 44, by - k * 42.6, tx, by - (k + 1) * 42.6, seg(t, 0.3 + k * 0.04, 0.8 + k * 0.04), false);
  const arm = seg(t, bt(7), LIFT0 + 0.35);
  pen(C.gold, 0.75, 1.2);
  [170, 320, 470, 590].forEach((h, k) => { const a = arm * (0.9 + k * 0.12); lineP(tx, by - h, tx + Math.cos(a) * 140, by - h - Math.sin(a) * 140, seg(t, 0.8, 1.6), false); });
  // Exhaust: particles born at the nozzle wherever the rocket was at their birth
  if (t > bt(7)) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    stream(t, 170, 1.9, 91, (i, age, u, r, tb) => {
      const ny = by - cosLift(tb), vx = (r() - 0.5) * 130, vy = 420 + r() * 260, x0 = 960 + (r() - 0.5) * 50;
      let px = x0 + vx * age, py = ny + vy * age * (1 - 0.22 * age);
      if (py > by) { const over = py - by; py = by - over * 0.16; px += Math.sign(vx || 1) * over * 1.7; }
      const s = 4 + age * 34 * (0.6 + r()), al = (1 - u) * (age < 0.12 ? 0.55 : 0.15) * (tb < LIFT0 ? 0.55 : 1);
      ctx.fillStyle = col(age < 0.12 ? C.white : r() < 0.5 ? C.bright : C.gold, al);
      ctx.beginPath(); ctx.arc(px, py, s, 0, TAU); ctx.fill();
    }, bt(7));
    stream(t, 24, 3.4, 92, (i, age, u, r) => {        // the ground cloud rolls out both ways
      const sd = r() < 0.5 ? -1 : 1, v = 220 + r() * 340, rr = 18 + age * (60 + r() * 45);
      billow(960 + sd * (40 + v * age * (1 - age * 0.14)), by - rr * 0.3 - age * (10 + r() * 34), rr, (1 - u) * Math.min(1, age * 5), C.bright, i);
    }, LIFT0 - 0.3, LIFT0 + 3.2);
    ctx.restore();
  }
  saturnV(960, ry, 0.95, seg(t, 0.05, 2.6, E.inOut), seg(t, 1.0, 2.6) * (1 - seg(t, bt(6), bt(7))));
  if (ign > 0) {
    const fl = 0.85 + 0.15 * Math.sin(t * 31);
    flameCore(960, ry + 2, (90 + 160 * ign + 300 * full) * fl, 60, Math.max(ign * 0.6, full), t);
    flare(960, ry + 30, 0.8 + full * 0.8, Math.max(ign * 0.5, full));
  }
}
function cosEarthrise(u, t) {
  const mx = 960, my = 2500, mr = 1640, ex = 1230, ey = lerp(1010, 540, seg(u, 0, 3.2, E.out));
  light(() => glowDisc(250, 215, 320, C.bright, 0.12));
  flare(250, 215, 0.6, 0.5 * seg(u, 0, 1));
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(mx, my, mr, 0, TAU, true); ctx.clip('evenodd');
  light(() => glowDisc(ex, ey, 230, C.bright, 0.16));
  globe(ex, ey, 120, 1, t);
  ctx.restore();
  ctx.fillStyle = col(C.ink, 0.92 * seg(u, 0, 0.5));
  ctx.beginPath(); ctx.arc(mx, my, mr, 0, TAU); ctx.fill();
  pen(C.bright, 1, 2.2, 12);
  arcP(mx, my, mr, Math.PI * 1.25, Math.PI * 1.75, seg(u, 0, 0.9));
  noGlow();
  const r = rng(11);
  pen(C.gold, 0.4, 1);
  for (let k = 0; k < 16; k++) {
    const x = 160 + r() * 1600, depth = r(), yy = my - Math.sqrt(mr * mr - Math.pow(x - mx, 2)) + 20 + depth * 110;
    const rx = 18 + r() * 50, ry = (6 + r() * 14) * (0.4 + depth);
    if (yy < 965) ellipseP(x, yy, rx, ry, 0, 0, TAU, seg(u, 0.2 + k * 0.03, 1.2 + k * 0.03));
  }
  const lmy = my - Math.sqrt(mr * mr - Math.pow(620 - mx, 2)) + 40;
  lunarModule(620, lmy, 1.3, seg(u, 0.5, 1.8));
  annot('EAGLE · TRANQUILITY BASE', 620, lmy - 110, 470, lmy - 200, seg(u, 1.4, 2.0), 'right');
}
SCN.cosmos = {
  cam(t, d) {
    if (t >= EARTH0) return [960, 540, lerp(1.0, 1.05, (t - EARTH0) / (d - EARTH0))];
    const ry = 900 - cosLift(t), f = seg(t, LIFT0 + 0.35, EARTH0, E.inOut);
    return [960, lerp(560, ry - 270, f), lerp(1.03, 0.86, seg(t, LIFT0, EARTH0))];
  },
  world(t) { if (t < EARTH0) cosLaunch(t); else cosEarthrise(t - EARTH0, t); },
  hud(t) {
    [['4', 4], ['3', 5], ['2', 6], ['1', 7]].forEach(([n, b]) =>
      title(n, 1610, 540, t, bt(b), { size: 130, track: 0, drift: 0, out: bt(b + 1) - 0.09, outDur: 0.08, from: 1.25, dur: 0.18, sheen: 0, hotDur: 0.3 }));
    txt('T −', 1610, 430, { size: 16, track: 6, a: seg(t, bt(4), bt(4) + 0.2) * (1 - seg(t, LIFT0 - 0.1, LIFT0)) });
    title('LIFTOFF', 1610, 540, t, LIFT0, { size: 64, track: 14, out: EARTH0 - 0.7 });
    const ca = seg(t, 0.8, 1.4) * (1 - seg(t, EARTH0 - 0.6, EARTH0 - 0.1));
    txt('APOLLO 11 · SATURN V', 1760, 896, { size: 14, align: 'right', track: 4, rgb: C.bright, a: ca });
    txt('KENNEDY SPACE CENTER · JULY 16, 1969 · 09:32 EDT', 1760, 926, { size: 13, align: 'right', track: 2, a: ca * 0.85 });
    kinetic('WE LEFT THE EARTH.', 960, 186, t, EARTH0 + 0.35, { size: 64, track: 13, stagger: 0.045, dur: 0.95, glow: 26 });
    txt('JULY 20, 1969 · 20:17 UTC · TRANQUILITY BASE', 960, 250, { size: 14, track: 5, a: seg(t, EARTH0 + 1.2, EARTH0 + 1.9) });
  },
};

// ===========================================================================
//  XI · SILICON — an infinite zoom: chip → core → standard cells → one transistor.
// ===========================================================================
const MOORE = [[1971, 2300], [1978, 29000], [1985, 275000], [1993, 3.1e6], [2000, 4.2e7], [2006, 2.9e8], [2012, 1.4e9], [2017, 1.9e10], [2022, 1.14e11], [2024, 2.08e11]];
const mooreAt = y => {
  for (let i = 1; i < MOORE.length; i++) if (y <= MOORE[i][0]) {
    const [a, va] = MOORE[i - 1], [b, vb] = MOORE[i];
    return Math.pow(10, lerp(Math.log10(va), Math.log10(vb), (y - a) / (b - a)));
  }
  return MOORE[MOORE.length - 1][1];
};
const SI = { cx: 960, cy: 560, S: 440 };
SI.D = SI.S * 0.78;
SI.core = [SI.cx - SI.D / 2 + 0.1 * SI.D, SI.cy - SI.D / 2 + 0.1 * SI.D];
SI.cs = 0.27 * SI.D;
// Standard-cell rows inside core 0, in core-normalized units (0..1).
const CELLROWS = (() => {
  const r = rng(1958), rows = [];
  for (let k = 0; k < 10; k++) {
    const cells = [];
    let u = 0.02;
    while (u < 0.96) { const w = 0.04 + r() * 0.08; cells.push([u, Math.min(w, 0.98 - u), 2 + Math.floor(r() * 3)]); u += w + 0.006; }
    rows.push(cells);
  }
  const routes = Array.from({ length: 16 }, () => { const a = Math.floor(r() * 9); return [0.03 + r() * 0.94, a, a + 1 + Math.floor(r() * 4)]; });
  return { rows, routes };
})();
SI.cell = CELLROWS.rows[6].find(([u, w]) => u <= 0.6 && u + w >= 0.6) || CELLROWS.rows[6][0];
const siW = (u, v) => [SI.core[0] + u * SI.cs, SI.core[1] + v * SI.cs];      // core-normalized → world
const SI_F1 = siW(0.5, 0.5), SI_F2 = siW(SI.cell[0] + SI.cell[1] / 2, 0.65);
const SI_Z = 75;                                         // final magnification
function siCam(t) {
  const z = Math.exp(Math.log(SI_Z) * E.sine(clamp((t - 0.9) / 6.45))), lz = Math.log(z);
  const w1 = E.sine(clamp(lz / Math.log(5))), w2 = E.sine(clamp((lz - Math.log(4)) / Math.log(11)));
  return { z, fx: lerp(lerp(SI.cx, SI_F1[0], w1), SI_F2[0], w2), fy: lerp(lerp(SI.cy, SI_F1[1], w1), SI_F2[1], w2) };
}
function siCore(a, t) {
  ctx.save(); ctx.globalAlpha *= a;
  pen(C.gold, 0.7, 1);
  CELLROWS.rows.forEach((cells, k) => {
    const v0 = k / 10;
    lineP(...siW(0, v0), ...siW(1, v0), 1, false);                       // power rails
    cells.forEach(([u, w, n], j) => {
      pen(k === 6 && j === CELLROWS.rows[6].indexOf(SI.cell) ? C.bright : C.gold, 0.75, 1);
      rectP(...siW(u, v0 + 0.012), w * SI.cs, 0.076 * SI.cs);
      pen(C.gold, 0.45, 1);
      for (let g = 1; g <= n; g++) lineP(...siW(u + (g * w) / (n + 1), v0 + 0.02), ...siW(u + (g * w) / (n + 1), v0 + 0.08), 1, false);
    });
  });
  pen(C.bright, 0.55, 1);
  CELLROWS.routes.forEach(([u, a0, a1], i) => {
    lineP(...siW(u, a0 / 10 + 0.05), ...siW(u, a1 / 10 + 0.05), 1, false);
    const k = (t * 0.5 + i * 0.17) % 1, [x, y] = siW(u, lerp(a0, a1, k) / 10 + 0.05);
    dot(x, y, 2.4 * LWK, C.white, 0.9);
  });
  ctx.restore();
}
// The last level: one FinFET, centred on SI_F2 — four fins, three gates
// wrapping over them, electrons streaming source → drain.
const FIN = { hw: 7.0, hh: 3.5, fins: [-0.6, -0.2, 0.2, 0.6], gates: [-0.5, 0, 0.5], conts: [-0.75, -0.25, 0.25, 0.75] };
const finW = (u, v) => [SI_F2[0] + u * FIN.hw, SI_F2[1] + v * FIN.hh];
function siTransistor(a, t) {
  ctx.save(); ctx.globalAlpha *= a;
  const fth = 0.09, gw = 0.075;
  // Substrate lattice
  pen(C.gold, 0.12, 1);
  ctx.beginPath();
  for (let u = -1; u <= 1.001; u += 0.05) { const [x0, y0] = finW(u, -1), [, y1] = finW(u, 1); ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
  for (let v = -1; v <= 1.001; v += 0.1) { const [x0, y0] = finW(-1, v), [x1] = finW(1, v); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
  ctx.stroke();
  // Fins: raised silicon ridges
  FIN.fins.forEach(v => {
    const [x0, y0] = finW(-0.96, v - fth), [x1, y1] = finW(0.96, v + fth);
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, col(C.bright, 0.32)); g.addColorStop(1, col(C.gold, 0.06));
    ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    pen(C.bright, 0.9, 1.4, 8); rectP(x0, y0, x1 - x0, y1 - y0);
  });
  // Source / drain contacts
  pen(C.gold, 0.8, 1.1);
  FIN.conts.forEach(u => { const [x0, y0] = finW(u - 0.05, -0.85), [x1, y1] = finW(u + 0.05, 0.85); rectP(x0, y0, x1 - x0, y1 - y0); hatch(x0, y0, x1 - x0, y1 - y0, 6 * LWK, 1, 0.3); });
  // Gates wrap over the fins (a brighter band where they cross = the channel)
  FIN.gates.forEach((u, i) => {
    const [x0, y0] = finW(u - gw, -0.95), [x1, y1] = finW(u + gw, 0.95);
    ctx.fillStyle = col(C.bright, 0.16); ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    pen(C.bright, 1, 1.8, 12); rectP(x0, y0, x1 - x0, y1 - y0);
    const on = 0.55 + 0.45 * Math.sin(t * 5 + i * 2.1);
    FIN.fins.forEach(v => {
      const [cx0, cy0] = finW(u - gw, v - fth - 0.04), [cx1, cy1] = finW(u + gw, v + fth + 0.04);
      pen(C.white, 0.8 * on, 1.6, 14); rectP(cx0, cy0, cx1 - cx0, cy1 - cy0);
    });
    light(() => glowDisc(...finW(u, 0), FIN.hh * 0.9, C.bright, 0.16 * on));
  });
  noGlow();
  // Electrons: sand, thinking
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  FIN.fins.forEach((v, k) => {
    for (let e = 0; e < 9; e++) {
      const u = -0.94 + (((t * 0.28 + e / 9 + k * 0.13) % 1) * 1.88), [x, y] = finW(u, v), [xt] = finW(u - 0.06, v);
      ctx.strokeStyle = col(C.white, 0.5); ctx.lineWidth = 2.4 * LWK;
      ctx.beginPath(); ctx.moveTo(xt, y); ctx.lineTo(x, y); ctx.stroke();
      dot(x, y, 3.4 * LWK, C.white, 0.95, 14);
    }
  });
  ctx.restore();
  ctx.restore();
}
SCN.silicon = {
  world(t) {
    const { z, fx, fy } = siCam(t);
    ctx.save();
    ctx.translate(CX, CY); ctx.scale(z, z); ctx.translate(-fx, -fy);
    LWK = 1 / z;
    const a0 = 1 - seg(z, 7, 16, E.linear);
    if (a0 > 0) { ctx.save(); ctx.globalAlpha *= a0; chip(SI.cx, SI.cy, SI.S, seg(t, 0.05, 1.25, E.inOut), t); ctx.restore(); }
    const a1 = seg(z, 2.5, 6, E.linear) * (1 - seg(z, 28, 62, E.linear));
    if (a1 > 0) siCore(a1, t);
    const a2 = seg(z, 16, 46, E.linear);
    if (a2 > 0) siTransistor(a2, t);
    LWK = 1;
    ctx.restore();
  },
  hud(t) {
    const yf = seg(t, 0.8, 7.2, E.inOut), year = lerp(1971, 2024, yf);
    const { z, fx, fy } = siCam(t), S = (u, v) => { const [x, y] = finW(u, v); return [CX + (x - fx) * z, CY + (y - fy) * z]; };
    // Deep-zoom labels, pinned to the transistor
    const la = seg(z, 50, 70, E.linear);
    if (la > 0) {
      const lab = (l, u, v, dx, dy, al) => { const [x, y] = S(u, v); annot(l, x, y, x + dx, y + dy, la, al); };
      lab('GATE', 0, 0.95, 60, 44, 'left');
      lab('FIN · SILICON CHANNEL', 0.96, -0.6, 50, -50, 'left');
      lab('SOURCE', -0.75, -0.85, -50, -36, 'right');
      lab('DRAIN', 0.75, -0.85, 50, -36, 'left');
    }
    ctx.save(); ctx.globalAlpha *= seg(t, 0.6, 1.2);
    panel(84, 742, 418, 202);
    chart({ x: 140, y: 790, w: 330, h: 110, p: 0.2 + 0.8 * yf, log: true, data: MOORE, xr: [1971, 2024], yr: [1e3, 1e12],
      xticks: [[1971, '1971'], [2024, '2024']], yticks: [[1e3, '10³'], [1e12, '10¹²']], title: 'TRANSISTORS PER CHIP · LOG' });
    panel(1360, 836, 460, 112);
    ctx.restore();
    txt(fmt(mooreAt(year)), 1790, 878, { size: 46, font: F.display, weight: 600, align: 'right', rgb: C.bright, glow: 12, a: seg(t, 0.6, 1.2) });
    txt(`TRANSISTORS ON ONE CHIP · ${Math.round(year)}`, 1790, 926, { size: 14, align: 'right', track: 3, a: seg(t, 0.6, 1.2) });
    title('WE TAUGHT SAND TO THINK.', 960, 186, t, bt(8), { size: 62, track: 12 });
    txt('ONE TRANSISTOR · A FEW DOZEN ATOMS ACROSS', 960, 958, { size: 12, track: 3, rgb: C.bright, a: seg(z, 48, 64, E.linear) * 0.9 });
    txt('1947 TRANSISTOR · 1958 INTEGRATED CIRCUIT · 1971 MICROPROCESSOR', 960, 958, { size: 12, track: 2, a: seg(t, 2.2, 3.0) * 0.8 * (1 - seg(z, 30, 44, E.linear)) });
  },
};

// ===========================================================================
//  XII · ACCELERATED INNOVATION — the booster comes home; the arms close on the boom.
// ===========================================================================
const CT = { x: 1180, by: 930 };
const boostY = t => lerp(-1450, -490, seg(t, 0, bt(8), x => 1 - Math.pow(1 - x, 2.3)));
SCN.innovation = {
  cam: (t, d) => [1010, 560, lerp(1.0, 1.06, t / d)],
  world(t) {
    const H8 = bt(8), by = boostY(t), close = seg(t, H8 - 0.32, H8, E.inOut), flame = 1 - seg(t, H8 - 0.7, H8 - 0.15);
    light(() => { glowDisc(960, CT.by + 40, 1150, C.ember, 0.12); glowDisc(CT.x - 146, CT.by + by + 330, 260, C.bright, 0.22 * flame); });
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    stream(t, 130, 0.9, 121, (i, age, u, r, tb) => {
      const nx = CT.x - 146 + (r() - 0.5) * 30, ny = CT.by + boostY(tb) + 322;
      const px = nx + (r() - 0.5) * 140 * age, py = ny + (520 + r() * 300) * age;
      ctx.fillStyle = col(age < 0.08 ? C.white : r() < 0.5 ? C.bright : C.gold, (1 - u) * (age < 0.08 ? 0.6 : 0.18));
      ctx.beginPath(); ctx.arc(px, Math.min(py, CT.by), 3 + age * 30 * (0.6 + r()), 0, TAU); ctx.fill();
    }, -1, H8 - 0.25);
    ctx.restore();
    catchTower(CT.x, CT.by, 1.0, seg(t, 0, 1.4, E.inOut), by, close, flame, t);
    if (flame > 0) flare(CT.x - 146, CT.by + by + 330, 0.9, flame);
    sparks(t, [CT.x - 146, CT.by - 470], { rate: 160, life: 1.3, speed: 260, g: 700, spread: Math.PI * 1.2, dir: Math.PI / 2, t0: H8, t1: H8 + 1.4, seed: 123, size: 1.5 });
    shock(CT.x - 146, CT.by - 470, (t - H8) / 1.1, 700, 0.8);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    stream(t, 14, 3.2, 124, (i, age, u, r) => {
      const rr = 20 + age * (40 + r() * 30);
      billow(CT.x - 146 + (r() - 0.5) * 330 + (r() - 0.5) * age * 170, CT.by - rr * 0.3 - age * (20 + r() * 30), rr, 0.85 * (1 - u) * Math.min(1, age * 4), C.gold, i);
    }, H8 - 2.6, 9);
    ctx.restore();
  },
  hud(t) {
    const H8 = bt(8), v = Math.max(0, 1 - seg(t, 0, H8, x => 1 - Math.pow(1 - x, 2.3))) * 1250;
    txt(`${fmt(v)} KM/H`, 150, 610, { size: 48, font: F.display, weight: 600, align: 'left', rgb: C.bright, glow: 12, a: seg(t, 0.4, 1.0) });
    txt('DESCENT VELOCITY', 152, 660, { size: 14, align: 'left', track: 3, a: seg(t, 0.4, 1.0) });
    txt('OCTOBER 13, 2024 · STARBASE, TEXAS', 152, 708, { size: 14, align: 'left', track: 3, a: seg(t, 0.8, 1.4) * 0.85 });
    txt('A 71-METRE BOOSTER, CAUGHT BY ITS OWN LAUNCH TOWER', 152, 738, { size: 14, align: 'left', track: 1.5, a: seg(t, H8 + 0.4, H8 + 1.0), rgb: C.bright });
    title('WE CAUGHT THE ROCKET.', 960, 186, t, H8, { size: 62, track: 12 });
  },
};

// ===========================================================================
//  XIII · FRONTIER — three statements, three booms: energy, worlds, minds.
// ===========================================================================
const ENERGY = [[1950, 330], [1960, 750], [1970, 1530], [1980, 2290], [1990, 3040], [2000, 3800], [2010, 4120], [2020, 4010], [2025, 4400],
  [2035, 6500], [2045, 9500], [2055, 13500], [2065, 18500], [2076, 25000]];
const NODES = (() => {
  const r = rng(2026);
  return Array.from({ length: 150 }, () => {
    const u = r() * 2 - 1, th = r() * TAU, rad = 270 * Math.cbrt(0.2 + 0.8 * r()), s = Math.sqrt(1 - u * u);
    return [s * Math.cos(th) * rad, u * rad, s * Math.sin(th) * rad, r()];
  });
})();
const EDGES = (() => {
  const e = [];
  for (let i = 0; i < NODES.length; i++) for (let j = i + 1; j < NODES.length; j++) {
    const [a, b] = [NODES[i], NODES[j]];
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 92) e.push([i, j]);
  }
  return e;
})();
function frEnergy(lt, t) {
  light(() => glowDisc(600, 560, 420, C.bright, 0.12 * seg(lt, 0.8, 1.8)));
  tokamak(600, 560, 230, 78, seg(lt, 0, 1.7, E.inOut), t, t * 0.25, 0.42);
  embers(t, 600, 560, 520, 200, { rate: 20, life: 2.5, rise: 50, a: 0.7, seed: 131 });
}
function frWorlds(lt, t) {
  const sx = 520, sy = 560;
  light(() => { glowDisc(sx, sy, 260, C.bright, 0.35); glowDisc(sx, sy, 40, C.white, 0.8); });
  pen(C.gold, 0.45, 1);
  ellipseP(sx, sy, 220, 92, 0, 0, TAU, seg(lt, 0, 0.8));
  ellipseP(sx, sy, 360, 150, 0, 0, TAU, seg(lt, 0.1, 0.9));
  const ea = -2.3 + lt * 0.35, ma = 0.98 - (3.4 - lt) * 0.186;   // Mars arrives where the transfer ends
  const E1 = [sx + Math.cos(ea) * 220, sy + Math.sin(ea) * 92], M1 = [sx + Math.cos(ma) * 360, sy + Math.sin(ma) * 150];
  globe(E1[0], E1[1], 20, seg(lt, 0.2, 1.0), t, false);
  pen(C.red, 1, 1.8, 12); circleP(M1[0], M1[1], 14, seg(lt, 0.3, 1.0)); noGlow();
  txt('EARTH', E1[0], E1[1] + 36, { size: 12, track: 3, a: seg(lt, 0.6, 1.1) });
  txt('MARS', M1[0], M1[1] + 30, { size: 12, track: 3, rgb: C.red, a: seg(lt, 0.6, 1.1) });
  const a0 = -2.3 + 0.35 * 0.4, ell = th => { const k = E.sine(th / Math.PI); return [sx + Math.cos(a0 + th) * lerp(220, 360, k), sy + Math.sin(a0 + th) * lerp(92, 150, k)]; };
  pen(C.bright, 0.9, 1.6, 8);
  ctx.setLineDash([6, 7]);
  const tr = seg(lt, 0.4, 3.4, E.inOut), tip = polyP(sample(u => ell(u * Math.PI), 60), tr, false, false);
  ctx.setLineDash([]);
  if (tip && tr > 0) { dot(tip[0], tip[1], 4.5, C.white, 1, 18); light(() => glowDisc(tip[0], tip[1], 30, C.white, 0.5)); }
  txt('TRANSFER ORBIT · ~259 DAYS', sx, sy + 190, { size: 13, track: 3, a: seg(lt, 0.8, 1.5) });
  light(() => glowDisc(1460, 560, 360, C.red, 0.13 * seg(lt, 0.3, 1.3)));
  planet(1460, 560, 240, seg(lt, 0.1, 1.4, E.out), t, C.red, 0.18, 0.3);
  const shx = 1070 + lt * 14, shy = 300 + lt * 9;
  pen(C.bright, 0.35 * seg(lt, 1.0, 1.6), 1);
  ctx.setLineDash([3, 9]); lineP(shx + 60, shy + 40, 1290, 440, seg(lt, 1.0, 2.2), false); ctx.setLineDash([]);
  starship(shx, shy, 1.25, 2.15, seg(lt, 0.8, 1.4), seg(lt, 0.8, 1.4));
}
function frMinds(lt, t) {
  const grow = seg(lt, 0, 1.6, E.out), rot = t * 0.33, cr = Math.cos(rot), sr = Math.sin(rot), tl = 0.38;
  const P = cam3([0, 28, -lerp(1000, 640, seg(lt, 0, 3.75, E.inOut))], [0, 28, 0], 50);
  const pts = NODES.map(([x, y, z]) => {
    const X = x * cr - z * sr, Z = x * sr + z * cr;
    return P([X * grow, (y * Math.cos(tl) - Z * Math.sin(tl)) * grow, (y * Math.sin(tl) + Z * Math.cos(tl)) * grow]);
  });
  light(() => { glowDisc(CX, CY, 520 * grow, C.bright, 0.14); glowDisc(CX, CY, 120, C.white, 0.35 * grow); });
  [[0.42, 0, 560], [0.24, 560, 740], [0.12, 740, 1e9]].forEach(([a, z0, z1]) => {
    pen(C.gold, a * grow, 1);
    ctx.beginPath();
    EDGES.forEach(([i, j]) => {
      const p = pts[i], q = pts[j];
      if (!p || !q) return;
      const z = (p[2] + q[2]) / 2;
      if (z < z0 || z >= z1) return;
      ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
    });
    ctx.stroke();
  });
  EDGES.forEach(([i, j], k) => {
    if (k % 5) return;
    const p = pts[i], q = pts[j];
    if (!p || !q) return;
    const u = (t * 0.9 + NODES[i][3]) % 1;
    dot(lerp(p[0], q[0], u), lerp(p[1], q[1], u), 2, C.white, 0.9 * grow);
  });
  pts.forEach((p, i) => { if (p) dot(p[0], p[1], Math.max(1.2, 1100 / p[2] * 2.2), C.bright, grow * (0.55 + 0.45 * Math.sin(t * 3 + NODES[i][3] * 20)), 8); });
}
SCN.frontier = {
  cam(t) { const k = Math.min(2, Math.floor(t / bt(8))), lt = t - k * bt(8); return [960, 540, lerp(1.0, 1.07, lt / bt(8))]; },
  world(t) {
    const k = Math.min(2, Math.floor(t / bt(8))), lt = t - k * bt(8);
    [frEnergy, frWorlds, frMinds][k](lt, t);
  },
  hud(t) {
    const k = Math.min(2, Math.floor(t / bt(8))), lt = t - k * bt(8);
    if (k === 0) {
      const c = chart({ x: 1070, y: 340, w: 660, h: 370, p: seg(lt, 0.2, 3.5, E.inOut), dashFrom: 2025, data: ENERGY, xr: [1950, 2076], yr: [0, 26000],
        xticks: [[1950, '1950'], [2000, '2000'], [2025, 'NOW'], [2076, '2076']], yticks: [[0, '0'], [10000, '10k'], [20000, '20k']],
        title: 'U.S. ELECTRICITY · TWh / YEAR · HISTORY & AMBITION' });
      txt('PROJECTED', c.X(2030), c.Y(14500), { size: 12, track: 3, a: 0.8 * seg(c.xval, 2030, 2040, E.linear) });
      const K = (Math.log10(lerp(1.9e13, 1e14, seg(lt, 0.8, 3.6, E.inOut))) - 6) / 10;
      txt(`K = ${K.toFixed(3)}`, 1730, 810, { size: 40, font: F.display, weight: 600, align: 'right', rgb: C.bright, glow: 12, a: seg(lt, 0.5, 1.0) });
      txt('CIVILIZATION ON THE KARDASHEV SCALE', 1730, 856, { size: 13, align: 'right', track: 2, a: seg(lt, 0.5, 1.0) });
      txt('FUSION · FISSION · SOLAR · STORAGE', 600, 820, { size: 13, track: 4, a: seg(lt, 1.0, 1.6) });
      title('ABUNDANT ENERGY.', 960, 186, t, 0, { size: 64, track: 12 });
    } else if (k === 1) {
      title('NEW WORLDS.', 960, 186, t, bt(8), { size: 64, track: 14 });
      txt('EARTH → MARS · THE NEXT FRONTIER', 1460, 860, { size: 13, track: 4, rgb: C.red, a: seg(lt, 1.0, 1.6) });
    } else {
      const g = ctx.createLinearGradient(0, AY0, 0, 330);
      g.addColorStop(0, col(C.ink, 0.8)); g.addColorStop(1, col(C.ink, 0));
      ctx.fillStyle = g; ctx.fillRect(0, AY0, W, 330 - AY0);
      title('MINDS, AUGMENTED.', 960, 186, t, bt(16), { size: 64, track: 12, rgb: C.white, glow: 34 });
      txt('AI · GENOMICS · DISCOVERY AT MACHINE SPEED', 960, 930, { size: 13, track: 4, a: seg(lt, 0.8, 1.4) });
    }
  },
};

// ===========================================================================
//  XIV · TWO HUNDRED FIFTY YEARS — a beat-cut rewind to 1776, then the ring of stars.
// ===========================================================================
const MEM = [
  ['2024', p => catchTower(1080, 905, 0.85, p, -490, 1, 0, 0)],
  ['1971', (p, t) => chip(960, 545, 400, p, t)],
  ['1969', p => saturnV(960, 905, 0.9, p)],
  ['1903', (p, t) => flyer(960, 545, 1.35, p, t)],
  ['1883', (p, t) => bridge(960, 600, 0.85, p, t)],
  ['1830', (p, t) => locomotive(960, 700, 2.1, p, t)],
  ['1800', p => capitol(960, 895, 0.8, p)],
  ['1776', p => declaration(680, 150, 560, 760, { frame: p, head: p, lines: p, sig: p })],
];
SCN.memory = {
  cam(t) {
    if (t < bt(8)) { const i = Math.floor(t / BEAT), lt = t - i * BEAT; return [960, 540, lerp(1.12, 1.0, E.out(clamp(lt / BEAT)))]; }
    return [960, 540, lerp(1.0, 1.03, (t - bt(8)) / bt(8))];
  },
  world(t) {
    if (t < bt(8)) {
      const i = Math.min(7, Math.floor(t / BEAT)), lt = t - i * BEAT;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const r = rng(1776);
      for (let k = 0; k < 90; k++) {                  // rewind: streaks rushing back to the centre
        const ang = r() * TAU, off = r(), sp = 0.8 + r() * 0.8, rr = 1150 * (1 - ((t * sp * 0.9 + off) % 1)), len = 90 + 140 * r();
        ctx.strokeStyle = col(C.bright, 0.16 * Math.min(1, rr / 300));
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(CX + Math.cos(ang) * rr, CY + Math.sin(ang) * rr); ctx.lineTo(CX + Math.cos(ang) * (rr + len), CY + Math.sin(ang) * (rr + len)); ctx.stroke();
      }
      ctx.restore();
      txt(MEM[i][0], 960, 560, { size: 330, font: F.display, weight: 600, rgb: C.gold, a: 0.11 * (1 - seg(lt, 0.25, BEAT)) });
      MEM[i][1](seg(lt, 0, 0.3, E.out), t);
    } else {
      const lt = t - bt(8);
      godRays(960, 440, { n: 30, len: 1200 * seg(lt, 0, 1.2, E.out), a: 0.08, rot: t * 0.04, seed: 141 });
      light(() => glowDisc(960, 440, 330, C.bright, 0.12 * seg(lt, 0, 0.6)));
      thirteen(960, 440, 280, 22, seg(lt, 0, 1.0, E.out));
      pen(C.gold, 0.35, 1);
      circleP(960, 440, 318, seg(lt, 0.3, 1.6, E.inOut), -Math.PI / 2);
      embers(t, 960, 640, 900, 300, { rate: 22, life: 3.5, rise: 70, a: 0.8, seed: 142 });
    }
  },
  hud(t) {
    if (t < bt(8)) {
      const i = Math.min(7, Math.floor(t / BEAT));
      txt(MEM[i][0], 960, 176, { size: 42, font: F.display, weight: 600, track: 10, rgb: C.bright, glow: 16 });
    } else {
      title('250', 960, 446, t, bt(8), { size: 200, track: 26, drift: 2, from: 1.3, dur: 0.6, hotDur: 1.1, glow: 36 });
      kinetic('YEARS', 960, 816, t, bt(9), { size: 58, track: 36, stagger: 0.07, dur: 0.9, glow: 22 });
      txt('1776 — 2026', 960, 884, { size: 18, track: 12, a: seg(t, bt(11), bt(12)) });
    }
  },
};

// ===========================================================================
//  FINAL CARD — the torch returns ablaze on the last boom.
// ===========================================================================
SCN.final = {
  cam: (t, d) => [960, 520, lerp(1.04, 1.12, E.sine(clamp(t / d)))],
  world(t, d) {
    const cx = 960, cy = 430, dim = 1 - 0.85 * seg(t, bt(16), d, E.inOut);
    godRays(cx, cy - 110, { n: 44, len: 1500, a: 0.13 * dim, rot: t * 0.04, seed: 91, width: 0.03 });
    godRays(cx, cy - 110, { n: 18, len: 1100, a: 0.08 * dim, rot: -t * 0.025, seed: 92, width: 0.07 });
    seal(cx, cy, 250, seg(t, 0, 1.2, E.out), t, 1.2 * dim);
    torch(cx, cy - 10, 1.0, 1, t, (1.15 + 0.1 * Math.sin(t * 2)) * dim);
    shock(cx, cy - 110, t / 1.6, 1600, 1.0);
    embers(t, cx, cy - 160, 320, 100, { rate: 45, life: 3.5, rise: 130, seed: 95, t0: -3, a: dim });
    sparks(t, [cx, cy - 120], { rate: 320, life: 1.5, speed: 620, g: 260, spread: TAU, t0: 0, t1: 0.12, seed: 96, size: 1.7 });
    flare(cx, cy - 105, 1.1, dim * (0.85 + 0.15 * Math.sin(t * 2.7)));
  },
  hud(t) {
    title(FINAL_WORD, 960, 820, t, 0, { size: 140, track: 40, drift: 5, from: 1.6, glow: 40, rgb: C.white, hotDur: 1.0 });
    kinetic('THE BEST IS STILL AHEAD.', 960, 912, t, bt(6), { size: 24, track: 12, weight: 500, stagger: 0.03, rgb: C.gold, glow: 10 });
  },
};
