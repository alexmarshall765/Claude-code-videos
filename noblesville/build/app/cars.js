import * as T from 'three';
import { U, COMMON, X0, Y0, mat } from './glsl.js';
import { clamp, streams, META } from './data.js';
import { gh } from './ground.js';
import { segs, nearest, roadY } from './roads.js';
const lerp = (a, b, t) => a + (b - a) * t;
// lofted car body: paint flag in aM (0 paint, 1 glass, 2 rubber/trim, 3 head lamp, 4 tail lamp, 5 hub)
export function carGeo(k = 0, lo = false) {
  const P = [], M = [], tri = (a, b, c, m) => { P.push(...a, ...b, ...c); M.push(m, m, m); }, quad = (a, b, c, d, m) => { tri(a, b, c, m); tri(a, c, d, m); };
  const suv = k === 1, B = suv ? [[2.3, .74, .42, .72], [2.2, .88, .28, .92], [1.5, .95, .26, 1.04], [.95, .96, .26, 1.08], [-1.6, .96, .26, 1.12], [-2.2, .93, .30, 1.10], [-2.34, .84, .42, 1.0]] : [[2.3, .70, .34, .56], [2.18, .84, .22, .70], [1.55, .90, .20, .81], [.95, .91, .20, .90], [-1.25, .91, .20, .94], [-1.95, .89, .22, .96], [-2.22, .82, .30, .90], [-2.3, .74, .42, .80]];
  const ring = ([z, w, a, b]) => [[-w * .9, a, z], [-w, a + (b - a) * .35, z], [-w * .99, a + (b - a) * .72, z], [-w * .90, b, z], [0, b + .025, z], [w * .90, b, z], [w * .99, a + (b - a) * .72, z], [w, a + (b - a) * .35, z], [w * .9, a, z]];
  for (let i = 0; i < B.length - 1; i++) { const a = ring(B[i]), b = ring(B[i + 1]); for (let j = 0; j < 8; j++) quad(a[j], a[j + 1], b[j + 1], b[j], 0); } for (const [r, s] of [[ring(B[0]), 1], [ring(B[B.length - 1]), -1]]) for (let j = 1; j < 8; j++) s > 0 ? tri(r[0], r[j], r[j + 1], 0) : tri(r[0], r[j + 1], r[j], 0);
  const C = suv ? [[1.02, 1.07], [.35, 1.68], [-1.75, 1.70], [-2.16, 1.12]] : [[1.0, .89], [.22, 1.40], [-.95, 1.42], [-1.72, .95]], wb = suv ? .88 : .82, wt = suv ? .72 : .60, c = C.map(([z, y], i) => { const w = i === 0 || i === 3 ? wb : wt; return [[-w, y, z], [w, y, z]]; }), by = (suv ? 1.08 : .92);
  quad(c[0][0], c[0][1], c[1][1], c[1][0], 1); quad(c[1][0], c[1][1], c[2][1], c[2][0], 0); quad(c[2][0], c[2][1], c[3][1], c[3][0], 1); for (const s of [0, 1]) { const x = s ? wb : -wb, z1 = C[1][0], z2 = C[2][0], a = c[0][s], b = c[1][s], d = c[2][s], e = c[3][s], m1 = [x, by, z1], m2 = [x, by, z2]; tri(a, b, m1, 1); quad(m1, b, d, m2, 1); tri(m2, d, e, 1); const zc = (z1 + z2) / 2, o = s ? .012 : -.012; quad([x + o, by, zc + .05], [b[0] + o, b[1], zc + .05], [b[0] + o, b[1], zc - .05], [x + o, by, zc - .05], 0); }
  const box = (x, y, z, w, h, d, m) => { const v = (i, j, l) => [x + i * w / 2, y + j * h / 2, z + l * d / 2]; quad(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), m); quad(v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), m); quad(v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1), m); quad(v(1, -1, 1), v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), m); quad(v(-1, -1, -1), v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), m); };
  if (!lo) { const y = suv ? .86 : .66; for (const s of [-1, 1]) { box(s * .62, y, 2.2, .36, .12, .16, 3); box(s * .66, y + .1, -2.24, .28, .16, .12, 4); box(s * (wb + .10), by + .06, .72, .16, .12, .10, 0); } box(0, .34, 2.24, 1.2, .16, .14, 2); box(0, .38, -2.28, 1.1, .16, .08, 2); box(0, .24, 0, 1.6, .16, 3.6, 2); } else box(0, .2, 0, 1.75, .36, 3.4, 2);
  const R = suv ? .38 : .33; if (!lo) for (const z of [1.38, -1.36]) for (const s of [-1, 1]) for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832, b = (i + 1) / 14 * 6.2832, x0 = s * .70, x1 = s * .93, p = (x, t, r) => [x, R + Math.sin(t) * r, z + Math.cos(t) * r]; quad(p(x0, a, R), p(x1, a, R), p(x1, b, R), p(x0, b, R), 2); quad(p(x1, a, R), p(x1, a, R * .64), p(x1, b, R * .64), p(x1, b, R), 2); tri([x1 - s * .02, R, z], p(x1, a, R * .64), p(x1, b, R * .64), 5); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aM', new T.Float32BufferAttribute(M, 1)); g.computeVertexNormals(); return g;
}
export const carMat = (on = 1) => mat({ side: T.DoubleSide, uniforms: { uOn: { value: on }, uCol: { value: new T.Color(.55, .03, .02) } }, vertexShader: `attribute float aM; varying float vM; varying vec3 vP,vN,vC; uniform vec3 uCol; void main(){ mat4 m=modelMatrix; vC=uCol;
#ifdef USE_INSTANCING
 m=m*instanceMatrix;
#endif
#ifdef USE_INSTANCING_COLOR
 vC=instanceColor;
#endif
 vec4 p=m*vec4(position,1.); vP=p.xyz; vN=mat3(m)*normal; vM=aM; gl_Position=projectionMatrix*viewMatrix*p; }`, fragmentShader: COMMON + `uniform float uOn; varying float vM; varying vec3 vP,vN,vC; void main(){ vec3 N=normalize(vN); vec3 V=normalize(vP-uCam); if(dot(N,V)>0.) N=-N; int m=int(vM+.5); vec3 c=m==0?vC:m==1?vec3(.012,.014,.016):m==2?vec3(.018):m==5?vec3(.35):m==3?vec3(.8):vec3(.35,.01,.01); float sh=shadow(vP,N); vec3 o=lit(c,N,vP,sh); if(m<2||m==5){ vec3 r=reflect(V,N); float F=.04+.96*pow(1.-max(dot(-V,N),0.),5.); F=m==1?F+.06:F*.8+.02; vec3 e=r.y>0.?sky(r):uHor*.25; o=mix(o,e,F)+uSunC*pow(max(dot(r,uSun),0.),m==5?40.:350.)*(m==5?.4:2.5)*sh; } if(m==3) o+=vec3(1.,.93,.78)*uNight*7.*uOn; if(m==4) o+=vec3(1.,.03,.02)*(.08+uNight*2.*uOn); gl_FragColor=vec4(fin(o,vP),1.); }` });
const depth = () => new T.ShaderMaterial({ side: T.DoubleSide, colorWrite: false, vertexShader: `void main(){ mat4 m=modelMatrix;
#ifdef USE_INSTANCING
 m=m*instanceMatrix;
#endif
 gl_Position=projectionMatrix*viewMatrix*m*vec4(position,1.); }`, fragmentShader: 'void main(){}' });
const COL = [[.62, .62, .62], [.03, .033, .038], [.32, .015, .015], [.02, .07, .22], [.85, .85, .84], [.16, .17, .185], [.02, .08, .05], [.30, .27, .21], [.008, .008, .009], [.26, .28, .30], [.75, .75, .76], [.05, .055, .065]], SPD = [29, 25, 19, 17, 14, 10.5];
const NC = 90, cars = []; const nodes = new Map(), key = (x, y) => Math.round(x * 2) * 65536 + Math.round(y * 2), M = [], S = []; const dm = new T.Object3D(); dm.rotation.order = 'YXZ';
export function initTraffic(scene, sh) { for (const s of segs) { if (s.c > 5 || s.len < 6) continue; const p = s.p, n = p.length; s.k0 = key(p[0], p[1]); s.k1 = key(p[n - 2], p[n - 1]); for (const [k, e] of [[s.k0, 0], [s.k1, 1]]) { let a = nodes.get(k); if (!a) nodes.set(k, a = []); a.push([s, e]); } } const m = carMat(), d = depth(), c = new T.Color(); for (let k = 0; k < 2; k++) { const g = carGeo(k), a = new T.InstancedMesh(g, m, NC), b = new T.InstancedMesh(g, d, NC); b.instanceMatrix = a.instanceMatrix; a.frustumCulled = b.frustumCulled = false; for (let i = 0; i < NC; i++) { cars.push({ s: null, t: 0, d: 1, v: 10, k, i, tilt: 0 }); a.setColorAt(i, c.setRGB(...COL[(i * 7 + k * 3) % COL.length])); } scene.add(a); sh.add(b); M.push(a); S.push(b); } }
function spawn(c, x, y, first) { for (let t = 0; t < 8; t++) { const a = Math.random() * 6.283, r = (first ? 25 : 220) + Math.random() * 700, h = nearest(x + Math.cos(a) * r, y + Math.sin(a) * r, 60, 5); if (h && h.s.k0 !== undefined && (h.s.c < 5 || Math.random() < .35)) { c.s = h.s; c.t = h.s.cum[h.k] + Math.random() * 5; c.d = h.s.ow || Math.random() < .5 ? 1 : -1; c.v = SPD[h.s.c] * (.8 + Math.random() * .3); return; } } c.s = null; }
let boot = true; export const HW = [0, 0, 3.2, 2.6, 1.9, 1.75];
export function updateTraffic(dt, px, py, me) {
  for (const c of cars) {
    if (!c.s) { spawn(c, px, py, boot); if (!c.s) { dm.position.set(0, -500, 0); dm.updateMatrix(); M[c.k].setMatrixAt(c.i, dm.matrix); continue; } }
    let s = c.s; c.stop = false; for (const o of cars) if (o !== c && o.s && c.dx !== undefined && o.dx !== undefined) { const ex = o.x - c.x, ey = o.y - c.y; if (ex > 14 || ex < -14 || ey > 14 || ey < -14) continue; const al = ex * c.dx + ey * c.dy, la = Math.abs(ex * c.dy - ey * c.dx); if (al > 0 && al < 8.5 && la < 1.7 && o.dx * c.dx + o.dy * c.dy > .3) { c.stop = true; break; } if (Math.abs(al) < 3 && la < 1.2 && o.i + o.k * 1000 < c.i + c.k * 1000) { c.s = null; break; } } if (!c.s) continue; if (c.stop) c.b = lerp(c.b ?? 1, .15, Math.min(1, dt * 5)); else if (me && Math.hypot(c.x + c.dx * 6 - me[0], c.y + c.dy * 6 - me[1]) < 5.5) c.b = 0; else c.b = lerp(c.b ?? 1, 1, dt * 1.5); c.t += c.v * c.b * c.d * dt;
    if (c.t > s.len || c.t < 0) { const k = c.t < 0 ? s.k0 : s.k1, o = (nodes.get(k) || []).filter(q => q[0] !== s && !(q[0].ow && q[1] === 1)); if (!o.length) { if (s.ow) { c.s = null; continue; } c.d *= -1; c.t = clamp(c.t, 0, s.len); } else { const q = o[Math.random() * o.length | 0]; s = c.s = q[0]; c.d = q[1] ? -1 : 1; c.t = q[1] ? s.len : 0; c.v = SPD[s.c] * (.8 + Math.random() * .3); } }
    let k = 0; const u = s.cum; while (k < u.length - 2 && u[k + 1] < c.t) k++; const f = (c.t - u[k]) / (u[k + 1] - u[k] || 1), p = s.p, ax = p[k * 2], ay = p[k * 2 + 1], bx = p[k * 2 + 2], by = p[k * 2 + 3]; let dx = bx - ax, dy = by - ay; const L = Math.hypot(dx, dy) || 1; dx = dx / L * c.d; dy = dy / L * c.d;
    if (c.dx === undefined || Math.hypot(ax - c.x, ay - c.y) > 400) { c.dx = dx; c.dy = dy; } const r = 1 - Math.exp(-dt * 6); c.dx = lerp(c.dx, dx, r); c.dy = lerp(c.dy, dy, r); const n = Math.hypot(c.dx, c.dy) || 1, o = s.ow ? 1.7 * (c.i % 2 ? 1 : -1) * (s.c < 4 ? 1 : 0) : HW[s.c], x = lerp(ax, bx, f) + c.dy / n * o, y = lerp(ay, by, f) - c.dx / n * o; c.x = x; c.y = y;
    if (Math.abs(x - px) + Math.abs(y - py) > 1500) { c.s = null; continue; } const h1 = roadY(x + c.dx * 1.4, y + c.dy * 1.4, s.br), h0 = roadY(x - c.dx * 1.4, y - c.dy * 1.4, s.br); dm.position.set(x, (h0 + h1) / 2 + .02, -y); dm.rotation.set(-Math.atan2(h1 - h0, 2.8), Math.atan2(c.dx, -c.dy), 0); dm.updateMatrix(); M[c.k].setMatrixAt(c.i, dm.matrix);
  } boot = false; for (const m of M) m.instanceMatrix.needsUpdate = true; for (const m of S) m.instanceMatrix.needsUpdate = true;
}
export function resetTraffic() { for (const c of cars) c.s = null; boot = true; }
export function hero(scene, sh) { const g = carGeo(0), a = new T.Mesh(g, carMat()), b = new T.Mesh(g, depth()); a.rotation.order = b.rotation.order = 'YXZ'; scene.add(a); sh.add(b); a.visible = b.visible = false; return { a, b, vis(v) { a.visible = b.visible = v; } }; }

// ---------- parked cars, where the LiDAR survey found them ----------
const PCN = 24, PCS = 614.4, PN = 520, PF = 2400; let pd, pst, pm, plx = 1e9, ply = 1e9; const plist = [];
export async function initParked(scene, sh) {
  if (!META.c) return; pd = await streams('c'); pst = new Uint32Array(PCN * PCN + 1); for (let i = 0; i < PCN * PCN; i++) pst[i + 1] = pst[i] + pd.cc[i]; const m = carMat(0), d = depth(), c = new T.Color();
  pm = [0, 1].map(k => [false, true].map(lo => { const g = carGeo(k, lo), n = lo ? PF : PN, a = new T.InstancedMesh(g, m, n); a.setColorAt(0, c); a.frustumCulled = false; a.count = 0; scene.add(a); if (!lo) { const b = new T.InstancedMesh(g, d, n); b.instanceMatrix = a.instanceMatrix; b.frustumCulled = false; b.count = 0; sh.add(b); a.userData.s = b; } return a; }));
}
export function updateParked(x, y, agl, q) {
  if (!pm || Math.hypot(x - plx, y - ply) < 12) return; plx = x; ply = y; plist.length = 0; const n = [[0, 0], [0, 0]], R1 = q.treeNear * 1.1, R2 = clamp(q.near, 300, 620), c = new T.Color(), pal = META.c.pal; const i0 = clamp((x - R2 - X0) / PCS | 0, 0, PCN - 1), i1 = clamp((x + R2 - X0) / PCS | 0, 0, PCN - 1), j0 = clamp((y - R2 - Y0) / PCS | 0, 0, PCN - 1), j1 = clamp((y + R2 - Y0) / PCS | 0, 0, PCN - 1);
  if (agl < 500) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let e = pst[j * PCN + i]; e < pst[j * PCN + i + 1]; e++) {
    const px = X0 + i * PCS + pd.x[e] / 32, py = Y0 + j * PCS + pd.y[e] / 32, r = Math.hypot(px - x, py - y); if (r > R2) continue; if (pd.f === undefined) pd.f = new Uint8Array(pd.x.length); if (!pd.f[e]) { const h = nearest(px, py, 5, 4); pd.f[e] = h && h.d < (h.s.ow ? 4.2 : 3.4) ? 2 : 1; } if (pd.f[e] === 2) continue;
    const s = pd.k[e] >> 4, lo = r > R1 ? 1 : 0, me = pm[s][lo]; if (n[s][lo] >= (lo ? PF : PN)) continue; const a = (pd.a[e] & 127) / 128 * Math.PI + (pd.a[e] > 127 ? Math.PI : 0), dx = Math.cos(a), dy = Math.sin(a), h1 = roadY(px + dx * 1.4, py + dy * 1.4, 0), h0 = roadY(px - dx * 1.4, py - dy * 1.4, 0); dm.position.set(px, (h0 + h1) / 2 + .02, -py); dm.rotation.set(-Math.atan2(h1 - h0, 2.8), Math.atan2(dx, -dy), 0); dm.updateMatrix(); const w = n[s][lo]++; me.setMatrixAt(w, dm.matrix); const p = pal[pd.k[e] & 15]; me.setColorAt(w, c.setRGB((p[0] / 255) ** 2.2, (p[1] / 255) ** 2.2, (p[2] / 255) ** 2.2)); if (r < 45) for (const o of [1.3, 0, -1.3]) plist.push(px + dx * o, py + dy * o);
  }
  pm.forEach((g, s) => g.forEach((m, l) => { m.count = n[s][l]; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; if (m.userData.s) m.userData.s.count = n[s][l]; }));
}
export function parkedNear(x, y, f) { for (let i = 0; i < plist.length; i += 2) if (Math.abs(plist[i] - x) < 2.5 && Math.abs(plist[i + 1] - y) < 2.5) f(plist[i], plist[i + 1]); }
