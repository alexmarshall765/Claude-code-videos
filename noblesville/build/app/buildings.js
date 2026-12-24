import * as T from 'three';
import { META, streams, undelta, hash, clamp } from './data.js';
import { U, X0, Y0, COMMON, ORTHO, mat } from './glsl.js';
import { gh } from './ground.js';
export const NC = 48, CS = 307.2; let B, O, cstart; export const cells = []; export const names = new Map(); let matB, matD, scene, shScene;
export async function initBuildings(sc, sh) {
  scene = sc; shScene = sh; B = await streams('b'); undelta2(); const n = META.b.n; for (const [i, s] of META.b.names) names.set(i, s);
  const pre = (f, m) => { const a = new Uint32Array(n + 1); for (let i = 0; i < n; i++) a[i + 1] = a[i] + f(i); return a; };
  O = { p: pre(i => B.np[i]), f: pre(i => B.nf[i]), w: pre(i => B.nw[i]), s: pre(i => B.ns[i]), u: pre(i => B.nu[i]) };
  let r = 0, ri = 0; O.r = new Uint32Array(n); O.ri = new Uint32Array(n); for (let i = 0; i < n; i++) { O.r[i] = r; O.ri[i] = ri; for (let f = O.f[i]; f < O.f[i + 1]; f++) for (let k = 0; k < B.fr[f]; k++) ri += B.rl[r++]; }
  let e = 0, s = 0; O.e = new Uint32Array(n); O.t = new Uint32Array(n); for (let i = 0; i < n; i++) { O.e[i] = e; O.t[i] = s; for (let w = O.w[i]; w < O.w[i + 1]; w++) for (let k = 0; k < B.we[w]; k++) s += B.wn[e++]; }
  cstart = new Uint32Array(NC * NC + 1); for (let c = 0; c < NC * NC; c++) { cstart[c + 1] = cstart[c] + B.cc[c]; cells.push({ c, n: B.cc[c], x: X0 + (c % NC + .5) * CS, z: -(Y0 + ((c / NC | 0) + .5) * CS), lod: 0, m: null }); }
  materials(); return n;
}
function undelta2() { const n = META.b.n; let o = 0; for (let i = 0; i < n; i++) { let x = 0, y = 0; for (let k = 0; k < B.np[i]; k++, o++) { x = x + B.px[o] << 16 >> 16; y = y + B.py[o] << 16 >> 16; B.px[o] = x; B.py[o] = y; } } }
export const cellOf = (x, n) => { const i = Math.floor((x - X0) / CS), j = Math.floor((n - Y0) / CS); return i < 0 || j < 0 || i >= NC || j >= NC ? -1 : j * NC + i; };
export const bpos = i => { let lo = 0, hi = NC * NC; while (hi - lo > 1) { const m = lo + hi >> 1; if (cstart[m] <= i) lo = m; else hi = m; } return [X0 + lo % NC * CS + B.bx[i] / 100, Y0 + (lo / NC | 0) * CS + B.by[i] / 100, B.bg[i] / 100]; };
export const range = c => [cstart[c], cstart[c + 1]];
/** decode one building into metres, relative to its own centre */
export function get(i) {
  const [x, n, g] = bpos(i), p = O.p[i], P = []; for (let k = p; k < O.p[i + 1]; k++) P.push([B.px[k] / 100, B.py[k] / 100]);
  const F = []; let r = O.r[i], q = O.ri[i]; for (let f = O.f[i]; f < O.f[i + 1]; f++) { const R = []; for (let k = 0; k < B.fr[f]; k++) { const m = B.rl[r++], a = []; for (let j = 0; j < m; j++) a.push(B.ri[q++]); R.push(a); } F.push({ a: B.fa[f] / 8000, b: B.fb[f] / 8000, c: B.fc[f] / 100, R }); }
  const W = []; let e = O.e[i], t = O.t[i]; for (let w = O.w[i]; w < O.w[i + 1]; w++) { const E = []; for (let k = 0; k < B.we[w]; k++, e++) { const S = []; for (let j = 0; j < B.wn[e]; j++, t++) S.push([B.wt[t] / 100, B.wf[t]]); E.push({ p: P[B.wp[e]], S }); } W.push(E); }
  return { i, x, n, g, P, F, W, ty: B.ty[i], fl: B.fl[i], front: B.fd[i] / 255.99 * 2 * Math.PI, ins: B.in[i] / 100, par: B.pa[i] / 100, ge: B.ge[i], gm: B.gm[i] / 10, gw: B.gw[i] / 10, col: [B.c0[i], B.c1[i], B.c2[i]], ax: B.ax[i] / 255.99 * Math.PI };
}
const zf = (f, p) => f.a * p[0] + f.b * p[1] + f.c;
export class Geo {
  constructor(ox, oz) { this.ox = ox; this.oz = oz; this.cap = 4096; this.n = 0; this.I = []; this.P = new Int16Array(this.cap * 4); this.V = new Int16Array(this.cap * 4); this.C = new Uint8Array(this.cap * 4); this.E = new Uint8Array(this.cap * 4); this.N = new Int8Array(this.cap * 4); this.k = 0; this.c = [255, 255, 255, 0]; this.e = [0, 0, 0, 0]; this.no = [0, 1, 0]; this.ymin = 1e9; this.ymax = -1e9; }
  v(x, y, z, u = 0, v = 0, w = 0, h = 0) { if (this.n === this.cap) { this.cap *= 2; for (const k of 'PVCEN') { const a = new this[k].constructor(this.cap * 4); a.set(this[k]); this[k] = a; } } const i = this.n++, o = i * 4, s = (a, q) => clamp(Math.round(a * q), -32767, 32767); this.P[o] = s(x - this.ox, 100); this.P[o + 1] = s(y, 100); this.P[o + 2] = s(z - this.oz, 100); this.P[o + 3] = this.k; this.V[o] = s(u, 100); this.V[o + 1] = s(v, 100); this.V[o + 2] = s(w, 100); this.V[o + 3] = s(h, 100); this.C.set(this.c, o); this.E.set(this.e, o); this.N[o] = this.no[0] * 127; this.N[o + 1] = this.no[1] * 127; this.N[o + 2] = this.no[2] * 127; this.N[o + 3] = this.k; if (y < this.ymin) this.ymin = y; if (y > this.ymax) this.ymax = y; return i; }
  quad(a, b, c, d) { this.I.push(a, b, c, a, c, d); }
  /** vertical quad p->q (building-local east/north), bottoms and tops */
  wall(X, N, p, q, z0, z1, t0, t1, u0, u1, W, H, g) { this.quad(this.v(X + p[0], z0, -(N + p[1]), u0, z0 - g, W, H), this.v(X + q[0], z1, -(N + q[1]), u1, z1 - g, W, H), this.v(X + q[0], t1, -(N + q[1]), u1, t1 - g, W, H), this.v(X + p[0], t0, -(N + p[1]), u0, t0 - g, W, H)); }
  box(x, z, w, d, y0, y1, a, top = 1) { const c = Math.cos(a), s = Math.sin(a), K = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([p, q]) => [x + p * c - q * s, z - p * s - q * c]); for (let i = 0; i < 4; i++) { const p = K[i], q = K[(i + 1) % 4], l = i & 1 ? d : w, nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l; this.no = [-nx, 0, -nz]; const m = [(p[0] + q[0]) / 2 - x, (p[1] + q[1]) / 2 - z]; if (this.no[0] * m[0] + this.no[2] * m[1] < 0) this.no = [nx, 0, nz]; this.quad(this.v(p[0], y0, p[1], 0, 0, l, y1 - y0), this.v(q[0], y0, q[1], l, 0, l, y1 - y0), this.v(q[0], y1, q[1], l, y1 - y0, l, y1 - y0), this.v(p[0], y1, p[1], 0, y1 - y0, l, y1 - y0)); } if (top) { this.no = [0, 1, 0]; const v = K.map((p, i) => this.v(p[0], y1, p[1], i === 1 || i === 2 ? w : 0, i > 1 ? d : 0, w, d)); this.quad(...v); } }
  done() { if (!this.I.length) return null; const g = new T.BufferGeometry(), A = (k, a, nr) => g.setAttribute(k, new T.BufferAttribute(a.slice(0, this.n * 4), 4, nr)); A('position', this.P, false); A('aV', this.V, false); A('aC', this.C, true); A('aE', this.E, false); A('aN', this.N, true); g.setIndex(new T.BufferAttribute(this.n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1)); const h = (this.ymax - this.ymin) / 2; g.boundingSphere = new T.Sphere(new T.Vector3(0, (this.ymin + h) * 100, 0), Math.hypot(CS * .85, CS * .85, h) * 100); return g; }
}
// kinds: 0 wall 1 roof 2 trim 3 underside 4 step wall 5 metal unit 6 chimney 7 coping
const TRIM = [[238, 236, 230], [232, 229, 220], [205, 198, 186], [150, 140, 126], [92, 84, 76]];
export const SPECIAL = new Map(); // building index -> style id (9 courthouse, 10 downtown storefront)
export function addBuilding(G, b, near) {
  const { x: X, n: N, g } = b, h1 = hash(b.i * 7 + 3), sty = SPECIAL.get(b.i) ?? b.ty, T0 = TRIM[h1 * 4.99 | 0], seed = h1 * 255 | 0, col = [...b.col, sty * 16 + (b.fl & 15)], pit = b.fl & 1, par = pit ? 0 : b.par;
  // roof
  G.k = 1; G.c = [...b.col, col[3]]; G.e = [pit, 0, 0, seed];
  const roof = (dy, k) => { G.k = k; for (const f of b.F) { const l = Math.hypot(f.a, f.b, 1); G.no = k === 3 ? [f.a / l, -1 / l, -f.b / l] : [-f.a / l, 1 / l, f.b / l]; const C = f.R.map(r => r.map(q => { const p = b.P[q & 32767]; return new T.Vector2(p[0], p[1]); })); let tr; try { tr = T.ShapeUtils.triangulateShape(C[0], C.slice(1)); } catch { continue; } const V = C.flat().map(p => { const u = l > 1.001 ? (p.x * f.b - p.y * f.a) / Math.hypot(f.a, f.b) : p.x, v = l > 1.001 ? (p.x * f.a + p.y * f.b) / Math.hypot(f.a, f.b) * l : p.y; return G.v(X + p.x, g + f.a * p.x + f.b * p.y + f.c + dy, -(N + p.y), clamp(u, -327, 327), clamp(v, -327, 327)); }); for (const t of tr) G.I.push(V[t[0]], V[t[1]], V[t[2]]); } };
  roof(0, 1);
  if (near) {
    if (pit) { G.c = [...T0, col[3]]; roof(-.2, 3); }
    // eaves (fascia) or parapets along the outer roof edge
    for (const f of b.F) for (const r of f.R) for (let k = 0; k < r.length; k++) if (r[k] & 32768) {
      const p = b.P[r[k] & 32767], q = b.P[r[(k + 1) % r.length] & 32767], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < .05) continue; const a = g + zf(f, p), c = g + zf(f, q); let nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L;
      if (pit) { G.k = 2; G.c = [...T0, col[3]]; G.no = [nx, 0, -ny]; G.wall(X, N, p, q, a - .2, c - .2, a + .015, c + .015, 0, L, L, 0, g); if (Math.abs(a - c) < .3 && L > 2 && (sty === 0 || sty === 2)) { const o = .1, P = [p[0] + nx * o, p[1] + ny * o], Q = [q[0] + nx * o, q[1] + ny * o]; G.c = [232, 232, 230, col[3]]; G.wall(X, N, P, Q, a - .13, c - .13, a - .01, c - .01, 0, L, L, 0, g); G.no = [0, 1, 0]; G.quad(G.v(X + p[0], a - .02, -(N + p[1])), G.v(X + q[0], c - .02, -(N + q[1])), G.v(X + Q[0], c - .02, -(N + Q[1])), G.v(X + P[0], a - .02, -(N + P[1]))); } }
      else { const w = .28, m = [(p[0] + q[0]) / 2 + nx * .3, (p[1] + q[1]) / 2 + ny * .3]; let s = 1; if (inFace(b, m, .01)) s = -1; nx *= s; ny *= s; const P = [p[0] - nx * w, p[1] - ny * w], Q = [q[0] - nx * w, q[1] - ny * w], e = Math.max(par, .06); G.k = 7; G.c = [...b.col, col[3]]; if (par > .15) { G.no = [-nx, 0, ny]; G.wall(X, N, P, Q, a - .1, c - .1, a + e, c + e, 0, L, L, 0, g); } G.no = [0, 1, 0]; G.quad(G.v(X + p[0], a + e, -(N + p[1])), G.v(X + q[0], c + e, -(N + q[1])), G.v(X + Q[0], c + e, -(N + Q[1])), G.v(X + P[0], a + e, -(N + P[1]))); }
    }
  }
  // walls
  G.c = col; let first = true;
  for (const R of b.W) {
    for (let k = 0; k < R.length; k++) {
      const p = R[k].p, q = R[(k + 1) % R.length].p, S = R[k].S, dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy); if (L < .03 || !S.length) continue; const nx = dy / L, ny = -dx / L;
      const at = t => [p[0] + dx * t / L, p[1] + dy * t / L], m = at(L / 2), ge = gh(X + m[0] + nx * .5, N + m[1] + ny * .5), lo = Math.min(gh(X + p[0], N + p[1]), gh(X + q[0], N + q[1]), ge) - .5;
      if (sty === 8) { G.k = 2; G.c = [120, 116, 110, col[3]]; if (near || L > 3) { const f = b.F[S[0][1]], t = Math.min(.3, L / 2); if (f) G.box(X + at(t)[0], -(N + at(t)[1]), .22, .22, lo, g + zf(f, at(t)), 0, 0); } continue; }
      const top = (t, j) => { const f = b.F[S[j][1]] || b.F[0]; return g + zf(f, at(t)) + par; }, e0 = top(0, 0), e1 = top(L, S.length - 1), H = Math.max(.5, (pit ? Math.min(e0, e1) : flatTop(S, L, top, Math.max(e0, e1))) - ge); let pk = H; { let t0 = 0; for (let j = 0; j < S.length; j++) { pk = Math.max(pk, top(t0, j) - ge, top(S[j][0], j) - ge); t0 = S[j][0]; } }
      const fr = nx * Math.cos(b.front) + ny * Math.sin(b.front), hs = hash(b.i * 131 + k * 17); let fl = 0; if (first && b.ge === k) fl = b.gw > 6 ? 5 : b.gw > 3.6 ? 4 : 3; else if (fr > .75) fl = 1; else if (fr < -.6) fl = 2;
      G.k = 0; G.c = col; G.no = [nx, 0, -ny]; G.e = [fl, fl > 2 ? clamp(b.gm * 10, 0, 255) : clamp((pk - H) * 10, 0, 255), hs * 255 | 0, seed]; let t0 = 0;
      for (let j = 0; j < S.length; j++) { const t1 = Math.min(S[j][0], L), a = top(t0, j), c = top(t1, j); if (Math.max(a, c) > lo) G.wall(X, N, at(t0), at(t1), lo, lo, Math.max(a, lo), Math.max(c, lo), t0, t1, L, H, ge); t0 = t1; }
    } first = false;
  }
  if (!near) return;
  // vertical steps between roof planes at different heights
  G.k = 4; G.c = col; for (let s = O.s[b.i]; s < O.s[b.i + 1]; s++) { const p = b.P[B.si[s * 4]], q = b.P[B.si[s * 4 + 1]], f = b.F[B.si[s * 4 + 2]], e = b.F[B.si[s * 4 + 3]]; if (!f || !e) continue; const L = Math.hypot(q[0] - p[0], q[1] - p[1]), a = zf(f, p), c = zf(f, q), d = zf(e, p), h = zf(e, q); G.no = [(q[1] - p[1]) / L, 0, (q[0] - p[0]) / L]; G.wall(X, N, p, q, g + a, g + c, g + d, g + h, 0, L, L, Math.max(Math.abs(a - d), Math.abs(c - h)), g + Math.min(a, d)); }
  for (let u = O.u[b.i]; u < O.u[b.i + 1]; u++) { const x = X + B.ux[u] / 100, n = N + B.uy[u] / 100, w = B.uw[u] / 10, d = B.ud[u] / 10, z = g + B.uz[u] / 100, h = B.uh[u] / 20; if (pit) { G.k = 6; const br = hash(b.i + 5) < .6; G.c = br ? [139, 88, 70, col[3]] : [...b.col, col[3]]; G.e = [0, 0, 0, seed]; G.box(x, -n, clamp(w, .6, 1.5), clamp(d, .6, 1.3), z - h - 1.2, z, b.ax); G.k = 2; G.c = [170, 165, 158, 0]; G.box(x, -n, clamp(w, .6, 1.5) + .12, clamp(d, .6, 1.3) + .12, z, z + .08, b.ax); G.c = [60, 55, 52, 0]; G.box(x, -n, .28, .28, z + .08, z + .4, b.ax); } else { G.k = 5; const s = 176 + hash(u) * 40; G.c = [s, s + 2, s + 1, col[3]]; G.box(x, -n, w, d, z - h - .3, z, b.ax); } }
}
/** wall height of a flat-roofed edge, ignoring short low or high slivers */
function flatTop(S, L, top, d) { let t0 = 0, h = -1e9; S.forEach(([t1], j) => { if (t1 - t0 > L * .12) h = Math.max(h, Math.min(top(t0, j), top(t1, j))); t0 = t1; }); return h > -1e8 ? h : d; }
function inFace(b, m) { for (const f of b.F) if (inRings(f.R.map(r => r.map(q => b.P[q & 32767])), m)) return true; return false; }
export function inRings(R, [x, y]) { let c = false; for (const r of R) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }

// ---------- streaming of building cells around the camera ----------
let job = null; export const mats = () => [matB, matD];
export function setMeshes(c, g, near) { if (c.m) { scene.remove(c.m); c.m.geometry.dispose(); if (c.s) shScene.remove(c.s); c.m = c.s = null; } c.lod = near ? 2 : 1; if (!g) return; const m = new T.Mesh(g, matB); m.scale.setScalar(.01); m.position.set(c.x, 0, c.z); m.updateMatrixWorld(); m.matrixAutoUpdate = false; scene.add(m); c.m = m; if (near) { const s = new T.Mesh(g, matD); s.position.copy(m.position); s.scale.setScalar(.01); s.updateMatrixWorld(); s.matrixAutoUpdate = false; shScene.add(s); c.s = s; } }
export const extra = []; // custom geometry hooks (cell, Geo, near)
export function updateBuildings(cx, cz, q, ms) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    if (!job) { let best = null, bs = 1e18; for (const c of cells) { if (!c.n) continue; const d = Math.max(Math.abs(c.x - cx), Math.abs(c.z - cz)) - CS / 2, w = d < q.near || c.lod === 2 && d < q.near * 1.25 ? 2 : d < q.far ? 1 : 0; if (w === 0 && c.lod && d > q.far * 1.15) { if (c.m) setMeshes(c, null, false); c.lod = 0; continue; } if (w === c.lod || !w) continue; if (c.lod && w === 1 && d < q.near * 1.25) continue; const s = d + (c.lod ? (w === 2 ? 0 : 3000) : -200); if (s < bs) { bs = s; best = { c, w }; } } if (!best) return 0; job = { ...best, G: new Geo(best.c.x, best.c.z), i: cstart[best.c.c] }; }
    const { c, w, G } = job, e = cstart[c.c + 1]; while (job.i < e) { if (!hidden.has(job.i)) addBuilding(G, get(job.i), w === 2); job.i++; if ((job.i & 3) === 0 && performance.now() - t0 > ms) return 1; }
    for (const f of extra) f(c.c, G, w === 2); setMeshes(c, G.done(), w === 2); job = null;
  } return 1;
}
export const hidden = new Set(), passage = new Map();

// ---------- collision + surface queries ----------
const colC = new Map(); function colCell(c) { let r = colC.get(c); if (r) return r; r = []; const [a, b] = range(c); for (let i = a; i < b; i++) { if (B.ty[i] === 8) continue; const o = get(i); if (passage.has(i)) { o.F = []; o.W = passage.get(i); } let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of o.F.length ? o.P : o.W.flat().map(e => e.p)) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } r.push({ o, x0: o.x + x0, x1: o.x + x1, y0: o.n + y0, y1: o.n + y1 }); } if (colC.size > 60) colC.clear(); colC.set(c, r); return r; }
function around(x, n, r, f) { const s = new Set(); for (const a of [-r, r]) for (const b of [-r, r]) { const c = cellOf(x + a, n + b); if (c >= 0) s.add(c); } const i = cellOf(x, n); if (i >= 0) for (const d of [0, 1, -1, NC, -NC, NC + 1, NC - 1, -NC - 1, 1 - NC]) if (i + d >= 0 && i + d < NC * NC) s.add(i + d); for (const c of s) for (const b of colCell(c)) if (x > b.x0 - r && x < b.x1 + r && n > b.y0 - r && n < b.y1 + r) f(b.o); }
/** push a circle out of walls whose roof is above y */
export function collide(x, n, rad, y) { for (let it = 0; it < 3; it++) { let hit = false; around(x, n, rad, o => { const rf = roofOf(o, x, n); if (rf !== null && y >= rf - .6) return; for (const R of o.W) for (let k = 0; k < R.length; k++) { const p = R[k].p, q = R[(k + 1) % R.length].p, ax = o.x + p[0], ay = o.n + p[1], dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy; if (L2 < .001) continue; const f = b0(o, R[k].S); if (y > f) continue; const t = clamp(((x - ax) * dx + (n - ay) * dy) / L2, 0, 1), ex = x - ax - dx * t, ey = n - ay - dy * t, d = Math.hypot(ex, ey), L = Math.sqrt(L2), side = ((x - ax) * dy - (n - ay) * dx) / L; if (d < rad) { if (side < 0 && side > -rad) { x += dy / L * (rad - side); n -= dx / L * (rad - side); } else if (d > 1e-4) { x += ex / d * (rad - d); n += ey / d * (rad - d); } hit = true; } } }); if (!hit) break; } return [x, n]; }
const b0 = (o, S) => { const f = o.F[S[0]?.[1]] || o.F[0]; return f ? o.g + f.c - .3 : 1e9; };
function roofOf(o, x, n) { const m = [x - o.x, n - o.n]; let z = null; for (const f of o.F) if (inRings(f.R.map(r => r.map(q => o.P[q & 32767])), m)) z = Math.max(z ?? -1e9, o.g + zf(f, m)); return z; }
export function roofAt(x, n) { let z = null, id = -1; around(x, n, .1, o => { const r = roofOf(o, x, n); if (r !== null && (z === null || r > z)) { z = r; id = o.i; } }); return z === null ? null : [z, id]; }

// ---------- material: measured colour + procedural facade detail that stays sharp at any distance ----------
function materials() {
  const vs = `attribute vec4 aV,aC,aE,aN; varying vec3 vP; varying vec2 vU; flat varying vec4 vD; flat varying vec4 vC; flat varying vec4 vE; flat varying vec3 vN; flat varying int vK;
void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vU=aV.xy*.01; vD=vec4(aV.zw*.01,0.,0.); vC=vec4(aC.rgb,floor(aC.a*255.+.5)); vE=aE; vN=aN.xyz; vK=int(aN.w*127.+.5); gl_Position=projectionMatrix*viewMatrix*p; }`;
  matB = mat({ side: T.DoubleSide, vertexShader: vs, fragmentShader: COMMON + ORTHO + `
uniform float uTod; varying vec3 vP; varying vec2 vU; flat varying vec4 vD; flat varying vec4 vC; flat varying vec4 vE; flat varying vec3 vN; flat varying int vK;
float bx(float x,float a,float w){return clamp((a-abs(x))/w+.5,0.,1.);}
float rect(vec2 p,vec2 h,vec2 w){return bx(p.x,h.x,w.x)*bx(p.y,h.y,w.y);}
float line(float x,float per,float th,float w){float f=abs(fract(x/per+.5)-.5)*per;return clamp((th-f)/w+.5,0.,1.)*clamp(per/w*.5,0.,1.)+ (1.-clamp(per/w*.5,0.,1.))*2.*th/per;}
vec3 brick(vec2 u,vec3 c,vec2 w){ float fade=smoothstep(.10,.02,max(w.x,w.y)); if(fade<=0.) return c*.94; vec2 s=vec2(.21,.075); float r=floor(u.y/s.y); vec2 q=vec2(u.x/s.x+.5*mod(r,2.),u.y/s.y); vec2 id=floor(q); vec2 f=(fract(q)-.5)*s; float m=rect(f,s*.5-.005,w); vec3 b=c*(.80+.38*h21(id)); return mix(c*.94,mix(mix(c,vec3(.55,.52,.48),.55),b,m),fade); }
vec3 glass(vec3 V,vec3 N,vec2 id,vec2 q,float com){ vec3 r=reflect(V,N); float F=.05+.75*pow(1.-max(dot(-V,N),0.),4.); vec3 env=r.y>0.?sky(r):mix(uHor*.35,uGnd*.5,clamp(-r.y*3.,0.,1.)); if(r.y<.22) env=mix(env*.35+.02,env,smoothstep(-.02,.22,r.y+.03*sin(r.x*31.+r.z*17.)));
 float h=h21(id+7.7); vec3 ins=vec3(.035,.038,.042)*(.6+h)*(uAmb*.9+.15); float bl=step(h21(id+3.1),com>.5?.25:.55)*step(.15+.7*h21(id+1.9),q.y); ins=mix(ins,vec3(.42,.40,.36)*(uAmb*.55+.06),bl*.8);
 float on=step(h21(id+floor(uTime/900.)*.01+.37),com>.5?.55:.42); ins+=uNight*on*mix(vec3(1.,.62,.28),vec3(.95,.9,.75),com*h21(id+5.))*(.55+.6*h)*mix(1.,.6,bl); return mix(ins,env,F+.12); }
void main(){
 vec3 V=normalize(vP-uCam); float d=distance(vP,uCam); vec3 N=normalize(vN); vec3 N0=N; bool back=dot(N,V)>0.; if(back) N=-N; int ty=int(vC.a)/16; int fl=int(vC.a)&15; vec3 base=toLin(vC.rgb); vec3 c=base; vec3 em=vec3(0.); float spec=0.; bool gl=false; vec3 gc=vec3(0.);
 vec2 dx=dFdx(vP.xz),dy=dFdy(vP.xz); vec2 w=max(fwidth(vU),vec2(.0008)); float seed=vE.w/255.,hs=vE.z/255.; float ao=1.;
 if(vK==1){ // roof: the real roof pixels, re-lit for the current sun
  c=orthoG(vP.xz,dx,dy); vec3 L0=normalize(vec3(-.16,.70,.70)); vec3 n=N0.y<0.?-N0:N0; float e0=.55+1.6*max(dot(vec3(0,1,0),L0),0.),e1=.55+1.6*max(dot(n,L0),0.); c*=clamp(e0/e1,.6,1.8); N=n;
  if(uDet>.5){ float k=1.-smoothstep(12.,45.,d); if(k>0.){ float s; if(fl%2==1) s=1.-.22*line(vU.y,.14,.012,w.y)-.10*line(vU.x+.15*mod(floor(vU.y/.14+.5),2.),.30,.006,w.x)+.10*(h21(floor(vec2(vU.x/.30+.5*mod(floor(vU.y/.14+.5),2.),vU.y/.14+.5)))-.5); else s=.93+.14*texture(tN,vP.xz*.8).b; c*=mix(1.,s,k); } } }
 else if(vK==0){
  float u=vU.x,v=vU.y,W=vD.x,H=vD.y; int f=int(vE.x+.5); bool brk=base.r>base.g*1.30&&base.r>base.b*1.55; float fh=ty==3||ty==4||ty==5||ty==6||ty==10?3.9:2.85; if(ty==9) fh=5.0; float nf=max(1.,floor(H/fh+.35)); if(ty==4||ty==7||ty==1) nf=1.; if(ty==6) nf=1.; float FH=H/nf; float fi=clamp(floor(v/FH),0.,nf-1.); float vf=v-fi*FH;
  // cladding
  if(brk||ty==9||ty==10||(ty==3&&seed<.45)||((ty==5||ty==6)&&seed<.7)){ vec3 b=c; if(!brk&&ty!=9&&(ty==5||ty==6)) b=mix(c,vec3(.32,.15,.10),.45); if(ty==9) b=vec3(.36,.115,.065); c=brick(vU,b,w); if(ty==9){ float qn=step(min(u,W-u),.42+.22*step(.5,fract(v/.9))); c=mix(c,vec3(.56,.52,.44)*(1.-.3*line(v,.45,.012,w.y)),qn); } }
  else if(ty==4||ty==7){ float r=line(u,ty==7?.25:.3,.03,w.x); c*=1.-.22*r; if(ty==4&&seed>.5&&v<1.2) c=mix(c,vec3(.33,.31,.28),.6); }
  else if(ty==3||ty==5||ty==6){ c*=.95+.10*texture(tN,vU*.35).b; c*=1.-.25*max(line(u,3.2,.012,w.x),line(v,1.6,.012,w.y)); }
  else { float s=line(v,.155,.014,w.y); c*=1.-.30*s; c*=.97+.06*h21(vec2(floor(v/.155),floor(u/3.6+hs*3.))); }
  if(v<.35&&ty!=4&&ty!=7&&ty!=9){ c=mix(c,vec3(.36,.345,.32)*(.9+.2*texture(tN,vU).b),bx(v-.1,.22,w.y)); }
  // openings
  float glz=0.,tr=0.; vec3 trc=ty==3||ty==4||ty==5?vec3(.10,.10,.105):vec3(.80,.79,.76); if(ty==0&&seed>.86) trc=vec3(.05); vec2 id=vec2(0.),gq=vec2(.5); vec3 door=vec3(-1.); float dm=0.; vec3 T=normalize(cross(vec3(0,1,0),N)); vec2 vt=vec2(dot(V,T),V.y)/max(-dot(V,N),.12); if(dot(T,vec3(dFdx(vP)))*dFdx(u)+dot(T,vec3(dFdy(vP)))*dFdy(u)<0.) vt.x=-vt.x; float com=0.; float rv=0.;
  float bay=ty==3?3.4:ty==5?2.7:ty==6?3.6:ty==9?3.1:ty==10?2.2:ty==2?3.0:ty==4?6.5:2.9; float nb=floor((W-.7)/bay+.25); if(nb<1.&&W>1.7) nb=1.; float bw=W/max(nb,1.); float bi=clamp(floor(u/bw),0.,nb-1.); float x=u-(bi+.5)*bw; id=vec2(bi+floor(hs*97.)*13.,fi+floor(seed*89.)*7.);
  float gx=f>2?u-vE.y*.1:99.; float gwd=f==5?7.9:f==4?4.9:2.6; gwd=min(gwd,W-.35);
  bool win=nb>0.&&v>0.; vec2 hw=vec2(.46,.72); float cy=1.62; float keep=1.;
  if(ty==0||ty==2){ keep=f==1||f>2?.93:f==2?.86:.52; if(ty==2) keep=.95; float r=h21(id); if(r>.72){hw.x=.86;} else if(r<.12) hw=vec2(.38,.48); if(FH<2.45) win=false; if(fi<.5&&abs(gx)<gwd*.5+hw.x+.25) win=false; }
  else if(ty==1){ keep=.35; hw=vec2(.4,.42); if(f>2||H<2.1) keep=0.; }
  else if(ty==3){ com=1.; hw=vec2(bw*.5-.09,1.35); cy=1.55; if(f==2) keep=.12; else if(f==0) keep=.45; if(fi>.5){hw=vec2(min(bw*.5-.35,1.2),.95);cy=1.95;keep=.95;} }
  else if(ty==10){ com=1.; if(fi<.5&&(f==1||W<14.)){ hw=vec2(bw*.5-.07,1.28); cy=1.72; } else { hw=vec2(.48,1.02); cy=1.95; if(f==0&&fi<.5) keep=.15; } }
  else if(ty==5){ com=1.; hw=vec2(bw*.5-.30,.95); cy=1.85; keep=.86; }
  else if(ty==6){ hw=vec2(.55,max(1.,H*.30)); cy=H*.48; keep=W>5.?1.:.4; }
  else if(ty==9){ hw=vec2(.55,fi<.5?1.25:1.45); cy=2.45; keep=1.; }
  else { keep=ty==4?.18:.12; hw=vec2(.8,.5); cy=max(1.6,H-1.4); if(H<2.6) keep=0.; }
  if(h21(id+.5)>keep||cy+hw.y>FH-.12) win=false;
  // garage door found from the driveway in the photos
  if(f>2&&v<2.5){ float gm=rect(vec2(gx,v-1.08),vec2(gwd*.5,1.08),w); float fr=rect(vec2(gx,v-1.13),vec2(gwd*.5+.13,1.2),w)-gm; c=mix(c,trc,max(fr,0.)); if(gm>0.){ vec3 g=mix(vec3(.72,.70,.66),base,.25*step(.6,hs)); if(hs<.12) g=vec3(.16,.10,.06); float pw=gwd>5.?.0:0.; float hx=gx+gwd*.5; float p=line(v,.54,.012,w.y); float bxs=max(line(hx,.61,.05,w.x),line(v,.54,.085,w.y)); g*=1.-.35*p; g*=mix(.93,1.03,bxs); if(gwd>7.){ float mu=bx(gx-1.4,.13,w.x); g=mix(g,trc*.9,mu); } c=mix(c,g,gm); win=false; } }
  // front door on the street side
  bool dr=(ty==0&&(f==1||f>2)||ty==6&&f==1||ty==5&&f==1||ty==4&&f<=1)&&fi<.5; float dbay=floor(nb*(f>2?0.:.5)); if(ty==0&&f>2) dr=dr&&abs(gx)>gwd*.5+.9; if(ty==4) dbay=floor(h21(vec2(hs,3.))*nb);
  if(dr&&nb>0.&&abs(bi-dbay)<.5&&(abs(gx)>gwd*.5+.7)){ vec2 q=vec2(x,v-1.1); float dw=ty==0?.46:.9; if(ty==4){ q=vec2(x,v-1.9); dw=1.75; float m=rect(q,vec2(1.75,1.9),w); c=mix(c,vec3(.62)*(1.-.25*line(v,.3,.02,w.y)),m);} else { float m=rect(q,vec2(dw,1.06),w),o=rect(q,vec2(dw+.14,1.2),w); c=mix(c,trc,o); float s5=fract(seed*7.3); vec3 dc=s5<.25?vec3(.25,.03,.03):s5<.45?vec3(.03,.05,.10):s5<.6?vec3(.55,.53,.5):s5<.8?vec3(.09,.05,.03):vec3(.02); if(ty!=0) dc=vec3(.08); float pn=rect(vec2(abs(q.x)-.2*dw/.46,mod(q.y+1.06,1.)-.52),vec2(.13*dw/.46,.36),w); c=mix(c,dc*(1.-.3*pn),m); if(ty!=0){glz=pn*m;gq=vec2(.5);com=1.;} } win=false; }
  if(win){ vec2 q=vec2(x,vf-cy); float rec=ty==9||ty==10?.18:.07; float arch=(ty==9||ty==6||(ty==10&&fi>.5))?1.:0.; float ht=hw.y; if(arch>0.) ht=hw.y-hw.x*.5*(q.x*q.x)/(hw.x*hw.x)*(ty==10?.45:1.); vec2 h2=vec2(hw.x,ht);
   float o=rect(q,h2+vec2(.11,.11),w),i=rect(q,h2,w); vec2 qi=q+vt*rec; float in2=rect(qi,h2-.02,w); // recessed glass with visible reveal
   if((ty==0||ty==2)&&hw.x<.6&&fract(seed*13.7)<.38){ float sh=rect(vec2(abs(q.x)-hw.x-.36,q.y),vec2(.20,hw.y+.05),w); vec3 sc=fract(seed*5.1)<.4?vec3(.02,.03,.05):fract(seed*5.1)<.7?vec3(.10,.025,.02):vec3(.02,.05,.03); if(bw>2.*hw.x+1.1) c=mix(c,sc*(1.-.3*line(q.y,.07,.012,w.y)),sh*step(.5,1.)); }
   vec3 fc=ty==9?vec3(.52,.48,.40):ty==10?mix(base,vec3(.45,.42,.36),.7):trc; c=mix(c,fc,o); float sill=rect(q+vec2(0.,h2.y+.13),vec2(hw.x+.17,.055),w); c=mix(c,fc*1.05,sill); if(ty==9||(ty==10&&fi>.5)){ float hd=rect(q-vec2(0.,h2.y+.2),vec2(hw.x+.2,.12),w); c=mix(c,fc,hd); }
   c=mix(c,fc*.55,i); if(in2>0.){ float mu; vec2 a=qi/h2; if(ty==3||ty==5) mu=max(line(qi.x+h2.x,h2.x*2./max(1.,floor(h2.x*2./1.3+.5)),.03,w.x),1.-rect(qi,h2-.07,w)); else if(ty==10&&fi<.5) mu=max(1.-rect(qi,h2-.06,w),bx(qi.y-.75,.04,w.y)); else { mu=max(bx(qi.y,.028,w.y),1.-rect(qi,h2-.055,w)); if(hw.x>.6) mu=max(mu,bx(qi.x,.04,w.x)); if(fract(seed*3.3)<.45||ty==9) mu=max(mu,max(line(qi.x+h2.x,h2.x*2./(hw.x>.6?4.:3.),.011,w.x),line(qi.y,h2.y*.5,.011,w.y))*.85); }
    glz=in2*i*(1.-mu); c=mix(c,trc*.92,in2*i*mu); gq=a*.5+.5; } }
  // attic window or vent in gables
  if((ty==0||ty==2)&&f<=2&&vE.y>24.&&v>H+.45){ vec2 q=vec2(u-W*.5,v-H-1.15); float o=rect(q,vec2(.42,.55),w),i=rect(q,vec2(.33,.46),w); c=mix(c,trc,o); if(hs<.55) c=mix(c,trc*(.55+.4*line(q.y,.09,.02,w.y)),i); else {glz=i*(1.-bx(q.y,.025,w.y)); id+=31.;} }
  if(ty==10&&fi<.5&&v>3.05&&v<FH-.15&&(f==1||W<14.)){ float sg=rect(vec2(u-W*.5,v-(3.05+FH-.15)*.5),vec2(W*.5-.25,(FH-.15-3.05)*.5),w); float s7=fract(seed*9.1); vec3 sc=s7<.3?vec3(.02,.05,.03):s7<.55?vec3(.10,.02,.02):s7<.8?vec3(.03,.04,.08):vec3(.05); c=mix(c,sc,sg); }
  if(ty==10||ty==9){ float cn=max(bx(v-H+.35,.14,w.y),bx(v-H+.05,.10,w.y)); c=mix(c,mix(base,vec3(.50,.46,.38),.75),cn); if(ty==9) c=mix(c,vec3(.50,.46,.38),max(bx(mod(v,FH),.16,w.y)*step(1.,v),step(v,1.1)*.9)); }
  if(ty==0||ty==2){ float cb=max(bx(u-.05,.07,w.x),bx(W-u-.05,.07,w.x)); if(!brk) c=mix(c,mix(trc,c,.25),cb*step(W,60.)); }
  if(glz>0.){ gc=glass(V,N,id,gq,com); gl=true; em=vec3(glz); }
  ao=.62+.38*smoothstep(-.1,1.6,v); ao*=mix(1.,.80,smoothstep(H-.7,H-.05,v)*float(fl%2)); }
 else if(vK==2){ c=base; } else if(vK==3){ c=base*.8; ao=.75; }
 else if(vK==4){ float s=(ty==0||ty==1||ty==2)?line(vU.y,.155,.014,w.y)*.3:0.; c=base*(1.-s); if(ty==9) c=vec3(.33,.30,.27); }
 else if(vK==5){ c=base*(1.-.35*line(vU.y,.12,.02,w.y)*step(.1,abs(N0.y)<.5?1.:0.)); if(N0.y>.5){ float r=length(fract(vU/1.5)-.5)*1.5; c*=1.-.6*(1.-smoothstep(.5,.5+w.x*2.,r)); } }
 else if(vK==6){ c=brick(vU,base,w); }
 else if(vK==8){ c=base*.2; em=base*(base.r+base.g+base.b>.5?3.:.0); }
 else if(vK==9){ c=base; }
 else if(vK==10){ float r=floor(vU.y/.22); c=base*(.72+.5*h21(vec2(floor(vU.x/.30+.5*mod(r,2.)),r)))*(1.-.3*line(vU.y,.22,.012,w.y)); }
 else if(vK==11){ float r=length(vU),a=atan(vU.x,vU.y),wr=w.x+w.y; c=mix(vec3(.72,.70,.64),vec3(.03),smoothstep(.93-wr,.93,r)); float tk=bx(fract(a/6.28318*12.+.5)-.5,.05,wr)*step(.70,r)*step(r,.88); float H=uTod,hA=H/12.*6.28318,mA=fract(H)*6.28318; vec2 hd=vec2(sin(hA),cos(hA)),md=vec2(sin(mA),cos(mA)); float hh=bx(dot(vU,vec2(hd.y,-hd.x)),.05,wr)*step(-.08,dot(vU,hd))*step(dot(vU,hd),.50),mh=bx(dot(vU,vec2(md.y,-md.x)),.035,wr)*step(-.08,dot(vU,md))*step(dot(vU,md),.78); c=mix(c,vec3(.02),max(tk,max(hh,mh))); em=c*uNight*1.4*step(r,.93); }
 else if(vK==12){ vec2 q=vU-vec2(vD.x*.5,1.); float i=1.-max(bx(q.y,.03,w.y),max(1.-rect(q,vec2(vD.x*.5-.07,.93),w),bx(q.x,.025,w.x))); c=vec3(.8,.78,.74); gc=glass(V,N,floor(vP.xz),vU/vec2(vD.x,2.),0.); gl=true; em=vec3(i); }
 else if(vK==13||vK==14){ float hw=vD.x*.5,H=vD.y; c=base*(1.-.18*line(vU.y,.42,.012,w.y)); float ax=abs(vU.x); vec2 q; vec2 hs2; if(vK==13){ q=vec2(ax-1.75,vU.y-3.1); hs2=vec2(.62,1.75); } else { q=vec2(ax-1.35,vU.y-5.3); hs2=vec2(.78,3.1); } float ht=hs2.y-hs2.x*.8*(q.x*q.x)/(hs2.x*hs2.x); float o=rect(q,vec2(hs2.x+.2,ht+.2),w),i=rect(q,vec2(hs2.x,ht),w); c=mix(c,vec3(.80,.78,.72),o); c=mix(c,vK==14?vec3(.10,.115,.10)*(1.-.5*line(vU.y,.22,.05,w.y)):vec3(.05,.055,.06),i); c*=mix(.72,1.,smoothstep(0.,.10,abs(ax-hw+.55))); if(vK==14) c=mix(c,vec3(.66,.63,.56),bx(vU.y-.5,.5,w.y)); }
 else if(vK==7){ c=mix(base,vec3(.45,.44,.42),.55); }
 float sh=shadow(vP,N0*(back?-1.:1.)); vec3 o=lit(c*ao,N,vP,sh);
 if(gl){ vec3 g=gc; vec3 r=reflect(V,N); g+=uSunC*pow(max(dot(r,uSun),0.),900.)*6.*sh; o=mix(o,g,em.x); }
 if(vK==8||vK==11) o+=em; gl_FragColor=vec4(fin(o,vP),1.); }` });
  matD = new T.ShaderMaterial({ side: T.DoubleSide, colorWrite: false, vertexShader: 'void main(){gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position.xyz,1.);}', fragmentShader: 'void main(){}' });
}
