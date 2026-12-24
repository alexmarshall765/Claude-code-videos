import * as T from 'three';
import { META, blob, inflate, clamp } from './data.js';
import { U, X0, Y0, YT, EXT, COMMON, HEIGHT, ORTHO, SEASON, mat } from './glsl.js';
export const NH = 3073, CELL = 4.8; let H; export let HS = .04; let WS;
export async function loadTerrain(renderer) {
  const m = META.terr, r = await inflate(blob('terr')), n = m.n, k = n * n, q = new Uint16Array(k); HS = m.step; U.uHs.value = HS;
  for (let i = 0, p = 0; i < n; i++) for (let j = 0; j < n; j++, p++) { const z = r[p] | r[k + p] << 8, d = z >>> 1 ^ -(z & 1), P = i ? j ? q[p - 1] + q[p - n] - q[p - n - 1] : q[p - n] : j ? q[p - 1] : 0; q[p] = P + d; }
  H = q; const t = new Uint16Array(3072 * 3072); for (let i = 0; i < 3072; i++) t.set(q.subarray(i * n, i * n + 3072), i * 3072);
  const tx = new T.DataTexture(t, 3072, 3072, T.RedIntegerFormat, T.UnsignedShortType); tx.internalFormat = 'R16UI'; tx.unpackAlignment = 2; tx.needsUpdate = true; U.tH.value = tx;
  const w = await inflate(blob('water')); for (let i = 0; i < 3072; i++) for (let j = 1, p = i * 3072 + 1; j < 3072; j++, p++) w[p] = w[p] + w[p - 1] & 255; WS = w;
  const tw = new T.DataTexture(w, 3072, 3072, T.RedFormat); tw.magFilter = T.LinearFilter; tw.minFilter = T.LinearFilter; tw.needsUpdate = true; U.tW.value = tw;
}
/** ground height at (x east, n north) */
export function gh(x, n) { let a = (x - X0) / CELL, b = (n - Y0) / CELL; a = clamp(a, 0, 3070.99); b = clamp(b, 0, 3070.99); const i = a | 0, j = b | 0, u = a - i, v = b - j, p = j * NH + i; return ((H[p] * (1 - u) + H[p + 1] * u) * (1 - v) + (H[p + NH] * (1 - u) + H[p + NH + 1] * u) * v) * HS; }
export function isWater(x, n) { const i = clamp((x - X0) / CELL | 0, 0, 3071), j = clamp((n - Y0) / CELL | 0, 0, 3071); return WS[j * 3072 + i] > 132; }

// ---------- photo tiles ----------
export const LV = [{ T: 76.8, M: 192 }, { T: 153.6, M: 96 }, { T: 307.2, M: 48 }, { T: 1228.8, M: 12 }]; let gl, R, N = 8, mask, fbA, fbB, scratch, busy = 0; const done = []; export let pending = 0;
export async function initTiles(renderer, q) {
  R = renderer; gl = R.getContext(); N = q.tiles; const an = gl.getExtension('EXT_texture_filter_anisotropic');
  for (let l = 0; l < 4; l++) {
    const L = LV[l]; L.N = N; L.idx = new Map(); for (const [k, o, n] of META.tiles[l]) L.idx.set(k, [o, n]); L.slot = new Int32Array(N * N).fill(-1); L.want = new Int32Array(N * N).fill(-1); L.fade = new Float32Array(N * N);
    const S = N * 512, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 4, gl.SRGB8_ALPHA8, S, S); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(q.aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); L.tex = t; const tx = new T.Texture(), p = R.properties.get(tx); p.__webglTexture = t; p.__webglInit = true; U['tL' + l].value = tx; if (l === 0 && !q.fine) L.off = true;
  }
  scratch = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, scratch); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.SRGB8_ALPHA8, 512, 512); fbA = gl.createFramebuffer(); fbB = gl.createFramebuffer();
  mask = new T.DataTexture(new Uint8Array(32 * 8), 32, 8, T.RedFormat); mask.needsUpdate = true; U.tM.value = mask;
  const c = document.createElement('canvas'); c.width = c.height = 1536; const x = c.getContext('2d'); await Promise.all(META.tiles[4].map(async ([k, o, n]) => { const b = await bmp(o, n); x.drawImage(b, k % 3 * 512, (k / 3 | 0) * 512); }));
  const ov = new T.CanvasTexture(c); ov.colorSpace = T.SRGBColorSpace; ov.flipY = false; ov.anisotropy = 8; ov.generateMipmaps = true; ov.minFilter = T.LinearMipmapLinearFilter; U.tOv.value = ov; R.state.reset(); return c;
}
import { RAW } from './data.js';
export const bmp = (o, n) => createImageBitmap(new Blob([RAW.subarray(o, o + n)], { type: 'image/avif' }), { colorSpaceConversion: 'none' });
async function fetchTile(l, k) {
  const L = LV[l], e = L.idx.get(k); if (e) return [await bmp(e[0], e[1])];
  if (l === 2) { const x = k % 48, y = k / 48 | 0, P = LV[1], ks = [y * 2 * 96 + x * 2, y * 2 * 96 + x * 2 + 1, (y * 2 + 1) * 96 + x * 2, (y * 2 + 1) * 96 + x * 2 + 1]; return Promise.all(ks.map(q => { const c = P.idx.get(q); return bmp(c[0], c[1]); })); }
}
const has = (l, k) => LV[l].idx.has(k) || (l === 2 && LV[1].idx.has((k / 48 | 0) * 2 * 96 + k % 48 * 2));
function put(l, s, bs) {
  const L = LV[l], X = s % N * 512, Y = (s / N | 0) * 512; gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.activeTexture(gl.TEXTURE0); gl.disable(gl.SCISSOR_TEST);
  const blit = (src, sl, x, y, w, dl, dx, dy, dw) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbA); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, src, sl); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbB); gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, L.tex, dl); gl.blitFramebuffer(x, y, x + w, y + w, dx, dy, dx + dw, dy + dw, gl.COLOR_BUFFER_BIT, gl.LINEAR); };
  if (bs.length === 1) { gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, X, Y, gl.RGBA, gl.UNSIGNED_BYTE, bs[0]); }
  else bs.forEach((b, i) => { gl.bindTexture(gl.TEXTURE_2D, scratch); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, b); blit(scratch, 0, 0, 0, 512, 0, X + (i & 1) * 256, Y + (i >> 1) * 256, 256); });
  for (let m = 1; m < 4; m++) blit(L.tex, m - 1, X >> m - 1, Y >> m - 1, 512 >> m - 1, m, X >> m, Y >> m, 512 >> m); bs.forEach(b => b.close());
}
export function updateTiles(cx, cz, alt, dt, fx, fz) {
  const Q = []; let ch = false;
  for (let l = 0; l < 4; l++) {
    const L = LV[l]; if (L.off) { U.uWin.value[l].set(0, 0, L.T, 0); continue; }
    const sh = Math.min(alt * .9, L.T * N * .3), ox = clamp(Math.round((cx + fx * sh - X0) / L.T - N / 2), 0, L.M - N), oy = clamp(Math.round((cz + fz * sh + YT) / L.T - N / 2), 0, L.M - N); U.uWin.value[l].set(ox, oy, L.T, N);
    for (let j = oy; j < oy + N; j++) for (let i = ox; i < ox + N; i++) {
      const k = j * L.M + i, s = j % N * N + i % N;
      if (L.want[s] !== k) { L.want[s] = k; if (L.slot[s] !== k) L.fade[s] = 0; ch = true; }
      if (L.slot[s] === k) { if (L.fade[s] < 1) { L.fade[s] = Math.min(1, L.fade[s] + dt * 3); ch = true; } }
      else if (has(l, k)) { const d = Math.hypot((i + .5) * L.T + X0 - cx, (j + .5) * L.T - YT - cz); if (l === 0 && alt > 260) continue; Q.push([d / L.T + (l === 0 ? 1.5 : l === 3 ? -6 : l === 2 ? -1 : 0), l, k, s]); }
    }
  }
  pending = Q.length;
  if (Q.length && busy < 8) { Q.sort((a, b) => a[0] - b[0]); for (const [, l, k, s] of Q) { if (busy >= 8) break; const L = LV[l]; L.load ||= new Set(); if (L.load.has(k)) continue; L.load.add(k); busy++; fetchTile(l, k).then(b => done.push([l, k, s, b])).catch(e => { console.warn('tile', l, k, e); L.idx.delete(k); }).finally(() => { busy--; }); } }
  let n = 0; while (done.length && n < 3) { const [l, k, s, b] = done.shift(), L = LV[l]; L.load.delete(k); if (L.want[s] === k) { put(l, s, b); L.slot[s] = k; L.fade[s] = .02; n++; ch = true; } else b.forEach(x => x.close()); }
  if (n) R.state.reset();
  if (ch) { const d = mask.image.data; for (let l = 0; l < 4; l++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const s = j * N + i; d[j * 32 + l * 8 + i] = LV[l].slot[s] === LV[l].want[s] ? LV[l].fade[s] * 255 : 0; } mask.needsUpdate = true; }
}
export const tilesBusy = () => busy + done.length + pending;

// ---------- terrain mesh (quadtree patches that morph between detail levels) ----------
const PN = 32, LEAF = 153.6, LMAX = 5; let mesh, inst, mm = []; const box = new T.Box3(), CAP = 1400;
export function initGround(scene) {
  for (let l = 0; l <= LMAX; l++) { const n = 96 >> l, a = new Float32Array(n * n * 2); mm.push(a); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9; if (!l) { for (let y = j * 32; y <= j * 32 + 32; y += 2) for (let x = i * 32; x <= i * 32 + 32; x += 2) { const v = H[Math.min(y, NH - 1) * NH + Math.min(x, NH - 1)]; if (v < lo) lo = v; if (v > hi) hi = v; } lo = lo * HS - 1; hi = hi * HS + 1; } else { const p = mm[l - 1], m = n * 2; for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = ((j * 2 + v) * m + i * 2 + u) * 2; lo = Math.min(lo, p[q]); hi = Math.max(hi, p[q + 1]); } } a[(j * n + i) * 2] = lo; a[(j * n + i) * 2 + 1] = hi; } }
  const g = new T.InstancedBufferGeometry(), P = [], I = []; for (let j = 0; j <= PN; j++) for (let i = 0; i <= PN; i++) P.push(i / PN, 0, j / PN); for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) { const a = j * (PN + 1) + i; if (i + j & 1) I.push(a, a + PN + 1, a + 1, a + 1, a + PN + 1, a + PN + 2); else I.push(a, a + PN + 1, a + PN + 2, a, a + PN + 2, a + 1); }
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); inst = new T.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); inst.setUsage(T.DynamicDrawUsage); g.setAttribute('aI', inst);
  mesh = new T.Mesh(g, mat({ vertexShader: COMMON + HEIGHT + `attribute vec4 aI; varying vec3 vP;
void main(){ vec2 g=position.xz; vec2 w=aI.xy+g*aI.z; float d=distance(vec3(w.x,hAt(w),w.y),uCam); float k=clamp((d/aI.w-.72)/.24,0.,1.); vec2 f=fract(g*${PN / 2}.)*${(2 / PN)}; w-=f*aI.z*k; vP=vec3(w.x,hAt(w),w.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: COMMON + HEIGHT + ORTHO + SEASON + `varying vec3 vP; uniform sampler2D tW;
void main(){ vec2 p=vP.xz; vec2 dx=dFdx(p),dy=dFdy(p); vec3 c=orthoG(p,dx,dy); float d=distance(vP,uCam);
 vec2 e=vec2(4.8,0.); vec3 N=normalize(vec3(hAt(p-e.xy)-hAt(p+e.xy),9.6,hAt(p-e.yx)-hAt(p+e.yx)));
 float w=(texture(tW,vec2(p.x-X0,YS-p.y)/EXT).r*255.-128.)/8.; float wk=smoothstep(-.6,.6,w+(c.b-c.g)*3.);
 if(d<220.){ vec2 sx=dx+normalize(dx+1e-6)*.35,sy=dy+normalize(dy+1e-6)*.35; vec3 bl=orthoG(p,sx*2.5,sy*2.5); c=clamp(c+(c-bl)*.42*(1.-smoothstep(60.,220.,d)),c*.5,c*1.7+.01); }
 float v=vegOf(c)*(1.-wk); vec3 c0=c; c=season(c,v);
 float nr=1.-smoothstep(25.,110.,d);
 if(nr>0.&&uDet>.5){ vec4 n1=texture(tN,p*.31),n2=texture(tN,p*1.7),n3=texture(tN,p*.043); vec4 n4=texture(tN,p*5.3); float n5=1.-smoothstep(4.,22.,d); float gr=mix(1.,.50+1.0*mix(mix(n1.r,n2.r,.6),n4.r,.4*n5),nr)*(.86+.28*n3.g); float as=mix(1.,.80+.40*mix(n2.b,n1.b,.4),nr)*mix(1.,.74+.52*n4.b,n5)*(.95+.1*n3.g); c*=mix(as,gr,v); }
 float sh=shadow(vP,N); vec3 o=lit(c,N,vP,sh);
 if(wk>.01){ vec3 V=normalize(vP-uCam); float t=uTime*.35; vec2 q=p*.09; vec3 n=vec3((texture(tN,q+vec2(t*.05,t*.02)).a+texture(tN,q*2.7-vec2(t*.06,-t*.03)).a-1.)*.10,1.,(texture(tN,q.yx+vec2(t*.04,-t*.05)).a+texture(tN,q.yx*2.3+vec2(t*.05,t*.02)).a-1.)*.10); n=normalize(mix(vec3(0,1,0),n,exp(-d*.0012)));
  vec3 r=reflect(V,n); r.y=abs(r.y); float F=.03+.97*pow(1.-max(dot(-V,n),0.),5.); vec3 deep=c0*.42+vec3(.012,.022,.018); vec3 W=lit(deep,vec3(0,1,0),vP,mix(1.,sh,.6)); W=mix(W,sky(r),F); W+=uSunC*pow(max(dot(r,uSun),0.),420.)*4.*sh; o=mix(o,W,wk); }
 gl_FragColor=vec4(fin(o,vP),1.); }` })); mesh.frustumCulled = false; scene.add(mesh);
  // plain land outside the mapped square
  const far = new T.Mesh(new T.RingGeometry(EXT * .5, 60000, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), mat({ vertexShader: `varying vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`, fragmentShader: COMMON + `varying vec3 vP; void main(){ vec3 c=mix(vec3(.20,.17,.11),vec3(.10,.17,.05),uGreen); gl_FragColor=vec4(fin(lit(c,vec3(0,1,0),vP,1.),vP),1.); }` }));
  { const h = EXT / 2, s = 6e4, cx = X0 + h, cz = -(Y0 + h), P2 = []; for (const [a, b, c, d] of [[-s, -s, s, -h], [-s, h, s, s], [-s, -h, -h, h], [h, -h, s, h]]) P2.push(a, 0, b, a, 0, d, c, 0, d, a, 0, b, c, 0, d, c, 0, b); far.geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(P2, 3)); far.position.set(cx, 74, cz); far.frustumCulled = false; scene.add(far); }
  return mesh;
}
export function updateGround(cam, fr, range) {
  let n = 0; const a = inst.array, c = cam.position; const vis = (l, i, j) => { const s = LEAF * (1 << l), k = (j * (96 >> l) + i) * 2, x = X0 + i * s, z1 = -(Y0 + j * s); box.min.set(x, mm[l][k], z1 - s); box.max.set(x + s, mm[l][k + 1], z1); return fr.intersectsBox(box); };
  const rec = (l, i, j) => { if (!vis(l, i, j)) return; const s = LEAF * (1 << l), r = range * (1 << l) * .5; if (l > 0 && box.distanceToPoint(c) < r) { rec(l - 1, i * 2, j * 2); rec(l - 1, i * 2 + 1, j * 2); rec(l - 1, i * 2, j * 2 + 1); rec(l - 1, i * 2 + 1, j * 2 + 1); } else if (n < CAP) { a[n * 4] = X0 + i * s; a[n * 4 + 1] = -(Y0 + j * s) - s; a[n * 4 + 2] = s; a[n * 4 + 3] = range * (1 << l); n++; } };
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) rec(LMAX, i, j); mesh.geometry.instanceCount = n; inst.needsUpdate = true; return n;
}
/** tiling noise: r grass, g soft, b grain, a waves */
export function noiseTex() {
  const n = 512, d = new Uint8Array(n * n * 4), lay = (o, w) => { const f = new Float32Array(n * n); let am = 0; o.forEach(([c, a], q) => { const g = new Float32Array(c * c); for (let i = 0; i < c * c; i++) g[i] = Math.random(); am += a; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x * c / n, Y = y * c / n, i = X | 0, j = Y | 0; let u = X - i, v = Y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const I = (i + 1) % c, J = (j + 1) % c; f[y * n + x] += a * ((g[j * c + i] * (1 - u) + g[j * c + I] * u) * (1 - v) + (g[J * c + i] * (1 - u) + g[J * c + I] * u) * v); } }); let lo = 1e9, hi = -1e9; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < n * n; i++) d[i * 4 + w] = (f[i] - lo) / (hi - lo) * 255; };
  lay([[256, 1], [128, .8], [512, .8], [32, .4]], 0); lay([[4, 1], [8, .7], [16, .4]], 1); lay([[512, 1], [256, .5]], 2); lay([[8, 1], [16, .6], [32, .35], [64, .18]], 3);
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; U.tN.value = t;
}
