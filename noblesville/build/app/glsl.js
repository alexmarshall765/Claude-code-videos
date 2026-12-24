import * as T from 'three';
import { META } from './data.js';
export const X0 = -5990.4, Y0 = -7168, EXT = 14745.6, YT = Y0 + EXT; // world: x east, y up (NAVD88 m - 160), z = -north
export const U = { // uniforms shared by every material
  uSun: { value: new T.Vector3(0, 1, 0) }, uSunC: { value: new T.Vector3() }, uAmb: { value: new T.Vector3() }, uGnd: { value: new T.Vector3() }, uZen: { value: new T.Vector3() }, uHor: { value: new T.Vector3() }, uNight: { value: 0 },
  uTime: { value: 0 }, uTod: { value: 12 }, uCam: { value: new T.Vector3() }, uFog: { value: 1.3e-4 }, uExp: { value: 1 }, uGreen: { value: 1 }, uDet: { value: 1 },
  uCsm: { value: [new T.Matrix4(), new T.Matrix4(), new T.Matrix4()] }, uCsR: { value: new T.Vector3(1, 1, 1) }, uS0: { value: null }, uS1: { value: null }, uS2: { value: null }, uShOn: { value: 1 },
  tH: { value: null }, tW: { value: null }, tN: { value: null }, tL0: { value: null }, tL1: { value: null }, tL2: { value: null }, tL3: { value: null }, tOv: { value: null }, tM: { value: null },
  uWin: { value: [new T.Vector4(), new T.Vector4(), new T.Vector4(), new T.Vector4()] }, uHs: { value: .04 }
};
export const COMMON = `
#define X0 ${X0.toFixed(1)}
#define YT ${YT.toFixed(1)}
#define EXT ${EXT.toFixed(1)}
#define YS ${(-Y0).toFixed(1)} // distance from the south edge = YS - z
uniform vec3 uSun,uSunC,uAmb,uGnd,uZen,uHor,uCam,uCsR; uniform float uNight,uTime,uFog,uExp,uGreen,uShOn,uDet; uniform mat4 uCsm[3];
uniform sampler2DShadow uS0,uS1,uS2; uniform sampler2D tN;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 toLin(vec3 c){return pow(c,vec3(2.2));}
vec3 sky(vec3 d){float y=max(d.y,0.);vec3 c=mix(uHor,uZen,pow(smoothstep(0.,.62,y),.62));float s=max(dot(d,uSun),0.);c+=uSunC*(.10*pow(s,8.)+.22*pow(s,64.))*(1.-uNight);return c;}
vec3 amb(vec3 N){return mix(uGnd,uAmb,N.y*.5+.5);}
float pcf(sampler2DShadow s,vec3 c){float r=1./2048.;float a=0.;for(int i=0;i<4;i++){vec2 o=vec2(i&1,i>>1)*1.5-.75;a+=texture(s,vec3(c.xy+o*r,c.z));}return a*.25;}
float shadow(vec3 p,vec3 N){ if(uShOn<.5) return 1.; float d=distance(p.xz,uCam.xz)+abs(p.y-uCam.y)*.3; float e=1.; vec3 q;
 for(int i=0;i<3;i++){ float R=uCsR[i]; vec4 c=uCsm[i]*vec4(p+N*(R*.0011+.02),1.); q=c.xyz*.5+.5; vec2 m=abs(q.xy-.5); if(max(m.x,m.y)<.49&&q.z<1.&&q.z>0.){ q.z-=.00035; e=i==0?pcf(uS0,q):i==1?pcf(uS1,q):pcf(uS2,q); if(i==2) e=mix(e,1.,smoothstep(.36,.49,max(m.x,m.y))); return e; } }
 return 1.; }
vec3 lit(vec3 alb,vec3 N,vec3 p,float sh){return alb*(uSunC*max(dot(N,uSun),0.)*sh+amb(N));}
vec3 fin(vec3 c,vec3 p){ vec3 v=p-uCam;float d=length(v);v/=max(d,1e-3); float hf=exp(-max(uCam.y+v.y*min(d,3000.)*.5-60.,0.)*.0011); float f=1.-exp(-d*uFog*hf); vec3 fc=mix(uHor,sky(vec3(v.x,abs(v.y)*.4+.02,v.z)),.5); c=mix(c,fc,f);
 c*=uExp; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
`;
export const HEIGHT = `
uniform usampler2D tH; uniform float uHs;
float hf(ivec2 i){return float(texelFetch(tH,clamp(i,ivec2(0),ivec2(3071)),0).r)*uHs;}
float hAt(vec2 xz){vec2 g=vec2(xz.x-X0,YS-xz.y)/4.8;vec2 f=fract(g);ivec2 i=ivec2(floor(g));return mix(mix(hf(i),hf(i+ivec2(1,0)),f.x),mix(hf(i+ivec2(0,1)),hf(i+ivec2(1,1)),f.x),f.y);}
`;
// aerial photo lookup by world position, from a camera-centred set of tile levels
export const ORTHO = `
uniform sampler2D tL0,tL1,tL2,tL3,tOv,tM; uniform vec4 uWin[4];
float rdy(int l,vec2 q){vec4 w=uWin[l];vec2 t=q/w.z-w.xy;if(min(t.x,t.y)<0.||max(t.x,t.y)>=w.w)return 0.;vec2 e=min(t,w.w-t);ivec2 s=ivec2(mod(floor(q/w.z),w.w));return texelFetch(tM,ivec2(s.x+l*8,s.y),0).r*smoothstep(.02,.3,min(e.x,e.y));}
vec4 lvl(int l,vec2 q,vec2 dx,vec2 dy){vec4 w=uWin[l];float k=1./(w.z*w.w);vec2 u=q*k;dx*=k;dy*=k;return l==0?textureGrad(tL0,u,dx,dy):l==1?textureGrad(tL1,u,dx,dy):l==2?textureGrad(tL2,u,dx,dy):textureGrad(tL3,u,dx,dy);}
vec3 orthoG(vec2 xz,vec2 dx,vec2 dy){vec2 q=clamp(vec2(xz.x-X0,xz.y+YT),vec2(1.),vec2(EXT-1.));float a=length(dx),b=length(dy);float s=max(min(a,b),max(a,b)/8.);
 vec3 c=vec3(0.);float al=0.;for(int l=0;l<4;l++){float r=uWin[l].z/512.;if(r*5.<s) continue;float m=rdy(l,q);if(m>0.){c+=(1.-al)*m*lvl(l,q,dx,dy).rgb;al+=(1.-al)*m;if(al>.995)break;}}
 if(al<.995) c+=(1.-al)*textureGrad(tOv,q/EXT,dx/EXT,dy/EXT).rgb; return c;}
`;
// dormant early-spring lawns and fields -> growing-season colour
export const SEASON = `
float vegOf(vec3 c){vec3 s=pow(c,vec3(1./2.2));float y=(min(s.r,s.g)-s.b)/(s.r+s.g+s.b+.02);float r=(s.r-s.g)/(s.r+s.g+s.b+.02);return smoothstep(.028,.075,y)*(1.-smoothstep(.055,.10,r));}
vec3 season(vec3 c,float v){float l=dot(c,vec3(.3,.6,.1));vec3 g=l*mix(vec3(.62,1.12,.26),vec3(.80,1.10,.34),smoothstep(.05,.3,l));return mix(c,g*1.05,v*uGreen*.82);}
`;
export const mat = (o) => new T.ShaderMaterial({ ...o, uniforms: { ...U, ...(o.uniforms || {}) } });
