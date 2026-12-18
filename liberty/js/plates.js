/* =============================================================================
 *  LIBERTY — EPIC CUT · plates.js
 *  Reusable drawings ("plates"). Each takes an anchor position, a scale and an
 *  assembly progress p = 0..1, so a plate can build itself in its own scene and
 *  reappear in the montage. Plates draw in whatever transform is current, so a
 *  scene's camera can push in on them.
 * ========================================================================== */
'use strict';

// Static randomness, computed once => deterministic frames.
const R = rng(1776);
const CHIP_TRACES = (() => {
  const out = [], r = rng(1971);
  for (let i = 0; i < 90; i++) {
    // Start on die perimeter, walk inward with Manhattan turns.
    const side = Math.floor(r() * 4), u = 0.06 + r() * 0.88;
    let x = [u, 1, u, 0][side], y = [0, u, 1, u][side];
    const pts = [[x, y]];
    let horiz = side % 2 === 1;
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const d = (0.08 + r() * 0.3) * (r() < 0.5 ? -1 : 1);
      if (horiz) x = clamp(x + (side === 1 ? -Math.abs(d) : side === 3 ? Math.abs(d) : d), 0.04, 0.96);
      else y = clamp(y + (side === 0 ? Math.abs(d) : side === 2 ? -Math.abs(d) : d), 0.04, 0.96);
      pts.push([x, y]);
      horiz = !horiz;
    }
    out.push({ pts, delay: r() });
  }
  return out;
})();
const RACK_LEDS = Array.from({ length: 400 }, () => ({ ph: R() * TAU, f: 1 + R() * 5 }));
const NEURAL = Array.from({ length: 46 }, () => ({ x: R(), y: R(), ph: R() * TAU }));

// ===========================================================================
//  PLATES — reusable drawings. (cx, cy) anchor, s = scale, p = assembly 0..1
// ===========================================================================

/** The torch of liberty. Anchor = centre of cup rim. t animates the flame. */
function torch(cx, cy, s, p, t, flame = 1) {
  const M = (x, y) => [cx + x * s, cy + y * s];
  const hw = y => 14 + ((230 - y) / 170) * 10;
  pen(C.gold, 1, 2.2, 8);
  polyP([M(-14, 230), M(14, 230), M(24, 60), M(-24, 60)], st(p, 0, 0.3), true);
  pen(C.gold, 0.8, 1.4);
  [200, 165, 120, 90].forEach((y, i) => lineP(...M(-hw(y), y), ...M(hw(y), y), st(p, 0.18 + i * 0.03, 0.3 + i * 0.03), false));
  circleP(...M(0, 244), 14 * s, st(p, 0.2, 0.32));
  pen(C.gold, 1, 2.2, 8);
  rectP(...M(-34, 40), 68 * s, 20 * s, st(p, 0.3, 0.42));
  polyP([M(-34, 40), M(34, 40), M(64, -20), M(-64, -20)], st(p, 0.38, 0.55), true);
  pen(C.gold, 0.7, 1.2);
  for (let f = -2; f <= 2; f++) lineP(...M(f * 13.6, 40), ...M(f * 25.6, -20), st(p, 0.45 + (f + 2) * 0.02, 0.6), false);
  pen(C.bright, 1, 2, 10);
  ellipseP(...M(0, -20), 64 * s, 12 * s, 0, 0, TAU, st(p, 0.5, 0.65));
  // Flame: three nested tongues, flickering.
  const g = st(p, 0.62, 1) * flame;
  if (g > 0) {
    const fl = ctx.createRadialGradient(...M(0, -70), 0, ...M(0, -70), 170 * s * g);
    fl.addColorStop(0, col(C.bright, 0.35 * g)); fl.addColorStop(1, col(C.bright, 0));
    ctx.fillStyle = fl; ctx.beginPath(); ctx.arc(...M(0, -70), 170 * s * g, 0, TAU); ctx.fill();
    [[54, 210], [36, 155], [20, 100]].forEach(([w0, h0], j) => {
      const w = w0 * (0.6 + 0.4 * g), h = h0 * g * (1 + 0.05 * Math.sin(t * 4.1 + j));
      const tx = Math.sin(t * 2.3 + j * 1.7) * 9 + Math.sin(t * 5.3 + j) * 4;
      const b = -22;
      const left = sample(u => bez([-w, b], [-w * 1.35, b - h * 0.45], [tx - w * 0.25, b - h * 0.8], [tx, b - h], u), 20);
      const right = sample(u => bez([tx, b - h], [tx + w * 0.25, b - h * 0.75], [w * 1.3, b - h * 0.42], [w, b], u), 20);
      pen(j === 2 ? C.white : C.bright, 1, j === 0 ? 2.4 : 1.8, 16);
      polyP(left.concat(right).map(([x, y]) => M(x, y)), st(g, j * 0.15, 1), false, false);
    });
  }
  noGlow();
}

/** Compass seal: rings, degree ticks, inscribed eight-point star, rotating rays. */
function seal(cx, cy, R0, p, t, rays = 1) {
  pen(C.gold, 0.9, 1.6, 6);
  circleP(cx, cy, R0, st(p, 0, 0.4));
  circleP(cx, cy, R0 + 22, st(p, 0.1, 0.5), Math.PI / 2);
  pen(C.gold, 0.45, 1);
  ctx.setLineDash([3, 7]); circleP(cx, cy, R0 - 26, st(p, 0.2, 0.6)); ctx.setLineDash([]);
  pen(C.gold, 0.8, 1.2);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU - Math.PI / 2, L = i % 6 === 0 ? 14 : 6;
    const q = st(p, 0.3 + (i / 72) * 0.3, 0.33 + (i / 72) * 0.3);
    if (q > 0) lineP(cx + Math.cos(a) * R0, cy + Math.sin(a) * R0, cx + Math.cos(a) * (R0 + L * q), cy + Math.sin(a) * (R0 + L * q), 1, false);
  }
  // Two interlocked squares
  pen(C.gold, 0.22, 1);
  for (let k = 0; k < 2; k++) {
    const pts = [0, 1, 2, 3].map(i => { const a = (i / 4) * TAU + (k * Math.PI) / 4 - Math.PI / 4; return [cx + Math.cos(a) * (R0 - 26), cy + Math.sin(a) * (R0 - 26)]; });
    polyP(pts, st(p, 0.5, 0.9), true, false);
  }
  // Rays of the rising sun
  if (rays > 0) {
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU + t * 0.04;
      const long = i % 3 === 0;
      const r1 = R0 + 34, r2 = R0 + (long ? 240 : 130) * rays;
      const g = ctx.createLinearGradient(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      g.addColorStop(0, col(C.gold, (long ? 0.55 : 0.3) * rays)); g.addColorStop(1, col(C.gold, 0));
      ctx.strokeStyle = g; ctx.lineWidth = long ? 1.6 : 1;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); ctx.stroke();
    }
  }
  noGlow();
}

/** Thirteen stars in a ring (the 1777 flag's circle). */
function thirteen(cx, cy, r, sr, p, rgb = C.bright) {
  pen(rgb, 1, 1.6, 10);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * TAU - Math.PI / 2;
    star(cx + Math.cos(a) * r, cy + Math.sin(a) * r, sr, st(p, i / 16, i / 16 + 0.25));
  }
  noGlow();
}

/** U.S. Capitol, front elevation. Anchor = ground centre. */
function capitol(cx, by, s, p) {
  const M = (x, y) => [cx + x * s, by + y * s];
  const L = (x1, y1, x2, y2, q) => lineP(...M(x1, y1), ...M(x2, y2), q, false);
  pen(C.gold, 0.9, 1.6);
  L(-580, 0, 580, 0, st(p, 0, 0.15));
  pen(C.gold, 1, 2, 6);
  polyP([M(-200, 0), M(-200, -150), M(200, -150), M(200, 0)], st(p, 0.04, 0.2), false);
  polyP([M(-500, 0), M(-500, -120), M(-200, -120)], st(p, 0.06, 0.2), false);
  polyP([M(500, 0), M(500, -120), M(200, -120)], st(p, 0.06, 0.2), false);
  // Wing pediments & columns
  pen(C.gold, 0.85, 1.4);
  [-1, 1].forEach(sd => {
    polyP([M(sd * 280, -120), M(sd * 350, -150), M(sd * 420, -120)], st(p, 0.15, 0.3), false);
    for (let i = 0; i <= 10; i++) L(sd * (240 + i * 22), -12, sd * (240 + i * 22), -108, st(p, 0.15 + i * 0.012, 0.3 + i * 0.012));
    L(sd * 230, -108, sd * 470, -108, st(p, 0.2, 0.32));
  });
  // Central portico
  for (let i = 0; i < 8; i++) L(-112 + i * 32, -10, -112 + i * 32, -128, st(p, 0.25 + i * 0.01, 0.38 + i * 0.01));
  L(-140, -132, 140, -132, st(p, 0.3, 0.4));
  pen(C.gold, 1, 2, 6);
  polyP([M(-150, -150), M(0, -196), M(150, -150)], st(p, 0.3, 0.45), false);
  pen(C.gold, 0.6, 1);
  for (let i = 0; i < 4; i++) L(-150 + i * 10, i * 8, 150 - i * 10, i * 8, st(p, 0.32, 0.45));
  // Attic behind the portico, then the drum (two tiers)
  pen(C.gold, 0.8, 1.4);
  polyP([M(-175, -150), M(-175, -205), M(175, -205), M(175, -150)], st(p, 0.36, 0.48), false);
  pen(C.gold, 1, 1.8, 6);
  rectP(...M(-155, -305), 310 * s, 100 * s, st(p, 0.4, 0.55));
  pen(C.gold, 0.8, 1.2);
  for (let i = 0; i <= 18; i++) L(-150 + i * (300 / 18), -210, -150 + i * (300 / 18), -296, st(p, 0.45 + i * 0.006, 0.56 + i * 0.006));
  L(-172, -305, 172, -305, st(p, 0.5, 0.58));
  pen(C.gold, 1, 1.8, 6);
  rectP(...M(-122, -365), 244 * s, 60 * s, st(p, 0.52, 0.64));
  pen(C.gold, 0.7, 1.1);
  for (let i = 0; i < 12; i++) rectP(...M(-112 + i * 19.5, -353), 9 * s, 34 * s, st(p, 0.55 + i * 0.005, 0.66));
  // Dome: outline, meridian ribs, latitude bands
  pen(C.bright, 1, 2.2, 12);
  ellipseP(...M(0, -365), 122 * s, 145 * s, 0, Math.PI, TAU, st(p, 0.62, 0.8));
  pen(C.gold, 0.75, 1.2);
  for (let k = 1; k <= 4; k++) {
    const rx = 122 * Math.cos((k * Math.PI) / 10) * s;
    ellipseP(...M(0, -365), rx, 145 * s, 0, Math.PI * 1.5, Math.PI, st(p, 0.68 + k * 0.02, 0.86));
    ellipseP(...M(0, -365), rx, 145 * s, 0, Math.PI * 1.5, TAU, st(p, 0.68 + k * 0.02, 0.86));
  }
  for (let k = 1; k <= 3; k++) {
    const yy = -365 - (k / 4) * 145, xx = 122 * Math.sqrt(1 - Math.pow(k / 4, 2));
    L(-xx, yy, xx, yy, st(p, 0.75 + k * 0.03, 0.9));
  }
  // Lantern & statue of Freedom
  pen(C.bright, 1, 1.6, 10);
  rectP(...M(-20, -565), 40 * s, 55 * s, st(p, 0.85, 0.93));
  ellipseP(...M(0, -565), 20 * s, 18 * s, 0, Math.PI, TAU, st(p, 0.9, 0.96));
  L(0, -583, 0, -617, st(p, 0.93, 1));
  if (p > 0.96) circleP(...M(0, -623), 5 * s, st(p, 0.96, 1));
  noGlow();
}

/** Checks & balances: three branches, mutual constraint arrows. */
function balances(cx, cy, R0, p, t) {
  const nodes = [-90, 30, 150].map(a => [cx + Math.cos(a * D2R) * R0, cy + Math.sin(a * D2R) * R0]);
  const labels = [['LEGISLATIVE', 'ART. I'], ['JUDICIAL', 'ART. III'], ['EXECUTIVE', 'ART. II']];
  pen(C.gold, 0.6, 1.2);
  for (let i = 0; i < 3; i++) {
    const A = nodes[i], B = nodes[(i + 1) % 3], d = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const ux = (B[0] - A[0]) / d, uy = (B[1] - A[1]) / d;
    lineP(A[0] + ux * 66, A[1] + uy * 66, B[0] - ux * 66, B[1] - uy * 66, st(p, i * 0.1, 0.4 + i * 0.1), false);
  }
  nodes.forEach(([x, y], i) => {
    pen(C.bright, 1, 1.8, 10);
    circleP(x, y, 60, st(p, 0.2 + i * 0.1, 0.5 + i * 0.1));
    txt(labels[i][0], x, y - 6, { size: 13, a: st(p, 0.4 + i * 0.1, 0.6 + i * 0.1), track: 1.5, rgb: C.bright });
    txt(labels[i][1], x, y + 14, { size: 11, a: st(p, 0.45 + i * 0.1, 0.65 + i * 0.1) * 0.7 });
  });
  // Pulses travelling both ways along each edge: power checking power.
  if (p >= 0.8) {
    const a = st(p, 0.8, 1);
    for (let i = 0; i < 3; i++) {
      const A = nodes[i], B = nodes[(i + 1) % 3];
      const dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy);
      const f0 = 60 / d;
      const u1 = lerp(f0, 1 - f0, (t * 0.5 + i * 0.33) % 1), u2 = lerp(f0, 1 - f0, 1 - ((t * 0.5 + i * 0.33 + 0.5) % 1));
      dot(A[0] + dx * u1, A[1] + dy * u1, 3.5, C.bright, a, 12);
      dot(A[0] + dx * u2, A[1] + dy * u2, 3.5, C.red, a, 12);
    }
  }
  txt('WE THE PEOPLE', cx, cy + 12, { size: 26, font: F.serif, italic: true, a: st(p, 0.6, 0.9), rgb: C.bright });
  noGlow();
}

/** Brooklyn Bridge, elevation. Anchor = deck centre. */
function bridge(cx, cy, s, p, t = 0) {
  const M = (x, y) => [cx + x * s, cy + y * s];
  const cable = x => -20 - 270 * Math.pow(x / 300, 2);
  const side = (sd, u) => [sd * (300 + 320 * u), lerp(-290, -40, u) + 70 * Math.sin(Math.PI * u) * (1 - u * 0.3)];
  // Water
  pen(C.gold, 0.25, 1);
  for (let k = 0; k < 4; k++) polyP(sample(u => M(lerp(-760, 760, u), 150 + k * 16 + Math.sin(u * 40 + t * 1.5 + k) * 2.5), 80), st(p, 0, 0.2), false, false);
  // Deck & truss
  pen(C.gold, 1, 2, 6);
  lineP(...M(-740, 0), ...M(740, 0), st(p, 0.05, 0.25), false);
  lineP(...M(-740, 14), ...M(740, 14), st(p, 0.08, 0.28), false);
  pen(C.gold, 0.5, 1);
  polyP(sample(u => M(lerp(-740, 740, u), (Math.round(u * 120) % 2) * 14), 120), st(p, 0.1, 0.32), false, false);
  // Towers with twin gothic arches
  [-300, 300].forEach((tx, k) => {
    const q = st(p, 0.2 + k * 0.06, 0.45 + k * 0.06);
    pen(C.bright, 1, 2.2, 10);
    polyP([M(tx - 38, 150), M(tx - 38, -300), M(tx + 38, -300), M(tx + 38, 150)], q, false);
    pen(C.gold, 0.9, 1.4);
    lineP(...M(tx - 44, -300), ...M(tx + 44, -300), q, false);
    lineP(...M(tx - 42, -285), ...M(tx + 42, -285), q, false);
    [-17, 17].forEach(ox => {
      const x0 = tx + ox;
      const arch = [M(x0 - 11, 0), M(x0 - 11, -190), ...sample(u => M(x0 - 11 + 11 * Math.sin(u * Math.PI / 2), -190 - 34 * Math.sin(u * Math.PI / 2)), 6),
        ...sample(u => M(x0 + 11 * Math.sin(u * Math.PI / 2), -224 + 34 * (1 - Math.cos(u * Math.PI / 2))), 6), M(x0 + 11, 0)];
      polyP(arch, st(p, 0.3 + k * 0.05, 0.5 + k * 0.05), false, false);
    });
  });
  // Anchorages
  pen(C.gold, 0.9, 1.6);
  [-1, 1].forEach(sd => rectP(...M(sd > 0 ? 610 : -710, -60), 100 * s, 120 * s, st(p, 0.25, 0.4)));
  // Main cables
  pen(C.bright, 1, 2.2, 12);
  polyP(sample(u => M(lerp(-300, 300, u), cable(lerp(-300, 300, u))), 60), st(p, 0.45, 0.65), false);
  [-1, 1].forEach(sd => polyP(sample(u => M(...side(sd, u)), 30), st(p, 0.5, 0.65), false));
  // Vertical suspenders
  pen(C.gold, 0.55, 1);
  for (let x = -280; x <= 280; x += 20) lineP(...M(x, cable(x)), ...M(x, 0), st(p, 0.62 + ((x + 300) / 600) * 0.15, 0.7 + ((x + 300) / 600) * 0.15), false);
  for (const sd of [-1, 1]) for (let u = 0.06; u < 1; u += 0.065) { const [x, y] = side(sd, u); lineP(...M(x, y), ...M(x, 0), st(p, 0.7, 0.82), false); }
  // Diagonal stays — the bridge's signature web
  pen(C.gold, 0.45, 1);
  [-300, 300].forEach(tx => {
    for (let k = 1; k <= 9; k++) {
      lineP(...M(tx, -270), ...M(tx - Math.sign(tx) * k * 26, 0), st(p, 0.78 + k * 0.01, 0.9 + k * 0.01), false);
      lineP(...M(tx, -270), ...M(tx + Math.sign(tx) * k * 26, 0), st(p, 0.78 + k * 0.01, 0.9 + k * 0.01), false);
    }
  });
  noGlow();
}

/** Wright Flyer, oblique projection. Anchor = centre of airframe. */
/** Orthographic 3/4 view: yaw 28°, looking down 16°. x = span, y = up, z = forward. */
function flyerProj(cx, cy, s) {
  const cy_ = Math.cos(28 * D2R), sy_ = Math.sin(28 * D2R), cp = Math.cos(16 * D2R), sp = Math.sin(16 * D2R);
  return (x, y, z) => {
    const sx = x * cy_ + z * sy_, d = z * cy_ - x * sy_;
    return [cx + sx * s, cy + (-y * cp + d * sp) * s];
  };
}
function flyer(cx, cy, s, p, t) {
  const P3 = flyerProj(cx, cy, s);
  const L3 = (a, b, q, tip = false) => polyP([P3(...a), P3(...b)], q, false, tip);
  // Wings: upper (y=45) and lower (y=-45)
  [[-45, 0], [45, 0.1]].forEach(([y, d]) => {
    pen(C.bright, 1, 2, 10);
    polyP([P3(-200, y, -30), P3(-200, y, 35), P3(200, y, 35), P3(200, y, -30)], st(p, d, d + 0.3), true);
    pen(C.gold, 0.45, 1);
    for (let x = -180; x <= 180; x += 20) L3([x, y, -30], [x, y, 35], st(p, d + 0.15 + (x + 200) / 2000, d + 0.35 + (x + 200) / 2000));
  });
  // Struts & wire bracing
  pen(C.gold, 0.9, 1.3);
  for (let x = -200; x <= 200; x += 40) {
    L3([x, -45, 35], [x, 45, 35], st(p, 0.3 + (x + 200) / 3000, 0.45 + (x + 200) / 3000));
    L3([x, -45, -30], [x, 45, -30], st(p, 0.32 + (x + 200) / 3000, 0.47 + (x + 200) / 3000));
  }
  pen(C.gold, 0.3, 0.8);
  for (let x = -200; x < 200; x += 40) {
    L3([x, -45, 35], [x + 40, 45, 35], st(p, 0.45, 0.65));
    L3([x, 45, 35], [x + 40, -45, 35], st(p, 0.45, 0.65));
  }
  // Forward elevator (biplane canard) and booms
  pen(C.bright, 1, 1.6, 8);
  [-12, 12].forEach(y => polyP([P3(-50, y, 140), P3(-50, y, 175), P3(50, y, 175), P3(50, y, 140)], st(p, 0.5, 0.7), true));
  pen(C.gold, 0.7, 1.1);
  [-25, 25].forEach(x => { L3([x, -45, 35], [x, -12, 140], st(p, 0.55, 0.72)); L3([x, 45, 35], [x, 12, 140], st(p, 0.55, 0.72)); });
  // Twin rudders and rear booms
  pen(C.bright, 1, 1.6, 8);
  [-10, 10].forEach(x => polyP([P3(x, -32, -168), P3(x, 32, -168), P3(x, 32, -190), P3(x, -32, -190)], st(p, 0.6, 0.8), true));
  pen(C.gold, 0.7, 1.1);
  [-25, 25].forEach(x => { L3([x, -45, -30], [0, -30, -168], st(p, 0.6, 0.8)); L3([x, 45, -30], [0, 30, -168], st(p, 0.6, 0.8)); });
  // Skids
  pen(C.gold, 0.8, 1.3);
  [-25, 25].forEach(x => { L3([x, -62, 75], [x, -62, -60], st(p, 0.7, 0.85)); L3([x, -62, 20], [x, -45, 20], st(p, 0.75, 0.9)); });
  // Pusher propellers (spinning)
  if (p > 0.8) {
    const q = st(p, 0.8, 1), a = t * 30;
    [-70, 70].forEach((x, k) => {
      pen(C.bright, q, 2, 8);
      const da = k ? -a : a;
      L3([x + Math.cos(da) * 34, Math.sin(da) * 34, -40], [x - Math.cos(da) * 34, -Math.sin(da) * 34, -40], 1);
      pen(C.gold, 0.25 * q, 1);
      polyP(sample(u => P3(x + Math.cos(u * TAU) * 34, Math.sin(u * TAU) * 34, -40), 30), 1, true, false);
    });
  }
  noGlow();
}

/** Saturn V, elevation, in feet (s = px per ft / 2). Anchor = base centre. */
function saturnV(cx, by, s, p, labels = 0) {
  const f = 2 * s;
  const M = (x, y) => [cx + x * f, by - y * f];
  const sec = (y0, y1, w0, w1, q) => polyP([M(-w0, y0), M(-w1, y1), M(w1, y1), M(w0, y0)], q, true);
  pen(C.bright, 1, 2, 10);
  // F-1 engine bells
  [-10, 0, 10].forEach((x, i) => polyP([M(x - 5.5, 0), M(x - 2.6, 19), M(x + 2.6, 19), M(x + 5.5, 0)], st(p, 0.05 + i * 0.03, 0.2 + i * 0.03), true));
  sec(19, 138, 16.5, 16.5, st(p, 0.1, 0.3));          // S-IC
  sec(138, 212, 16.5, 16.5, st(p, 0.25, 0.42));       // S-II
  sec(212, 222, 16.5, 10.85, st(p, 0.38, 0.48));      // interstage
  sec(222, 278, 10.85, 10.85, st(p, 0.45, 0.6));      // S-IVB
  sec(278, 281, 10.85, 10.85, st(p, 0.55, 0.65));     // IU
  sec(281, 309, 10.85, 6.4, st(p, 0.6, 0.72));        // SLA
  sec(309, 319, 6.4, 6.4, st(p, 0.68, 0.78));         // SM
  sec(319, 330, 6.4, 1.6, st(p, 0.74, 0.84));         // CM
  pen(C.gold, 1, 1.3, 6);                              // Launch escape tower
  polyP([M(-1.6, 330), M(-0.8, 345), M(0.8, 345), M(1.6, 330)], st(p, 0.82, 0.9), true);
  for (let k = 0; k < 4; k++) { lineP(...M(-1.2 + (k % 2) * 2.4, 330 + k * 3.7), ...M(1.2 - (k % 2) * 2.4, 333.7 + k * 3.7), st(p, 0.84, 0.92), false); }
  sec(345, 358, 1.4, 1.4, st(p, 0.86, 0.95));
  sec(358, 363, 1.4, 0.2, st(p, 0.9, 1));
  // Fins
  pen(C.gold, 1, 1.6, 6);
  [-1, 1].forEach(sd => polyP([M(sd * 16.5, 46), M(sd * 25, 22), M(sd * 25, 10), M(sd * 16.5, 19)], st(p, 0.15, 0.3), false));
  // Roll-pattern bands (engraved hatch)
  const hq = st(p, 0.4, 0.7);
  if (hq > 0) {
    const H2 = (x0, y0, x1, y1) => { const [a, b] = M(x0, y1), [c, d] = M(x1, y0); hatch(a, b, c - a, d - b, 5, hq, 0.55); };
    H2(-16.5, 19, -8.25, 60); H2(8.25, 100, 16.5, 138); H2(-16.5, 138, -8.25, 150);
    H2(-10.85, 222, -5.4, 245); H2(5.4, 222, 10.85, 245);
  }
  // Stage seams
  pen(C.gold, 0.5, 1);
  [60, 100, 170, 190].forEach(y => lineP(...M(-16.5, y), ...M(16.5, y), st(p, 0.3, 0.5), false));
  if (p > 0.5) {
    const a = st(p, 0.5, 0.8);
    ['U', 'S', 'A'].forEach((c, i) => txt(c, cx, by - (115 - i * 14) * f, { size: 16 * s * 1.2, font: F.display, weight: 700, a, rgb: C.bright }));
  }
  if (labels > 0) {
    const lx = cx + 70 * f;
    [['S-IC · FIRST STAGE · 7.5M LBF', 80], ['S-II · SECOND STAGE', 175], ['S-IVB · THIRD STAGE', 250], ['COMMAND & SERVICE MODULE', 318], ['LAUNCH ESCAPE SYSTEM', 350]]
      .forEach(([l, y], i) => annot(l, cx + (y < 220 ? 16.5 : y < 300 ? 10.85 : 4) * f, by - y * f, lx, by - y * f, labels, 'left', st(labels, i * 0.1, i * 0.1 + 0.5)));
    dimension(cx - 60 * f, by, cx - 60 * f, by - 363 * f, '363 FT', st(labels, 0, 0.7));
  }
  noGlow();
}

/** Integrated circuit: package, pins, die, cores and routed traces. */
function chip(cx, cy, S, p, t) {
  const x0 = cx - S / 2, y0 = cy - S / 2;
  pen(C.bright, 1, 2.2, 10);
  rectP(x0, y0, S, S, st(p, 0, 0.2));
  // Pins
  pen(C.gold, 0.85, 2);
  const n = 20, step = S / (n + 1);
  for (let i = 1; i <= n; i++) {
    const q = st(p, 0.1 + i * 0.006, 0.25 + i * 0.006);
    lineP(x0 + i * step, y0, x0 + i * step, y0 - 22, q, false);
    lineP(x0 + i * step, y0 + S, x0 + i * step, y0 + S + 22, q, false);
    lineP(x0, y0 + i * step, x0 - 22, y0 + i * step, q, false);
    lineP(x0 + S, y0 + i * step, x0 + S + 22, y0 + i * step, q, false);
  }
  // Die
  const D = S * 0.78, dx = cx - D / 2, dy = cy - D / 2;
  pen(C.gold, 0.9, 1.4);
  rectP(dx, dy, D, D, st(p, 0.18, 0.32));
  // Four cores + cache
  const core = D * 0.27;
  [[0.1, 0.1], [0.63, 0.1], [0.1, 0.63], [0.63, 0.63]].forEach(([u, v], k) => {
    const q = st(p, 0.3 + k * 0.05, 0.5 + k * 0.05);
    pen(C.bright, 1, 1.5, 8);
    rectP(dx + u * D, dy + v * D, core, core, q);
    pen(C.gold, 0.35, 1);
    for (let g = 1; g < 6; g++) {
      lineP(dx + u * D + (g * core) / 6, dy + v * D, dx + u * D + (g * core) / 6, dy + v * D + core, q, false);
      lineP(dx + u * D, dy + v * D + (g * core) / 6, dx + u * D + core, dy + v * D + (g * core) / 6, q, false);
    }
  });
  pen(C.gold, 0.8, 1.2);
  rectP(dx + 0.38 * D, dy + 0.38 * D, 0.24 * D, 0.24 * D, st(p, 0.45, 0.6));
  hatch(dx + 0.38 * D, dy + 0.38 * D, 0.24 * D, 0.24 * D, 6, st(p, 0.5, 0.65), 0.4);
  // Traces
  pen(C.gold, 0.55, 1);
  CHIP_TRACES.forEach(tr => {
    const q = st(p, 0.4 + tr.delay * 0.35, 0.6 + tr.delay * 0.35);
    polyP(tr.pts.map(([u, v]) => [dx + u * D, dy + v * D]), q, false, false);
  });
  // Signal pulses running along traces once built
  if (p >= 1) {
    CHIP_TRACES.forEach((tr, i) => {
      if (i % 3) return;
      const pts = tr.pts.map(([u, v]) => [dx + u * D, dy + v * D]);
      const u = (t * 0.6 + tr.delay) % 1;
      const seglen = pts.length - 1, k = Math.min(seglen - 1, Math.floor(u * seglen)), f = u * seglen - k;
      dot(lerp(pts[k][0], pts[k + 1][0], f), lerp(pts[k][1], pts[k + 1][1], f), 2.6, C.bright, 0.9, 10);
    });
  }
  noGlow();
}

/** Launch/catch tower with arms and a returning booster. */
function catchTower(tx, by, s, p, boosterY, armClose, flame, t) {
  const M = (x, y) => [tx + x * s, by + y * s];
  // Ground & launch mount
  pen(C.gold, 0.8, 1.4);
  lineP(...M(-520, 0), ...M(300, 0), st(p, 0, 0.2), false);
  polyP([M(-216, 0), M(-206, -120), M(-86, -120), M(-76, 0)], st(p, 0.1, 0.3), false);
  pen(C.gold, 0.4, 1);
  for (let k = 0; k < 6; k++) lineP(...M(-206 + k * 24, -120), ...M(-196 + k * 24, 0), st(p, 0.2, 0.35), false);
  // Lattice tower
  pen(C.bright, 1, 2, 8);
  lineP(...M(-36, 0), ...M(-36, -650), st(p, 0.1, 0.4), false);
  lineP(...M(36, 0), ...M(36, -650), st(p, 0.12, 0.42), false);
  pen(C.gold, 0.55, 1);
  for (let k = 0; k < 14; k++) {
    const y0 = -k * 46, q = st(p, 0.2 + k * 0.02, 0.35 + k * 0.02);
    lineP(...M(-36, y0), ...M(36, y0 - 46), q, false);
    lineP(...M(36, y0), ...M(-36, y0 - 46), q, false);
    lineP(...M(-36, y0), ...M(36, y0), q, false);
  }
  pen(C.gold, 0.9, 1.4);
  polyP([M(-36, -650), M(-10, -690), M(10, -690), M(36, -650)], st(p, 0.4, 0.5), false);
  // Booster (centre x = -146)
  const bx = -146, bTop = boosterY, bBot = boosterY + 320;
  if (p > 0.4) {
    const q = st(p, 0.4, 0.7);
    pen(C.bright, 1, 2, 10);
    polyP([M(bx - 23, bBot), M(bx - 23, bTop + 8), M(bx - 18, bTop), M(bx + 18, bTop), M(bx + 23, bTop + 8), M(bx + 23, bBot)], q, true);
    pen(C.gold, 0.5, 1);
    for (let k = 1; k < 8; k++) lineP(...M(bx - 23, bTop + k * 40), ...M(bx + 23, bTop + k * 40), q, false);
    // Grid fins
    pen(C.gold, 0.9, 1.2);
    [-1, 1].forEach(sd => { rectP(...M(bx + sd * 23 + (sd > 0 ? 0 : -14), bTop + 18), 14 * s, 16 * s, q); });
    // Engine plume
    if (flame > 0) {
      for (let k = 0; k < 9; k++) {
        const x = bx - 16 + k * 4, len = (40 + 70 * flame) * (0.7 + 0.3 * Math.sin(t * 40 + k * 2.1));
        pen(k % 2 ? C.bright : C.white, 0.9 * flame, 1.4, 14);
        lineP(...M(x, bBot + 2), ...M(bx + (x - bx) * 1.8, bBot + len), 1, false);
      }
    }
  }
  // Catch arms: open = angled, closed = horizontal pinching the booster
  const ang = lerp(16, 0, armClose) * D2R, ay = -470, len = 190;
  [-1, 1].forEach(sd => {
    const ex = -36 - Math.cos(ang) * len, ey = ay + sd * Math.sin(ang) * len + sd * 6 * (1 - armClose);
    pen(C.bright, 1, 2.2, 10);
    polyP([M(-36, ay + sd * 6), M(ex, ey)], st(p, 0.45, 0.6), false);
    pen(C.gold, 0.6, 1);
    polyP([M(-36, ay + sd * 14), M(ex + 4, ey + sd * 6)], st(p, 0.5, 0.65), false);
  });
  noGlow();
}

/** Model T, side elevation, assembled to `stage` (0..4). Anchor = ground under centre. */
function modelT(cx, gy, s, stage, wheelA) {
  const M = (x, y) => [cx + x * s, gy + y * s];
  const q = k => clamp(stage - k);
  pen(C.bright, 1, 1.8, 8);
  polyP([M(-112, -34), M(112, -34)], q(0), false, false);              // frame
  pen(C.gold, 0.8, 1.2);
  polyP([M(-112, -28), M(112, -28)], q(0), false, false);
  [-70, 75].forEach(x => {
    const qq = q(1);
    if (qq <= 0) return;
    pen(C.bright, 1, 1.8, 8);
    circleP(...M(x, -30), 30 * s, qq);
    pen(C.gold, 0.7, 1);
    for (let k = 0; k < 10; k++) {
      const a = wheelA + (k / 10) * TAU;
      lineP(...M(x, -30), cx + (x + Math.cos(a) * 28) * s, gy + (-30 + Math.sin(a) * 28) * s, qq, false);
    }
    arcP(...M(x, -30), 36 * s, Math.PI * 1.05, Math.PI * 1.95, q(2));    // fenders
  });
  pen(C.bright, 1, 1.8, 8);
  polyP([M(40, -36), M(40, -82), M(104, -78), M(110, -40)], q(2), false, false); // hood
  polyP([M(104, -88), M(114, -88), M(114, -40)], q(2), false, false);          // radiator
  polyP([M(-100, -36), M(-100, -96), M(-62, -100), M(-55, -60), M(40, -60), M(40, -82)], q(2), false, false); // body
  pen(C.gold, 0.9, 1.4);
  polyP([M(40, -82), M(30, -150)], q(3), false, false);                        // windshield
  polyP([M(-104, -102), M(-104, -150), M(34, -154)], q(3), false, false);      // top
  polyP([M(-30, -100), M(-30, -152)], q(3), false, false);
  noGlow();
}

/** Top-view aircraft icon. */
function plane(x, y, s, a = 1) {
  const M = (u, v) => [x + u * s, y + v * s];
  pen(C.gold, a, 1.2);
  polyP([M(0, -30), M(0, 30)], 1, false, false);
  polyP([M(-42, -2), M(42, -2), M(38, 7), M(-38, 7)], 1, true, false);
  polyP([M(-15, 25), M(15, 25), M(13, 31), M(-13, 31)], 1, true, false);
}
/** Liberty ship, side elevation. Anchor = waterline centre. */
function libertyShip(cx, wy, s, p, a = 1) {
  const M = (x, y) => [cx + x * s, wy + y * s];
  pen(C.bright, a, 1.8, 8);
  polyP([M(-300, 0), M(290, 0), M(335, -62), M(-318, -55), M(-300, 0)], p, false, false);
  pen(C.gold, 0.85 * a, 1.2);
  polyP([M(-50, -56), M(-50, -105), M(70, -105), M(70, -58)], st(p, 0.3, 0.6), false, false);
  polyP([M(-25, -105), M(-25, -138), M(45, -138), M(45, -105)], st(p, 0.4, 0.7), false, false);
  polyP([M(5, -138), M(5, -175), M(25, -175), M(25, -138)], st(p, 0.5, 0.8), false, false);
  [-220, -130, 150, 235].forEach((x, i) => {
    lineP(...M(x, -58), ...M(x, -205), st(p, 0.55 + i * 0.05, 0.85 + i * 0.03), false);
    lineP(...M(x, -190), ...M(x + (x < 0 ? 60 : -60), -70), st(p, 0.6 + i * 0.05, 0.9 + i * 0.03), false);
  });
  noGlow();
}

/** Early locomotive (c. 1830). Anchor = rail under centre. */
function locomotive(cx, gy, s, p, t) {
  const M = (x, y) => [cx + x * s, gy + y * s];
  pen(C.gold, 0.8, 1.2);
  lineP(...M(-160, 0), ...M(160, 0), st(p, 0, 0.2), false);
  pen(C.bright, 1, 1.8, 8);
  polyP([M(-60, -42), M(-60, -82), M(70, -82), M(70, -42), M(-60, -42)], st(p, 0.1, 0.35), false);
  ellipseP(...M(70, -62), 8 * s, 20 * s, 0, -Math.PI / 2, Math.PI / 2, st(p, 0.3, 0.4));
  polyP([M(48, -82), M(48, -138), M(38, -158), M(78, -158), M(68, -138), M(68, -82)], st(p, 0.3, 0.55), false);
  polyP([M(-60, -36), M(-60, -120), M(-118, -120), M(-118, -36)], st(p, 0.35, 0.55), false);
  polyP([M(-126, -124), M(-52, -124)], st(p, 0.45, 0.6), false);
  polyP([M(-130, -36), M(110, -36), M(130, -6)], st(p, 0.2, 0.45), false);
  [-50, 30].forEach(x => {
    pen(C.bright, 1, 1.6, 8);
    circleP(...M(x, -26), 26 * s, st(p, 0.4, 0.65));
    pen(C.gold, 0.7, 1);
    for (let k = 0; k < 8; k++) { const a = t * 3 + (k / 8) * TAU; lineP(...M(x, -26), cx + (x + Math.cos(a) * 24) * s, gy + (-26 + Math.sin(a) * 24) * s, st(p, 0.55, 0.8), false); }
  });
  // Smoke rings drifting back
  if (p >= 1) for (let k = 0; k < 5; k++) {
    const u = (t * 0.6 + k / 5) % 1;
    pen(C.gold, 0.5 * (1 - u), 1);
    circleP(...M(58 - u * 160, -170 - u * 70), (8 + u * 26) * s);
  }
  noGlow();
}
/** Side-wheel steamboat (c. 1807). Anchor = waterline centre. */
function steamboat(cx, wy, s, p, t) {
  const M = (x, y) => [cx + x * s, wy + y * s];
  pen(C.bright, 1, 1.8, 8);
  polyP([M(-170, -22), M(-150, 4), M(140, 4), M(178, -26)], st(p, 0, 0.3), false);
  polyP([M(-170, -22), M(178, -26)], st(p, 0.1, 0.35), false);
  polyP([M(-90, -24), M(-90, -58), M(60, -58), M(60, -24)], st(p, 0.25, 0.5), false);
  [[-30, -150], [10, -150]].forEach(([x, y]) => polyP([M(x, -58), M(x, y), M(x + 12, y), M(x + 12, -58)], st(p, 0.35, 0.6), false));
  // Paddle wheel
  pen(C.bright, 1, 1.6, 8);
  circleP(...M(-10, -20), 48 * s, st(p, 0.45, 0.7));
  pen(C.gold, 0.8, 1.2);
  for (let k = 0; k < 12; k++) { const a = t * 2.2 + (k / 12) * TAU; lineP(...M(-10, -20), cx + (-10 + Math.cos(a) * 48) * s, wy + (-20 + Math.sin(a) * 48) * s, st(p, 0.6, 0.85), false); }
  // Water
  pen(C.gold, 0.35, 1);
  for (let k = 0; k < 3; k++) polyP(sample(u => M(lerp(-230, 230, u), 14 + k * 12 + Math.sin(u * 30 - t * 3 + k) * 2), 60), st(p, 0, 0.3), false, false);
  if (p >= 1) for (let k = 0; k < 4; k++) {
    const u = (t * 0.5 + k / 4) % 1;
    pen(C.gold, 0.45 * (1 - u), 1);
    circleP(...M(-24 - u * 120, -160 - u * 60), (6 + u * 22) * s);
  }
  noGlow();
}
/** Canal lock cross-section with rising water and boat. */
function canalLock(cx, cy, s, p, fill) {
  const M = (x, y) => [cx + x * s, cy + y * s];
  pen(C.bright, 1, 1.8, 8);
  polyP([M(-230, -60), M(-110, -60), M(-110, 60), M(110, 60), M(110, 0), M(230, 0)], st(p, 0, 0.4), false);
  pen(C.gold, 0.9, 1.6);
  lineP(...M(-110, -90), ...M(-110, 60), st(p, 0.3, 0.5), false);
  lineP(...M(110, -90), ...M(110, 60), st(p, 0.35, 0.55), false);
  // Water
  if (p > 0.4) {
    const lvl = lerp(0, -60, fill), a = st(p, 0.4, 0.6);
    ctx.fillStyle = col(C.gold, 0.12 * a);
    ctx.fillRect(...M(-110, lvl), 220 * s, (60 - lvl) * s);
    ctx.fillRect(...M(-230, -60), 120 * s, 50 * s);
    ctx.fillRect(...M(110, 0), 120 * s, 40 * s);
    pen(C.bright, a, 1.4, 6);
    lineP(...M(-108, lvl), ...M(108, lvl), 1, false);
    // Boat floats on the level
    pen(C.bright, a, 1.8, 8);
    polyP([M(-70, lvl - 18), M(-60, lvl + 8), M(60, lvl + 8), M(72, lvl - 18)], 1, true, false);
    rectP(...M(-30, lvl - 40), 50 * s, 22 * s, 1);
    // Rise arrow
    pen(C.gold, 0.6 * a, 1);
    lineP(...M(150, -10), ...M(150, -70), 1, false);
    polyP([M(144, -62), M(150, -72), M(156, -62)], 1, false, false);
  }
  noGlow();
}

/** Factory hall with sawtooth roof; aircraft move down the line inside. */
function factory(cx, gy, s, p, t) {
  const M = (x, y) => [cx + x * s, gy + y * s];
  pen(C.bright, 1, 1.8, 8);
  polyP([M(-700, 0), M(-700, -140), M(700, -140), M(700, 0)], st(p, 0, 0.35), false);
  const teeth = [];
  for (let k = 0; k < 28; k++) { const x = -700 + k * 50; teeth.push(M(x, -140), M(x, -200), M(x + 50, -140)); }
  pen(C.gold, 0.9, 1.4);
  polyP(teeth, st(p, 0.2, 0.6), false, false);
  [-520, -260, 260, 520].forEach((x, i) => polyP([M(x - 14, -140), M(x - 10, -330), M(x + 10, -330), M(x + 14, -140)], st(p, 0.4 + i * 0.05, 0.6 + i * 0.05), false, false));
  pen(C.gold, 0.25, 1);
  for (let x = -680; x < 700; x += 40) lineP(...M(x, -120), ...M(x, -20), st(p, 0.3, 0.7), false);
  if (p > 0.5) for (let k = 0; k < 10; k++) {
    const x = ((t * 140 + k * 150) % 1500) - 750;
    if (x > -690 && x < 690) {
      ctx.save(); ctx.translate(...M(x, -70)); ctx.rotate(Math.PI / 2);
      plane(0, 0, 0.9 * s, st(p, 0.5, 0.8)); ctx.restore();
    }
  }
  noGlow();
}

/** Rotating wireframe globe. */
function globe(cx, cy, r, p, t, shade = true) {
  pen(C.bright, 1, 2, 12);
  circleP(cx, cy, r, p);
  pen(C.gold, 0.5, 1);
  for (let k = 0; k < 6; k++) {
    const ph = ((k / 6) * Math.PI + t * 0.25) % Math.PI;
    ellipseP(cx, cy, Math.abs(Math.cos(ph)) * r, r, 0, 0, TAU, st(p, 0.3, 1));
  }
  for (let k = -2; k <= 2; k++) {
    const yy = cy + (k / 3) * r, xx = Math.sqrt(1 - Math.pow(k / 3, 2)) * r;
    lineP(cx - xx, yy, cx + xx, yy, st(p, 0.3, 1), false);
  }
  if (shade) {
    ctx.fillStyle = col(C.ink, 0.8 * p);
    ctx.beginPath(); ctx.arc(cx, cy, r - 1, Math.PI * 0.5, Math.PI * 1.5);
    ctx.ellipse(cx, cy, r * 0.35, r - 1, 0, -Math.PI * 0.5, Math.PI * 0.5, true); ctx.fill();
  }
  noGlow();
}

/** Server racks with blinking status lights. */
function racks(cx, cy, p, t) {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
    const x = cx - 170 + c * 52 + r * 22, y = cy - 80 + r * 46 - c * 4;
    const q = st(p, (r * 6 + c) / 30, (r * 6 + c) / 30 + 0.3);
    pen(C.gold, 0.9, 1.2);
    rectP(x, y, 40, 90, q);
    if (q >= 1) for (let k = 0; k < 6; k++) {
      const L = RACK_LEDS[(r * 6 + c) * 6 + k];
      dot(x + 10 + (k % 2) * 18, y + 14 + Math.floor(k / 2) * 24, 2.4, C.bright, 0.35 + 0.65 * (Math.sin(t * L.f + L.ph) > 0 ? 1 : 0), 6);
    }
  }
}
/** Double helix. */
function helix(cx, cy, p, t) {
  const pts1 = [], pts2 = [];
  for (let i = 0; i <= 80; i++) {
    const x = cx - 170 + (i / 80) * 340, ph = (i / 80) * TAU * 2 + t * 1.6;
    pts1.push([x, cy + Math.sin(ph) * 60]); pts2.push([x, cy + Math.sin(ph + Math.PI) * 60]);
  }
  pen(C.bright, 1, 1.8, 10); polyP(pts1, p, false); polyP(pts2, p, false);
  pen(C.gold, 0.5, 1);
  for (let i = 0; i <= 80; i += 4) if (i / 80 <= p) lineP(pts1[i][0], pts1[i][1], pts2[i][0], pts2[i][1], 1, false);
  noGlow();
}
/** Atom / energy symbol. */
function atom(cx, cy, p, t) {
  pen(C.bright, 1, 1.6, 10);
  [0, 60, 120].forEach((a, k) => {
    ellipseP(cx, cy, 150, 48, a * D2R, 0, TAU, st(p, k * 0.15, k * 0.15 + 0.6));
    if (p >= 1) {
      const u = t * 1.8 + k * 2;
      const ex = Math.cos(u) * 150, ey = Math.sin(u) * 48, r = a * D2R;
      dot(cx + ex * Math.cos(r) - ey * Math.sin(r), cy + ex * Math.sin(r) + ey * Math.cos(r), 4, C.white, 1, 14);
    }
  });
  dot(cx, cy, 12 * st(p, 0.5, 1), C.bright, 1, 30);
  noGlow();
}
/** Lunar module (simplified). Anchor = surface between legs. */
function lunarModule(cx, gy, s, p) {
  const M = (x, y) => [cx + x * s, gy + y * s];
  pen(C.bright, 1, 1.6, 8);
  polyP([M(-30, -24), M(-22, -44), M(22, -44), M(30, -24), M(22, -14), M(-22, -14)], p, true);
  polyP([M(-20, -44), M(-24, -66), M(-8, -80), M(14, -78), M(24, -60), M(20, -44)], st(p, 0.3, 1), false);
  pen(C.gold, 0.9, 1.2);
  [-1, 1].forEach(sd => { polyP([M(sd * 26, -26), M(sd * 46, 0)], st(p, 0.4, 1), false); lineP(...M(sd * 40, 0), ...M(sd * 52, 0), st(p, 0.6, 1), false); });
  noGlow();
}

// ===========================================================================
//  EPIC CUT plates
// ===========================================================================

/** Quill pen. Nib at (x, y); the feather points along `ang` (radians). */
function quill(x, y, s = 1, ang = -1.05, a = 1) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
  const P = (u, o) => [x + (dx * u + nx * o) * s, y + (dy * u + ny * o) * s];
  const bow = u => Math.sin(u * Math.PI) * 6;
  pen(C.white, a, 1.6, 8);
  polyP(sample(u => P(u * 250, bow(u)), 24), 1, false, false);           // shaft
  pen(C.bright, a, 1.3);
  polyP([P(0, 0), P(14, 3.2), P(28, 3.4)], 1, false, false);              // split nib
  polyP([P(0, 0), P(14, -3.2), P(28, -3.4)], 1, false, false);
  const vane = (u, side) => {
    const k = clamp((u * 250 - 66) / 184);
    return side > 0 ? Math.pow(Math.sin(k * Math.PI), 0.7) * 30 : -Math.pow(Math.sin(k * Math.PI), 0.85) * 17;
  };
  pen(C.bright, 0.85 * a, 1.2, 6);
  [1, -1].forEach(sd => polyP(sample(u => { const v = lerp(0.27, 1, u); return P(v * 250, bow(v) + vane(v, sd)); }, 30), 1, false, false));
  pen(C.gold, 0.45 * a, 0.9);                                              // barbs, swept toward the tip
  for (let k = 0; k < 22; k++) {
    const v = lerp(0.3, 0.96, k / 21), w = Math.min(1, v + 0.05);
    [1, -1].forEach(sd => lineP(...P(v * 250, bow(v)), ...P(w * 250, bow(w) + vane(w, sd) * 0.96), 1, false));
  }
  noGlow();
}

/**
 * The Declaration as a drafting plate. Stages (0..1): frame, head, lines (written
 * one after another, as one pen would), sig (the great flourish, then other hands).
 * Returns the pen tip while something is being written, else null.
 */
function declaration(x0, y0, w, h, o = {}) {
  const { frame = 1, head = 1, lines = 1, sig = 1, a = 1 } = o;
  pen(C.gold, 0.9 * a, 1.6, 6);
  rectP(x0, y0, w, h, frame);
  pen(C.gold, 0.4 * a, 1);
  rectP(x0 + 12, y0 + 12, w - 24, h - 24, st(frame, 0.2, 1));
  txt('IN CONGRESS, JULY 4, 1776.', x0 + w / 2, y0 + 58, { size: 15, track: 4, a: a * st(head, 0, 0.4) });
  txt('The unanimous Declaration', x0 + w / 2, y0 + 108, { size: 40, font: F.serif, italic: true, a: a * st(head, 0.2, 0.7), rgb: C.bright });
  txt('of the thirteen united States of America', x0 + w / 2, y0 + 150, { size: 24, font: F.serif, italic: true, a: a * st(head, 0.4, 1) });
  const r = rng(4);
  let tip = null;
  pen(C.gold, 0.62 * a, 1.1);
  for (let i = 0; i < 18; i++) {
    const yy = y0 + 205 + i * 24, len = i === 17 ? 0.5 : 0.82 + r() * 0.12;
    const q = st(lines, i / 18, (i + 1) / 18);
    if (q <= 0) continue;
    const e = polyP(sample(u => [x0 + 40 + u * (w - 80) * len, yy + Math.sin(u * 90 + i) * 2.2 + Math.sin(u * 23 + i * 3) * 1.2], 70), q, false, false);
    if (q < 1) tip = e;
  }
  // Signatures: the great looping flourish, then columns of smaller hands.
  pen(C.bright, a, 1.8, 10);
  const fl = sample(u => [x0 + 140 + u * 280 - Math.sin(u * TAU * 4) * 18, y0 + h - 110 - Math.cos(u * TAU * 4) * 16 + u * 6], 160);
  fl.push(...sample(u => [x0 + 420 - u * 300, y0 + h - 74 + Math.sin(u * Math.PI) * 10], 30));
  const ft = polyP(fl, st(sig, 0, 0.55), false);
  if (sig > 0 && sig < 0.55) tip = ft;
  pen(C.gold, 0.5 * a, 1);
  for (let i = 0; i < 8; i++) {
    const sx = x0 + 50 + (i % 4) * 120, sy = y0 + h - 30 - (1 - Math.floor(i / 4)) * 24;
    polyP(sample(u => [sx + u * 90, sy + Math.sin(u * 20 + i) * 4], 30), st(sig, 0.45 + i * 0.06, 0.6 + i * 0.06), false, false);
  }
  noGlow();
  return tip;
}

/** A 4-4-0 locomotive seen head-on. Anchor = rail centre on the ground, s = px per unit. Returns the headlamp. */
function locoFront(x, y, s, a = 1) {
  const M = (u, v) => [x + u * s, y + v * s];
  const lw = Math.min(3.2, 0.7 + s * 0.55);
  pen(C.bright, a, lw, 8);
  polyP([M(-34, -20), M(34, -20), M(17, 0), M(-17, 0)], 1, true, false);     // pilot
  pen(C.gold, 0.7 * a, lw * 0.7);
  for (let k = -3; k <= 3; k++) lineP(...M(k * 9.6, -20), ...M(k * 4.8, 0), 1, false);
  pen(C.bright, a, lw, 8);
  rectP(...M(-40, -29), 80 * s, 9 * s);                                     // buffer beam
  pen(C.gold, 0.9 * a, lw);
  [-29, 29].forEach(u => ellipseP(...M(u, -21), 5 * s, 21 * s, 0, 0, TAU));   // wheels, edge-on
  pen(C.gold, 0.85 * a, lw);
  polyP([M(-37, -42), M(-37, -104), M(-43, -109), M(43, -109), M(37, -104), M(37, -42)], 1, false, false); // cab
  pen(C.bright, a, lw, 10);
  circleP(...M(0, -58), 27 * s);                                             // smokebox door
  pen(C.gold, 0.8 * a, lw * 0.8);
  circleP(...M(0, -58), 18 * s);
  lineP(...M(-9, -58), ...M(9, -58), 1, false);
  pen(C.bright, a, lw, 8);
  polyP([M(-6, -85), M(-22, -132), M(22, -132), M(6, -85)], 1, true, false);  // balloon stack
  rectP(...M(-25, -138), 50 * s, 6 * s);
  rectP(...M(-11, -102), 22 * s, 17 * s);                                    // headlamp housing
  noGlow();
  return M(0, -93);
}

// Lower Manhattan skyline (c. 1883 + later towers) for the bridge scene.
const SKYLINE = (() => {
  const r = rng(1883), b = [];
  let x = 90;
  while (x < 1830) {
    const w = 28 + r() * 58, tall = r() < 0.2;
    b.push({ x, w, h: (40 + r() * 135) * (tall ? 1.45 : 1), spire: r() < 0.3, win: Array.from({ length: 16 }, () => [r(), r(), r()]) });
    x += w + 5 + r() * 14;
  }
  return b;
})();
/** Skyline on ground line gy; `lit` sweeps a wave of window lights left → right (0..1). */
function skyline(gy, a, lit, t) {
  pen(C.gold, a, 1);
  SKYLINE.forEach(b => {
    const top = gy - b.h;
    polyP([[b.x, gy], [b.x, top], [b.x + b.w, top], [b.x + b.w, gy]], 1, false, false);
    if (b.spire) polyP([[b.x + b.w * 0.3, top], [b.x + b.w / 2, top - 38], [b.x + b.w * 0.7, top]], 1, false, false);
    b.win.forEach(([u, v, ph]) => {
      const wx = b.x + 5 + u * (b.w - 10), wy = gy - 8 - v * (b.h - 16);
      const on = clamp((lit * 2200 - 120 - wx) / 160);
      if (on > 0) dot(wx, wy, 1.6, C.bright, on * (0.75 + 0.25 * Math.sin(t * 2 + ph * 40)));
      else dot(wx, wy, 1.2, C.gold, a * 0.6);
    });
  });
}

/**
 * Fusion tokamak: a wireframe torus with D-shaped field coils, a helical field
 * line and a glowing plasma ring. el = view elevation, rot = spin about the axis.
 */
function tokamak(cx, cy, Rm, rm, p, t, rot = 0, el = 0.42) {
  const ce = Math.cos(el), se = Math.sin(el), cr = Math.cos(rot), sr = Math.sin(rot);
  const P = (u, v, rr = rm) => {
    const X = (Rm + rr * Math.cos(v)) * Math.cos(u), Z = (Rm + rr * Math.cos(v)) * Math.sin(u), Y = rr * Math.sin(v);
    const x = X * cr - Z * sr, z = X * sr + Z * cr;
    return [cx + x, cy - Y * ce - z * se, z * ce - Y * se];
  };
  const depthA = pts => 0.35 + 0.65 * clamp(0.5 - pts.reduce((s, q) => s + q[2], 0) / pts.length / (2 * (Rm + rm)));
  // Poloidal rings
  for (let i = 0; i < 20; i++) {
    const u = (i / 20) * TAU, pts = sample(v => P(u, v * TAU), 28);
    pen(C.gold, 0.55 * depthA(pts), 1);
    polyP(pts.map(q => [q[0], q[1]]), st(p, i / 40, i / 40 + 0.4), false, false);
  }
  // Toroidal circles
  [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach((v, k) => {
    const pts = sample(u => P(u * TAU, v), 90);
    pen(k === 0 ? C.bright : C.gold, k === 0 ? 0.9 : 0.5, k === 0 ? 1.6 : 1, k === 0 ? 8 : 0);
    polyP(pts.map(q => [q[0], q[1]]), st(p, 0.2 + k * 0.08, 0.6 + k * 0.08), false, false);
  });
  // Field coils (D-shaped), slightly outside the vessel
  for (let i = 0; i < 12; i++) {
    const u = (i / 12) * TAU + 0.13;
    const pts = sample(v => { const a = v * TAU; return P(u, a, rm * 1.42 * (Math.cos(a) > 0 ? 1 : 0.82)); }, 24);
    pen(C.bright, 0.75 * depthA(pts), 1.4, 4);
    polyP(pts.map(q => [q[0], q[1]]), st(p, 0.4 + i * 0.02, 0.7 + i * 0.02), true, false);
  }
  // Helical field line
  const hp = st(p, 0.55, 1);
  if (hp > 0) {
    pen(C.white, 0.45, 1, 6);
    polyP(sample(u => { const q = P(u * TAU, u * TAU * 9 + t * 2.4, rm * 0.72); return [q[0], q[1]]; }, 360), hp, false, false);
  }
  // Plasma
  const pl = st(p, 0.7, 1);
  if (pl > 0) {
    const pts = sample(u => P(u * TAU, 0, 0), 90).map(q => [q[0], q[1]]);
    light(() => {
      [[16, 0.08], [7, 0.22], [2.4, 0.9]].forEach(([w, a]) => {
        ctx.strokeStyle = col(w < 3 ? C.white : C.bright, a * pl * (0.85 + 0.15 * Math.sin(t * 9)));
        ctx.lineWidth = w * LWK;
        polyP(pts, 1, true, false);
      });
    });
    for (let k = 0; k < 26; k++) {
      const q = P(((k / 26) + t * 0.35) * TAU, (k * 2.3) % TAU, rm * 0.25);
      dot(q[0], q[1], 2.2, C.white, pl * 0.9);
    }
  }
  noGlow();
}

/** Wireframe planet with spin, terminator shading and an atmosphere halo. */
function planet(cx, cy, r, p, t, rgb = C.bright, spin = 0.25, tilt = 0.25) {
  pen(rgb, 1, 2, 12);
  circleP(cx, cy, r, p);
  pen(rgb, 0.5, 1);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(tilt);
  for (let k = 0; k < 8; k++) {
    const ph = ((k / 8) * Math.PI + t * spin) % Math.PI;
    ellipseP(0, 0, Math.abs(Math.cos(ph)) * r, r, 0, 0, TAU, st(p, 0.3, 1));
  }
  for (let k = -3; k <= 3; k++) {
    const yy = (k / 4) * r, xx = Math.sqrt(1 - Math.pow(k / 4, 2)) * r;
    lineP(-xx, yy, xx, yy, st(p, 0.3, 1), false);
  }
  ctx.restore();
  // Night side
  ctx.fillStyle = col(C.ink, 0.82 * p);
  ctx.beginPath(); ctx.arc(cx, cy, r - 1, Math.PI * 0.5, Math.PI * 1.5);
  ctx.ellipse(cx, cy, r * 0.3, r - 1, 0, -Math.PI * 0.5, Math.PI * 0.5, true); ctx.fill();
  light(() => { pen(rgb, 0.25 * p, 6); arcP(cx, cy, r + 5, -Math.PI * 0.5, Math.PI * 0.5); });
  noGlow();
}

/** Stainless-steel starship, nose up in local space; ang rotates it. burn = engine glow 0..1. */
function starship(x, y, s, ang = 0, a = 1, burn = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  const M = (u, v) => [u * s, v * s];
  pen(C.white, a, 1.4, 8);
  polyP([M(-9, 60), M(-9, -30), ...sample(u => M(-9 + 9 * Math.sin(u * Math.PI / 2), -30 - 34 * (1 - Math.cos(u * Math.PI / 2))), 8),
    ...sample(u => M(9 * Math.cos(u * Math.PI / 2), -64 + 34 * Math.sin(u * Math.PI / 2)), 8), M(9, 60)], 1, true, false);
  pen(C.bright, 0.85 * a, 1.1);
  [-1, 1].forEach(sd => {
    polyP([M(sd * 9, -40), M(sd * 15, -34), M(sd * 15, -20), M(sd * 9, -18)], 1, false, false);   // forward flaps
    polyP([M(sd * 9, 34), M(sd * 19, 44), M(sd * 19, 60), M(sd * 9, 60)], 1, false, false);       // aft flaps
  });
  if (burn > 0) light(() => { glowDisc(0, 66 * s, 26 * s * burn, C.bright, 0.7 * burn); glowDisc(0, 66 * s, 8 * s, C.white, burn); });
  noGlow();
  ctx.restore();
}
