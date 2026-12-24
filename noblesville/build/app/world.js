import * as T from 'three';
import { U, COMMON, X0, Y0, EXT, mat } from './glsl.js';
import { clamp } from './data.js';
// ---------- sky dome, sun and light colours ----------
let dome; export const sunDir = new T.Vector3(); export let night = 0;
export function initSky(scene) {
  dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), mat({ side: T.BackSide, depthWrite: false, depthTest: false, uniforms: { uCl: U.uCl = { value: 1 } }, vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: COMMON + `varying vec3 vD; uniform float uCl;
float fb(vec2 p){ return texture(tN,p).a*.55+texture(tN,p*2.3+.3).a*.28+texture(tN,p*5.7+.1).a*.17; }
void main(){ vec3 d=normalize(vD); vec3 c=sky(d); float s=dot(d,uSun); c+=uSunC*smoothstep(.99985,.99993,s)*30.*(1.-uNight);
 if(d.y>.015){ vec2 p=d.xz/(d.y+.12)*.055+uTime*vec2(.00035,.0001); float n=fb(p); float cv=smoothstep(.50,.78,n)*smoothstep(.015,.16,d.y)*uCl; float lt=fb(p+uSun.xz*.012); vec3 cc=uAmb*1.1+uSunC*(.34+.5*clamp((n-lt)*3.+.5,0.,1.))+uSunC*pow(max(s,0.),6.)*.35; cc=mix(cc,uHor*1.1,.18); c=mix(c,cc,cv*.86); }
 if(uNight>.2&&d.y>0.){ vec2 q=vec2(atan(d.z,d.x)*120.,asin(d.y)*160.); vec2 i=floor(q); float r=h21(i); vec2 o=vec2(h21(i+3.),h21(i+9.))-.5; float st=step(.965,r)*smoothstep(.22,.0,length(fract(q)-.5-o*.6)); c+=st*uNight*fract(r*91.)*.6*smoothstep(0.,.25,d.y); vec3 M=normalize(vec3(-.45,.55,-.6)); float m=dot(d,M); c+=vec3(.9,.92,1.)*smoothstep(.99990,.99996,m)*uNight*2.5; }
 c*=uExp; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.); }` })); dome.frustumCulled = false; dome.renderOrder = 10; dome.material.depthTest = true; dome.material.depthFunc = T.LessEqualDepth; scene.add(dome);
}
const mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), ss = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
/** h = local clock hour. Sun track for 40 N; the default 13.6 h matches the light in the aerial photos */
export function setSun(h, summer) {
  const dec = (summer ? 14 : 1) * Math.PI / 180, lat = 40.045 * Math.PI / 180, H = (h - 13.73) * 15 * Math.PI / 180, sy = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), e = -Math.cos(dec) * Math.sin(H), n = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H);
  sunDir.set(e, sy, -n).normalize(); const y = sunDir.y; night = 1 - ss(-.13, .06, y); const low = 1 - ss(.02, .42, y), day = ss(-.06, .16, y);
  const sc = mixc([1.0, .95, .86], [1.0, .50, .20], low * low), si = 2.45 * ss(-.03, .22, y); if (y < -.02) { U.uSun.value.set(-.45, .55, -.6).normalize(); } else U.uSun.value.copy(sunDir).setY(Math.max(sunDir.y, .035)).normalize();
  const moon = night > .8 ? .05 : 0; U.uSunC.value.set(sc[0] * si + moon * .7, sc[1] * si + moon * .8, sc[2] * si + moon);
  const z = mixc([.004, .007, .018], mixc([.155, .33, .74], [.10, .16, .36], low), day), hz = mixc([.012, .016, .03], mixc([.62, .75, .92], [.95, .55, .30], low * low * .9), day); U.uZen.value.set(...z); U.uHor.value.set(...hz);
  const a = mixc([.040, .050, .085], mixc([.50, .60, .77], [.42, .40, .46], low), day), g = mixc([.026, .026, .030], mixc([.37, .345, .295], [.20, .15, .12], low), day); U.uAmb.value.set(...a); U.uGnd.value.set(...g); U.uNight.value = night; U.uExp.value = .42 + .42 * low * day + 1.2 * night;
}
// ---------- cascaded sun shadows ----------
const CSM = []; let quadOk = true;
export function initShadows(size) { const S = [U.uS0, U.uS1, U.uS2]; for (let i = 0; i < 3; i++) { const rt = new T.WebGLRenderTarget(size, size, { depthBuffer: true, generateMipmaps: false }); const d = rt.depthTexture = new T.DepthTexture(size, size, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; S[i].value = d; CSM.push({ rt, cam: new T.OrthographicCamera(-1, 1, 1, -1, .1, 1), n: 0, k: '' }); } }
const v = new T.Vector3(), rgt = new T.Vector3(), up = new T.Vector3(), rot = new T.Matrix4();
export function renderShadows(r, sc, cam, agl, frame, size) {
  const base = clamp(agl * 1.1, 0, 900), R = [Math.max(28, base * .55), Math.max(130, base * 1.3), Math.max(620, base * 3.2)]; const L = U.uSun.value; let did = false;
  rot.lookAt(L, v.set(0, 0, 0), up.set(0, 1, 0)); const e = rot.elements; rgt.set(e[0], e[1], e[2]); up.set(e[4], e[5], e[6]); const fw = new T.Vector3(); cam.getWorldDirection(fw); const gy = cam.position.y - agl;
  for (let i = 0; i < 3; i++) {
    const c = CSM[i], rq = Math.pow(1.25, Math.ceil(Math.log(R[i]) / Math.log(1.25))), px = 2 * rq / size, C = new T.Vector3(cam.position.x + fw.x * rq * .62, gy + 4, cam.position.z + fw.z * rq * .62); const a = Math.round(C.dot(rgt) / px / 8) * px * 8, b = Math.round(C.dot(up) / px / 8) * px * 8, d = Math.round(C.dot(L) / 8) * 8; const key = [a, b, d, rq, L.x.toFixed(4), L.y.toFixed(4)].join(); if (i > 0 && c.k === key && frame - c.f < 40 || (i > 0 && frame % (i * 2) !== 0 && c.k)) continue;
    C.set(0, 0, 0).addScaledVector(rgt, a).addScaledVector(up, b).addScaledVector(L, d); const D = rq * 1.4 + 160; c.cam.left = -rq; c.cam.right = rq; c.cam.top = rq; c.cam.bottom = -rq; c.cam.near = 0; c.cam.far = 2 * D; c.cam.position.copy(C).addScaledVector(L, D); c.cam.up.copy(up); c.cam.lookAt(C); c.cam.updateMatrixWorld(); c.cam.updateProjectionMatrix(); r.setRenderTarget(c.rt); r.clear(true, true, false); r.render(sc, c.cam); U.uCsm.value[i].multiplyMatrices(c.cam.projectionMatrix, c.cam.matrixWorldInverse); U.uCsR.value.setComponent(i, rq); c.k = key; c.f = frame; did = true;
  }
  if (did) r.setRenderTarget(null);
}
