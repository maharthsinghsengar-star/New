import { ART, THREE, clamp, lerp, smooth, n2, fbm, hash, hash2 } from './util.js';
import { L, U, NOISE, patch } from './assets.js';
import * as R from './road.js';

export const CH = 64;
const TILE = 'const float TILE[12]=float[12](4.,3.2,8.,6.4,4.,3.2,8.,3.2,4.,4.,4.,4.);\n';
const HEAD = `uniform highp sampler2DArray tA,tB;varying vec2 vSD;varying vec3 vWP;uniform float uTime,uWet,uCloud;` + TILE;
const FRAME = `
mat3 cot(vec3 N,vec3 p,vec2 uv){vec3 a=dFdx(p),b=dFdy(p);vec2 c=dFdx(uv),d=dFdy(uv);vec3 q=cross(b,N),r=cross(N,a);vec3 T=q*c.x+r*d.x,B=q*c.y+r*d.y;float m=max(dot(T,T),dot(B,B));float s=m==0.?0.:inversesqrt(m);return mat3(T*s,B*s,N);}
float cloudShade(vec3 p){return mix(1.,smoothstep(.28,.62,fbm(p.xz*.0032+uTime*.004)),uCloud);}
`;
const CLOUD = '#include <lights_fragment_end>\n{float cs=cloudShade(vWP);reflectedLight.directDiffuse*=cs;reflectedLight.directSpecular*=cs;}';
const AO = 'reflectedLight.indirectDiffuse*=gAO;reflectedLight.indirectSpecular*=gAO;';
const uni = s => Object.assign(s.uniforms, { tA: U.tA, tB: U.tB, uTime: U.time, uWet: U.wet, uCloud: U.cloud, tRefl: U.tRefl, uReflMat: U.reflMat, uReflOn: U.reflOn, uRain: U.rain });

const DISP_ATTR = `attribute vec2 aSD;attribute vec4 w0,w1;attribute float aAmp;uniform highp sampler2DArray tA;` + TILE;
const DISP = `#include <begin_vertex>
{ float dh=0.; if(aAmp>.001){ for(int i=0;i<8;i++){ float w=i<4?w0[i]:w1[i-4]; if(w>.05){ vec2 q=i==2?vec2(aSD.x,position.y):aSD; dh+=w*(textureLod(tA,vec3(q/TILE[i],float(i)),1.5).a-.5)*(i==2?2.6:(i==5||i==4)?1.1:.7); } } transformed+=normal*dh*aAmp; } }`;

export function terrainMaterial() {
  const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), s => {
    uni(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + DISP_ATTR + 'varying vec4 vW0,vW1;varying vec2 vSD;varying vec3 vWP;varying float vY;')
      .replace('#include <begin_vertex>', DISP + '\nvW0=w0;vW1=w1;vSD=aSD;vY=position.y;vWP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vW0,vW1;varying float vY;' + HEAD + NOISE + FRAME)
      .replace('#include <map_fragment>', `
      vec3 gN=vec3(0.);float gR=0.,gAO=0.,gT=0.;vec3 gC=vec3(0.);float dist=length(vViewPosition);float farK=smoothstep(18.,110.,dist)*.75;
      vec2 cuv=vec2(vSD.x,vY);vec2 g1=dFdx(vSD),g2=dFdy(vSD),c1=dFdx(cuv),c2=dFdy(cuv);
      for(int i=0;i<8;i++){ float w=i<4?vW0[i]:vW1[i-4]; if(w<.03)continue; float t=TILE[i]; vec2 q=(i==2?cuv:vSD)/t,a1=(i==2?c1:g1)/t,a2=(i==2?c2:g2)/t;
        vec4 a=textureGrad(tA,vec3(q,float(i)),a1,a2),n=textureGrad(tB,vec3(q,float(i)),a1,a2);
        if(farK>.01){vec4 b=textureGrad(tA,vec3(q*.25+.37,float(i)),a1*.25,a2*.25);a.rgb=mix(a.rgb,b.rgb,farK);}
        float k=pow(w*(.22+a.a),3.);gT+=k;gC+=k*a.rgb*a.rgb;gR+=k*n.b;gAO+=k*n.a;gN+=k*vec3(n.rg*2.-1.,i==2?1.:0.); }
      gT=max(gT,1e-6);gC/=gT;gR/=gT;gAO/=gT;gN/=gT; gC*=.82+.36*vn(vSD*.21+3.)*1.; diffuseColor.rgb*=gC; diffuseColor.rgb*=1.-.38*uWet;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gR*(1.-.5*uWet),.08,1.);')
      .replace('#include <normal_fragment_maps>', '{mat3 F=cot(normal,-vViewPosition,gN.z>.5?cuv:vSD);float ns=1.25*(1.-farK);normal=normalize(F[2]+(F[0]*gN.x+F[1]*gN.y)*ns);}')
      .replace('#include <lights_fragment_end>', CLOUD).replace('#include <aomap_fragment>', AO);
  }, 'terrain');
  const d = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), s => { uni(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + DISP_ATTR).replace('#include <begin_vertex>', '#include <beginnormal_vertex>\nvec3 normalD=objectNormal;\n' + DISP.replace('normal*dh', 'normalD*dh')); }, 'terrainDepth');
  return { m, d };
}

export function roadMaterial() {
  return patch(new THREE.MeshStandardMaterial({ roughness: 1 }), s => {
    uni(s); s.uniforms.uLevel = U.level;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSD;attribute vec3 aR;attribute vec4 aW;varying vec2 vSD;varying vec3 vWP,vR;varying vec4 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSD=aSD;vR=aR;vW=aW;vWP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;varying vec4 vW;uniform sampler2D tRefl;uniform mat4 uReflMat;uniform float uReflOn,uRain,uLevel;' + HEAD + NOISE + FRAME + `
      vec2 g1,g2;void smp(float i,vec2 q,float k,inout vec3 C,inout vec4 N,inout float H){if(k<.01)return;float t=TILE[int(i)];vec4 a=textureGrad(tA,vec3(q/t,i),g1/t,g2/t),n=textureGrad(tB,vec3(q/t,i),g1/t,g2/t);C+=k*a.rgb*a.rgb;N+=k*vec4(n.rg*2.-1.,n.ba);H+=k*a.a;}
      vec2 ripple(vec2 p){vec2 r=vec2(0.);for(int i=0;i<3;i++){vec2 q=p*(2.4+float(i)*1.3)+float(i)*3.7,c=floor(q),f=fract(q)-.5;float t=fract(uTime*(1.1+.2*float(i))+h21(c));vec2 o=(vec2(h21(c+3.),h21(c+9.))-.5)*.4;float d=length(f-o),w=d-t*.45;r+=normalize(f-o+1e-4)*sin(w*42.)*exp(-w*w*160.)*(1.-t);}return r;}`)
      .replace('#include <map_fragment>', `
      g1=dFdx(vSD);g2=dFdy(vSD);float d=vSD.y,a=abs(d),q=vR.x;vec3 C=vec3(0.);vec4 N=vec4(0.);float H=0.;
      float big=fbm(vWP.xz*.09),fine=vn(vWP.xz*1.9);
      float edge=3.62+(fine-.5)*.42+(big-.45)*.5; float tar=1.-smoothstep(-.1,.12,a-edge);
      float brk=smoothstep(.32,.62,q*1.15+(big-.45)*.7+(fine-.5)*.25); tar*=1.-brk*.96; tar*=1.-smoothstep(.25,.6,vR.y);
      float patchy=smoothstep(.5,.56,fbm(vWP.zx*.17+4.)), mud=(1.-tar)*smoothstep(.15,.6,q)*(1.-vW.z)*.8, soil=1.-tar-mud;
      smp(9.,vSD,tar*(1.-patchy),C,N,H);smp(10.,vSD.yx,tar*patchy,C,N,H);smp(11.,vSD,mud,C,N,H);
      vec3 S=vec3(0.);vec4 SN=vec4(0.);float SH=0.; smp(1.,vSD,vW.x,S,SN,SH);smp(4.,vSD,vW.y,S,SN,SH);smp(3.,vSD,vW.z,S,SN,SH);smp(7.,vSD,vW.w,S,SN,SH);
      C=C*mix(vec3(1.),vec3(.62,.63,.66),tar)+S*soil*vec3(.92);N+=SN*soil;H+=SH*soil;
      float track=exp(-pow((a-1.)/.42,2.))+exp(-pow((a-2.85)/.42,2.)); C*=1.-.17*track*tar; C*=.86+.3*big;
      C=mix(C,S*.9,(1.-smoothstep(.0,1.1,abs(a-edge)))*.45*tar);                         // dust creeping in from the shoulder
      float worn=smoothstep(.18,.5,H+.35-(1.-fine)*.42-q*.6);
      float dash=step(fract(vSD.x/8.),.4)*(1.-smoothstep(.055,.075,a)), eline=1.-smoothstep(.05,.07,abs(a-3.28)); float paintK=max(dash,eline)*worn*tar; C=mix(C,vec3(.72,.70,.62),paintK*.85);
      float lvl=uLevel-(vW.z*.09); float pud=smoothstep(.0,.016,lvl-(vR.z+(H-.5)*.03)); pud*=1.-smoothstep(4.6,5.3,a);
      float damp=smoothstep(-.05,.01,lvl-(vR.z+(H-.5)*.03)); float wet=max(uWet,damp*.8); C*=1.-.45*wet;
      float gAO=clamp(N.w,0.,1.)*(1.-.35*vR.y); diffuseColor.rgb=C;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(clamp(N.z*(1.-.62*wet),.1,1.),.03,pud);')
      .replace('#include <normal_fragment_maps>', '{mat3 F=cot(normal,-vViewPosition,vSD);vec3 nn=normalize(F[2]+(F[0]*N.x+F[1]*N.y)*1.3*(1.-smoothstep(25.,90.,length(vViewPosition))));vec2 rp=ripple(vWP.xz)*uRain*.25;vec3 up=normalize((viewMatrix*vec4(rp.x,1.,rp.y,0.)).xyz);normal=normalize(mix(nn,up,pud));}')
      .replace('#include <lights_fragment_end>', CLOUD).replace('#include <aomap_fragment>', AO)
      .replace('#include <opaque_fragment>', `
      { vec4 rc=uReflMat*vec4(vWP,1.); vec2 ru=rc.xy/rc.w; vec3 vd=normalize(vViewPosition); vec3 upv=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); float nv=max(dot(vd,upv),0.);
        float F=.03+.97*pow(1.-nv,4.); vec2 dn=(normal-upv).xy; float ok=uReflOn*step(0.,rc.w)*smoothstep(0.,.04,ru.x)*smoothstep(1.,.96,ru.x)*smoothstep(0.,.03,ru.y)*smoothstep(1.,.97,ru.y);
        if(pud>.01){ vec3 r=textureLod(tRefl,ru+dn*.06,0.).rgb; vec3 deep=C*.35*(ambientLightColor+irradiance*.0+vec3(.12)); outgoingLight=mix(outgoingLight,mix(outgoingLight*.55,r,ok*clamp(F+.12,0.,1.)),pud); }
        float sh=wet*tar*(1.-pud)*(1.-paintK); if(sh>.02){ vec3 r=textureLod(tRefl,ru+vec2(N.x,N.y)*.035+dn*.05,2.5+N.z*2.).rgb; outgoingLight=mix(outgoingLight,r,ok*sh*F*.62); } }
      #include <opaque_fragment>`);
    s.fragmentShader = s.fragmentShader.replace('+irradiance*.0', '');
  }, 'road');
}
U.level = { value: -.075 };

export function waterMaterial(refl) { // lakes and flooded fields, planar reflection
  return new THREE.ShaderMaterial({ transparent: true, uniforms: { t: refl.tex, m: refl.mat, uTime: U.time, sun: U.sunDir, sc: U.sunCol, amb: U.amb, rain: U.rain, on: refl.on },
    vertexShader: 'varying vec3 w;varying vec2 u;void main(){u=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 w;varying vec2 u;uniform sampler2D t;uniform mat4 m;uniform vec3 sun,sc,amb;uniform float uTime,rain,on;${NOISE}
    vec2 wv(vec2 p){float e=.08;float a=fbm(p),b=fbm(p+vec2(e,0.)),c=fbm(p+vec2(0.,e));return vec2(a-b,a-c)/e;}
    void main(){vec3 V=cameraPosition-w;float D=length(V);V/=D;vec2 n=(wv(w.xz*.55+uTime*vec2(.25,.12))+wv(w.zx*1.7-uTime*vec2(.2,.31))*.5)*(.10+.1*rain)/(1.+D*.012);vec3 N=normalize(vec3(n.x,1.,n.y));
    float F=.03+.97*pow(1.-max(dot(N,V),0.),5.);vec4 rc=m*vec4(w,1.);vec2 r=rc.xy/rc.w+N.xz*vec2(.12,.2);vec3 R=mix(amb*.9,texture2D(t,clamp(r,.002,.998)).rgb,on);
    vec3 H=normalize(V+sun);float sp=pow(max(dot(N,H),0.),420.);vec3 deep=vec3(.045,.10,.085)*(amb+sc*.18);vec3 c=mix(deep,R,clamp(F+.08,0.,1.))+sc*sp*2.5;
    float e=min(min(u.x,1.-u.x),min(u.y,1.-u.y));gl_FragColor=vec4(c,.93*smoothstep(0.,.02,e));}` });
}

export class Planar { // mirror camera render: true planar reflection with oblique near plane
  constructor(size, mip) { this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, generateMipmaps: mip, minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter }); this.cam = new THREE.PerspectiveCamera(); this.tex = { value: this.rt.texture }; this.mat = { value: new THREE.Matrix4() }; this.on = { value: 0 }; this.pl = new THREE.Plane(); this.v = new THREE.Vector4(); this.q = new THREE.Vector4(); }
  render(renderer, scene, cam, point, normal, layers) {
    const d = new THREE.Vector3().subVectors(cam.getWorldPosition(new THREE.Vector3()), point); if (d.dot(normal) <= .02) { this.on.value = 0; return; }
    const vp = d.reflect(normal).add(point); // reflected eye
    const rot = new THREE.Matrix4().extractRotation(cam.matrixWorld), look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot), up = new THREE.Vector3(0, 1, 0).applyMatrix4(rot).reflect(normal);
    const c = this.cam; c.position.copy(vp); c.up.copy(up); c.lookAt(look.reflect(normal).add(vp)); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix); c.layers.mask = layers;
    this.mat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    this.pl.setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(c.matrixWorldInverse); const cp = this.v.set(this.pl.normal.x, this.pl.normal.y, this.pl.normal.z, this.pl.constant), e = c.projectionMatrix.elements, q = this.q;
    q.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const keep = U.tRefl.value; U.tRefl.value = null; this.tex.value = null; const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = au; U.tRefl.value = keep; this.tex.value = this.rt.texture; this.on.value = 1;
  }
}

// ---------- chunk geometry ----------
const NEARD = [0, .35, .8, 1.35, 2, 2.7, 3.5, 4.4, 5.4, 6.6, 8, 9.6, 11.5, 13.6, 16, 18.8, 22, 26, 31, 37, 44, 52, 62].map(v => v + R.EDGE - .15);
const FARD = [58, 76, 98, 125, 160, 200, 250, 310, 380, 460, 560, 680, 820];
export function fieldAt(s, d) { // plains crops: 0 fallow, 1 mustard, 2 wheat, 3 green
  const i = Math.floor(s / 58 + 7), j = Math.floor((Math.abs(d) - 9) / 44) * Math.sign(d); return { t: Math.floor(hash2(i, j * 7 + 3) * 4), e: Math.min((s / 58 + 7) % 1, 1 - (s / 58 + 7) % 1) * 58 };
}
const TINT = { grassG: [.50, .84, .30], grassP: [.62, .86, .34], lat: [1.12, .82, .66], sand: [1.12, .93, .66], none: [1, 1, 1] };
function paint(s, d, h, sl, w, out) { // eight layer weights + tint
  const a = Math.abs(d), t = a - R.EDGE, n = n2(s * .13, d * .13, 80), nb = n2(s * .028, d * .028, 81), W = [0, 0, 0, 0, 0, 0, 0, 0], T = [0, 0, 0]; let q = 0;
  const add = (l, k, c) => { if (k <= 0) return; W[l] += k; q += k; for (let i = 0; i < 3; i++) T[i] += k * c[i]; };
  if (w[0]) { const cl = smooth(.75, 1.25, sl + (n - .5) * .5), sh = Math.max(1 - smooth(.6, 2.6, t + (n - .5) * 2.5), smooth(.68, .8, nb) * .8); const k = w[0]; add(L.laterite, k * Math.max(sh * (1 - cl), cl * (1 - smooth(5, 14, t)) * .8), TINT.lat); add(L.cliff, k * cl * (.2 + .8 * smooth(4, 12, t)), [.82, .68, .56]); add(L.grass, k * (1 - cl) * (1 - sh), TINT.grassG); }
  if (w[1]) { const k = w[1], sh = 1 - smooth(.8, 3.4, t + (n - .5) * 2); add(L.dry, k * sh, [.95, .86, .74]); const F = fieldAt(s, d), f = smooth(4, 7, t) * (1 - sh); const c = [[.82, .62, .44], [1.22, 1.04, .14], [1.05, .92, .42], [.42, .86, .26]][F.t]; add(L.grass, k * (1 - sh) * (F.t ? 1 : 1 - f * .8), TINT.grassP.map((v, i) => lerp(v, c[i], f * smooth(.4, 1.6, F.e)))); if (!F.t) add(L.dry, k * (1 - sh) * f * .8, [.72, .6, .5]); }
  if (w[2]) { const k = w[2], r = smooth(.62, .75, nb + (n - .5) * .2); add(L.sand, k * (1 - r), TINT.sand); add(L.dry, k * r, [1.05, .86, .66]); }
  if (w[3]) { const k = w[3], cl = smooth(.7, 1.15, sl + (n - .5) * .5), sn = smooth(95, 150, h + n * 40 + nb * 30) * (1 - smooth(1.1, 1.8, sl)) + smooth(.78, .86, nb) * .7 * (1 - cl); add(L.snow, k * sn, [1.05, 1.08, 1.14]); add(L.cliff, k * cl * (1 - sn), [.72, .72, .76]); const g = smooth(.45, .62, nb) * smooth(2, 7, t); add(L.pebble, k * (1 - cl) * (1 - sn) * (1 - g), [.86, .85, .86]); add(L.grass, k * (1 - cl) * (1 - sn) * g, [.62, .72, .40]); }
  const fl = R.flat(s) * (d < 0 ? 1 - smooth(40, 62, a) : .0); if (fl > 0) { for (let i = 0; i < 8; i++) W[i] *= 1 - fl; for (let i = 0; i < 3; i++) T[i] *= 1 - fl; add(L.dry, fl * q * .7, [.94, .82, .68]); add(L.gravel, fl * q * .3 * smooth(.4, .6, n), [1.2, 1.1, 1]); }
  q = W.reduce((x, y) => x + y, 0) || 1; for (let i = 0; i < 8; i++) out.w[i] = W[i] / q; const dv = .84 + .32 * n2(s * .02, d * .02, 82); for (let i = 0; i < 3; i++) out.c[i] = T[i] / q * dv; return out;
}
const paintO = { w: new Float32Array(8), c: [0, 0, 0] };

function grid(s0, rows, step, cols, amp, sink) { // terrain patch in (s,d) space, normals from central differences so chunks never show seams
  const fx = R.frame(s0), nc = cols.length, H = new Float32Array((rows + 2) * nc * 3), pt = {};
  for (let r = -1; r <= rows; r++) { const s = s0 + r * step, f = R.frame(s), w = R.biomeW(s); for (let c = 0; c < nc; c++) { const d = cols[c]; R.place(f, d, pt); const o = ((r + 1) * nc + c) * 3; H[o] = pt.x - fx.x; H[o + 1] = f.y + R.terrain(s, d, f, w) - fx.y; H[o + 2] = pt.z - fx.z; } }
  const n = rows * nc, P = new Float32Array(n * 3), N = new Float32Array(n * 3), S = new Float32Array(n * 2), W0 = new Float32Array(n * 4), W1 = new Float32Array(n * 4), C = new Float32Array(n * 3), A = new Float32Array(n), I = [];
  for (let r = 0; r < rows; r++) { const s = s0 + r * step, w = R.biomeW(s), fl = R.flat(s); for (let c = 0; c < nc; c++) {
    const k = r * nc + c, o = ((r + 1) * nc + c) * 3, l = o + (c ? -3 : 0), g = o + (c < nc - 1 ? 3 : 0), u = o + nc * 3, b = o - nc * 3;
    const ax = H[g] - H[l], ay = H[g + 1] - H[l + 1], az = H[g + 2] - H[l + 2], bx = H[u] - H[b], by = H[u + 1] - H[b + 1], bz = H[u + 2] - H[b + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const m = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1) || 1; nx /= m; ny /= m; nz /= m;
    P[k * 3] = H[o]; P[k * 3 + 1] = H[o + 1] - (sink && c === (cols[0] < 0 ? nc - 1 : 0) ? sink : 0); P[k * 3 + 2] = H[o + 2]; N[k * 3] = nx; N[k * 3 + 1] = ny; N[k * 3 + 2] = nz; S[k * 2] = s - s0; S[k * 2 + 1] = cols[c];
    paint(s, cols[c], H[o + 1], Math.sqrt(1 - ny * ny) / Math.max(ny, .05), w, paintO); for (let i = 0; i < 4; i++) { W0[k * 4 + i] = paintO.w[i]; W1[k * 4 + i] = paintO.w[i + 4]; } for (let i = 0; i < 3; i++) C[k * 3 + i] = paintO.c[i];
    const t = Math.abs(cols[c]) - R.EDGE; A[k] = amp ? smooth(.1, 1.6, t) * (1 - smooth(34, 54, t)) * (1 - fl * .8) : 0;
    if (r && c) { const v = k - nc; I.push(v - 1, v, k - 1, k - 1, v, k); }
  } }
  const G = new THREE.BufferGeometry(), at = (n, a, s) => G.setAttribute(n, new THREE.BufferAttribute(a, s)); at('position', P, 3); at('normal', N, 3); at('aSD', S, 2); at('w0', W0, 4); at('w1', W1, 4); at('color', C, 3); at('aAmp', A, 1); G.setIndex(I); G.computeBoundingSphere(); return G;
}
function roadGeo(s0) {
  const step = ART.d < 1 ? .4 : .32, rows = CH / step + 1, cols = []; for (let i = 0; i <= 36; i++) cols.push(lerp(-R.EDGE, R.EDGE, i / 36));
  const nc = cols.length, fx = R.frame(s0), H = new Float32Array((rows + 2) * nc * 3), n = rows * nc, P = new Float32Array(n * 3), N = new Float32Array(n * 3), S = new Float32Array(n * 2), D = new Float32Array(n * 3), W = new Float32Array(n * 4), I = [], pt = {};
  for (let r = -1; r <= rows; r++) { const s = s0 + r * step, f = R.frame(s), q = R.badness(s), w = R.biomeW(s); for (let c = 0; c < nc; c++) { const d = cols[c]; R.place(f, d, pt); const sf = R.surface(s, d, q), o = ((r + 1) * nc + c) * 3; H[o] = pt.x - fx.x; H[o + 1] = f.y - fx.y + sf.h; H[o + 2] = pt.z - fx.z; if (r >= 0 && r < rows) { const k = r * nc + c; S[k * 2] = s - s0; S[k * 2 + 1] = d; D[k * 3] = q; D[k * 3 + 1] = sf.pm; D[k * 3 + 2] = sf.h + (Math.abs(d) > R.HALF ? (Math.abs(d) - R.HALF) * .03 + .03 : 0); W.set(w, k * 4); } } }
  for (let r = 0; r < rows; r++) for (let c = 0; c < nc; c++) {
    const k = r * nc + c, o = ((r + 1) * nc + c) * 3, l = o + (c ? -3 : 0), g = o + (c < nc - 1 ? 3 : 0), u = o + nc * 3, b = o - nc * 3;
    const ax = H[g] - H[l], ay = H[g + 1] - H[l + 1], az = H[g + 2] - H[l + 2], bx = H[u] - H[b], by = H[u + 1] - H[b + 1], bz = H[u + 2] - H[b + 2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const m = Math.hypot(nx, ny, nz) * (ny < 0 ? -1 : 1) || 1;
    P.set([H[o], H[o + 1], H[o + 2]], k * 3); N.set([nx / m, ny / m, nz / m], k * 3); if (r && c) { const v = k - nc; I.push(v - 1, v, k - 1, k - 1, v, k); }
  }
  const G = new THREE.BufferGeometry(), at = (n, a, s) => G.setAttribute(n, new THREE.BufferAttribute(a, s)); at('position', P, 3); at('normal', N, 3); at('aSD', S, 2); at('aR', D, 3); at('aW', W, 4); G.setIndex(I); G.computeBoundingSphere(); return G;
}
export function buildChunk(i, mats) { // meshes for one 64 m stretch
  const s0 = i * CH, f = R.frame(s0), g = new THREE.Group(); g.position.set(f.x, f.y, f.z);
  const road = new THREE.Mesh(roadGeo(s0), mats.road); road.receiveShadow = true; g.add(road);
  for (const sg of [-1, 1]) {
    const near = new THREE.Mesh(grid(s0, 81, .8, sg > 0 ? NEARD : NEARD.map(v => -v).reverse(), 1, 0), mats.terrain.m); near.receiveShadow = near.castShadow = true; near.customDepthMaterial = mats.terrain.d; g.add(near);
    const far = new THREE.Mesh(grid(s0, 9, 8, sg > 0 ? FARD : FARD.map(v => -v).reverse(), 0, 1.6), mats.terrain.m); far.receiveShadow = false; g.add(far);
  }
  return { i, s0, f, group: g };
}
