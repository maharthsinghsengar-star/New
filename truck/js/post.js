// Screen-space pipeline: AO -> volumetric fog -> composite -> bloom -> depth of field -> colour grade.
import { THREE } from './util.js';
import { U, NOISE } from './assets.js';

// A single broken pixel (NaN or infinity) would be spread over the whole picture by the glow, so none may pass.
const SAFE = 'bool bad(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}\nvec3 safe(vec3 c){return bad(c.r)||bad(c.g)||bad(c.b)?vec3(0.):c;}\n';
const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = `uniform highp sampler2D tDepth;uniform mat4 ip,cw;uniform vec2 px;uniform float nr,fr;
float lin(float d){return nr*fr/(fr-d*(fr-nr));}
vec3 vpos(vec2 u,float d){vec4 p=ip*vec4(vec3(u,d)*2.-1.,1.);return p.xyz/p.w;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;
export class Post {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const H = THREE.HalfFloatType, rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: H, depthBuffer: false, ...o });
    this.main = rt({ depthBuffer: true, samples: q.msaa }); this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.ao = rt({ type: THREE.UnsignedByteType }); this.ao2 = rt({ type: THREE.UnsignedByteType }); this.fog = rt(); this.fog2 = rt(); this.comp = rt(); this.dof = rt(); this.dof2 = rt(); this.bl = Array.from({ length: 6 }, () => rt()); this.up = Array.from({ length: 5 }, () => rt());
    const M = this.M = {}, mk = (n, fs, u) => M[n] = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, v && v.isU ? v.u : { value: v }])), vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fs }); const sh = u => ({ isU: 1, u });
    const D = { tDepth: this.main.depthTexture, ip: new THREE.Matrix4(), cw: new THREE.Matrix4(), px: new THREE.Vector2(), nr: .1, fr: 4000 };
    mk('ao', DEPTH + `uniform mat4 pr;uniform float rad,str;
    void main(){float d=texture2D(tDepth,v).x;if(d>=1.){gl_FragColor=vec4(1.);return;}vec3 p=vpos(v,d);
      vec3 l=p-vpos(v-vec2(px.x,0.),texture2D(tDepth,v-vec2(px.x,0.)).x),r=vpos(v+vec2(px.x,0.),texture2D(tDepth,v+vec2(px.x,0.)).x)-p,b=p-vpos(v-vec2(0.,px.y),texture2D(tDepth,v-vec2(0.,px.y)).x),t=vpos(v+vec2(0.,px.y),texture2D(tDepth,v+vec2(0.,px.y)).x)-p;
      vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t)); float R=rad*(1.+(-p.z)*.05),sr=clamp(R*pr[1][1]*.5/-p.z,.004,.22),a0=ign(gl_FragCoord.xy)*6.283,o=0.; float asp=px.x/px.y;
      for(int i=0;i<AO_N;i++){float f=(float(i)+.5+ign(gl_FragCoord.yx+7.)*.5)/float(AO_N),a=a0+f*24.;vec2 s=v+vec2(cos(a)*asp,sin(a))*sr*f*f*1.0+vec2(cos(a)*asp,sin(a))*sr*f*.35;float e=texture2D(tDepth,s).x;if(e>=1.)continue;vec3 q=vpos(s,e)-p;float dd=dot(q,q),c=max(dot(q,n)-.012*-p.z*.12-.004,0.)/sqrt(dd+1e-4);o+=c*smoothstep(R*R*2.2,R*R*.1,dd);}
      gl_FragColor=vec4(clamp(1.-o/float(AO_N)*str,0.,1.),0.,0.,1.);}`.replace(/AO_N/g, q.ao), { ...D, pr: new THREE.Matrix4(), rad: .55, str: 2.3 });
    mk('aob', DEPTH + `uniform sampler2D t;uniform vec2 dir;void main(){float z=lin(texture2D(tDepth,v).x),s=0.,w=0.;for(int i=-3;i<=3;i++){vec2 u=v+dir*px*float(i);float k=exp(-abs(lin(texture2D(tDepth,u).x)-z)/(z*.03+.02))*(1.-abs(float(i))*.18);s+=texture2D(t,u).r*k;w+=k;}gl_FragColor=vec4(s/w);}`, { ...D, t: null, dir: new THREE.Vector2(1, 0) });
    mk('fog', DEPTH + NOISE + `#include <packing>
    uniform sampler2D tSh;uniform mat4 shM;uniform vec3 cp,sun,sc,fc;uniform float dens,fh,by,haze,time,night,cab;uniform vec4 lampP[2];uniform vec3 lampD;uniform float lampI;
    float n3(vec3 p){float a=floor(p.y),f=fract(p.y);return mix(vn(p.xz+a*17.3),vn(p.xz+(a+1.)*17.3),f);}
    float vis(vec3 w){vec4 s=shM*vec4(w,1.);vec3 q=s.xyz/s.w;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return 1.;return step(q.z-.002,unpackRGBAToDepth(texture2D(tSh,q.xy)));}
    float hg(float c,float g){return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*c,1.5));}
    float opt(vec3 o,vec3 d,float t){float b=1./fh,y=(o.y-by)*b,k=d.y*b*t;float e=exp(-clamp(y,-1.5,40.));return dens*e*t*(abs(k)<1e-3?1.:(1.-exp(-clamp(k,-6.,60.)))/k);}
    void main(){float d=texture2D(tDepth,v).x;vec3 vp=vpos(v,min(d,.99999));vec3 dir=normalize((cw*vec4(vp,0.)).xyz);float t=d>=1.?6000.:length(vp);float c=dot(dir,sun);float ph=(hg(c,.72)*.62+hg(c,.25)*.38)*4.2*haze;
      float near=min(t,170.),st=near/float(FOG_N),j=ign(gl_FragCoord.xy+fract(time*7.)*61.);vec3 L=vec3(0.);float T=1.;
      for(int i=0;i<FOG_N;i++){float s=(float(i)+j)*st;vec3 w=cp+dir*s;float y=(w.y-by)/fh;float nz=n3(w*.045+vec3(time*.05,0.,time*.03))*.65+n3(w*.16-vec3(time*.09,0.,0.))*.35;float den=dens*exp(-clamp(y,-1.5,40.))*(.25+1.55*nz*nz*2.)*(1.+1.6*exp(-max(w.y-by,0.)*.35)*night*0.);
        float a=exp(-den*st);vec3 Li=fc*.55+sc*ph*vis(w)*.42; if(lampI>0.){for(int k=0;k<2;k++){vec3 q=w-lampP[k].xyz;float l=length(q),cc=dot(q/l,lampD);Li+=vec3(1.,.86,.62)*lampI*smoothstep(.90,.985,cc)/(1.+l*l*.012)*smoothstep(0.,2.5,l);}} L+=T*(1.-a)*Li;T*=a;}
      if(t>near){float o=opt(cp+dir*near,dir,t-near);if(d>=1.)o=min(o,1.5)*.55;float a=exp(-o);L+=T*(1.-a)*(fc*.6+sc*ph*.34);T*=a;}
      gl_FragColor=vec4(L,T);}`.replace(/FOG_N/g, q.fog), { ...D, tSh: null, shM: new THREE.Matrix4(), cp: new THREE.Vector3(), sun: sh(U.sunDir), sc: sh(U.sunCol), fc: new THREE.Color(), dens: .002, fh: 40, by: 0, haze: 1, time: sh(U.time), night: 0, cab: 0, lampP: [new THREE.Vector4(), new THREE.Vector4()], lampD: new THREE.Vector3(), lampI: 0 });
    mk('blur4', `uniform sampler2D t;uniform vec2 s;void main(){vec4 c=vec4(0.);for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++)c+=texture2D(t,v+(vec2(x,y)-.5)*s);gl_FragColor=c/16.;}`, { t: null, s: new THREE.Vector2() });
    mk('comp', DEPTH + SAFE + `uniform sampler2D t,tA,tF;uniform vec2 fs;uniform float aoOn;void main(){vec3 c=texture2D(t,v).rgb;c=min(max(safe(c),0.),vec3(24.));float z=lin(texture2D(tDepth,v).x);
      vec4 F=vec4(0.);float W=0.;for(int i=0;i<4;i++){vec2 o=(vec2(i&1,i>>1)-.5)*fs;float k=1./(.02*z+abs(lin(texture2D(tDepth,v+o).x)-z)+1e-3);F+=texture2D(tF,v+o)*k;W+=k;}F/=W;if(bad(F.r)||bad(F.g)||bad(F.b)||bad(F.a))F=vec4(0.,0.,0.,1.);
      float a=mix(1.,texture2D(tA,v).r,aoOn);if(bad(a))a=1.;vec3 ao=mix(vec3(1.),pow(vec3(a),vec3(1.05,1.18,1.3)),smoothstep(260.,30.,z));gl_FragColor=vec4(c*ao*F.a+F.rgb,1.);}`, { ...D, t: null, tA: null, tF: null, fs: new THREE.Vector2(), aoOn: 1 });
    mk('down', `uniform sampler2D t;uniform vec2 s;uniform float th;void main(){vec3 c=texture2D(t,v).rgb*.25;for(int i=0;i<4;i++){vec2 o=vec2(i&1,i>>1)*2.-1.;c+=texture2D(t,v+o*s).rgb*.125+texture2D(t,v+o*s*.0+vec2(o.x*(1.-float(i>>1)),o.y*float(i>>1))*s*1.6).rgb*.0625;}if(th>0.){float b=max(c.r,max(c.g,c.b));c*=smoothstep(th*.6,th*1.8,b);c=min(c,vec3(5.));}gl_FragColor=vec4(c,1.);}`, { t: null, s: new THREE.Vector2(), th: 0 });
    mk('upb', `uniform sampler2D t,b;uniform vec2 s;uniform float k;void main(){vec3 c=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)c+=texture2D(t,v+vec2(x,y)*s).rgb*(x==0?2.:1.)*(y==0?2.:1.);gl_FragColor=vec4(texture2D(b,v).rgb+c/16.*k,1.);}`, { t: null, b: null, s: new THREE.Vector2(), k: .9 });
    mk('coc', DEPTH + `uniform sampler2D t;uniform float foc,ap,mx;void main(){float z=lin(texture2D(tDepth,v).x);float c=clamp(ap*(z-foc)/max(z,.05),-mx,mx);gl_FragColor=vec4(min(texture2D(t,v).rgb,vec3(20.)),c);}`, { ...D, t: null, foc: 10, ap: .004, mx: .02 });
    mk('dof', `uniform sampler2D t;uniform float asp;void main(){vec4 c0=texture2D(t,v);vec3 s=c0.rgb;float w=1.,mc=abs(c0.a);float R=.0;for(int i=0;i<8;i++){float a=float(i)*.785;mc=max(mc,abs(texture2D(t,v+vec2(cos(a),sin(a)*asp)*.008).a)*.9);}R=mc;
      if(R>.0006){for(int i=1;i<DOF_N;i++){float f=sqrt(float(i)/float(DOF_N)),a=float(i)*2.39996;vec2 o=vec2(cos(a),sin(a)*asp)*f*R;vec4 q=texture2D(t,v+o);float r=f*R;float k=smoothstep(r-.0012,r+.0006,q.a>c0.a+.002?min(abs(q.a),abs(c0.a)+.001):abs(q.a));k*=1.+dot(q.rgb,vec3(.10));s+=q.rgb*k;w+=k;}}gl_FragColor=vec4(s/w,max(abs(c0.a),R*step(c0.a,.0)));}`.replace(/DOF_N/g, q.dof), { t: null, asp: 1 });
    mk('final', DEPTH + NOISE + SAFE + `uniform sampler2D t,tB,tD;uniform float ex,sat,con,temp,bloom,dofOn,time,vig,tired,flash,rainL,asp;uniform vec3 shc,hic;
      vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
      void main(){vec2 u=v;float r2=dot(v-.5,v-.5);vec3 c=texture2D(t,u).rgb;vec2 ca=(v-.5)*r2*.0035;c.r=texture2D(t,u+ca).r;c.b=texture2D(t,u-ca).b;
        vec3 s=(texture2D(t,u+vec2(px.x,0.)).rgb+texture2D(t,u-vec2(px.x,0.)).rgb+texture2D(t,u+vec2(0.,px.y)).rgb+texture2D(t,u-vec2(0.,px.y)).rgb)*.25;c=max(c+clamp((c-s)*.28,-.12*c,.12*c),0.);
        if(dofOn>0.){vec4 d=texture2D(tD,u);c=mix(c,d.rgb,smoothstep(.0008,.0032,d.a));}
        c=safe(c)+safe(texture2D(tB,u).rgb)*bloom;c*=ex;c*=vec3(1.+temp,1.,1.-temp*1.35);
        c=aces(c*1.18);c=mix(c,.42+.36*(1.-exp((.42-c)/.36)),step(.42,c));                                                             // filmic curve
        float l=dot(c,vec3(.2126,.7152,.0722));c*=mix(shc,hic,smoothstep(.05,.75,l));   // split toning
        l=dot(c,vec3(.2126,.7152,.0722));float mx=max(c.r,max(c.g,c.b)),mn=min(c.r,min(c.g,c.b));c=mix(vec3(l),c,sat+(1.-(mx-mn))*.14);c=max(c,0.); // vibrance
        c=mix(c,c*c*(3.-2.*c),(con-1.)*3.2);
        c*=1.-vig*smoothstep(.12,.62,r2);c*=1.-tired*.55*smoothstep(.10,.50,r2);c+=flash;
        c=pow(c,vec3(1./2.2));c+=(h21(gl_FragCoord.xy+fract(time)*91.)-.5)*.022;gl_FragColor=vec4(c,1.);}`, { ...D, t: null, tB: null, tD: null, ex: 1, sat: 1, con: 1, temp: 0, bloom: .024, dofOn: 1, time: sh(U.time), vig: .42, tired: 0, flash: 0, rainL: 0, asp: 1, shc: new THREE.Vector3(1, 1, 1), hic: new THREE.Vector3(1, 1, 1) });
    this.foc = 12; this.ap = .003;
  }
  size(w, h) {
    this.w = w; this.h = h; this.main.setSize(w, h); this.comp.setSize(w, h); const a = this.q.aoScale; this.ao.setSize(w * a | 0, h * a | 0); this.ao2.setSize(w * a | 0, h * a | 0); this.fog.setSize(w >> 1, h >> 1); this.fog2.setSize(w >> 1, h >> 1); this.dof.setSize(w >> 1, h >> 1); this.dof2.setSize(w >> 1, h >> 1);
    let x = w >> 1, y = h >> 1; this.bl.forEach((b, i) => { b.setSize(Math.max(2, x), Math.max(2, y)); if (i < 5) this.up[i].setSize(Math.max(2, x), Math.max(2, y)); x >>= 1; y >>= 1; });
    for (const k in this.M) this.M[k].uniforms.px?.value.set(1 / w, 1 / h);
  }
  pass(m, target, set) { const M = this.M[m]; if (set) for (const k in set) { const u = M.uniforms[k]; if (u.value?.copy && set[k]?.isTexture === undefined && typeof set[k] === 'object') u.value.copy(set[k]); else u.value = set[k]; } this.quad.material = M; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, cam, sky, o) {
    const r = this.r, M = this.M, q = this.q; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    for (const k in M) { const u = M[k].uniforms; if (u.ip) { u.ip.value.copy(cam.projectionMatrixInverse); u.cw.value.copy(cam.matrixWorld); u.nr.value = cam.near; u.fr.value = cam.far; } }
    const V = (x, y) => new THREE.Vector2(x, y);
    const ao = q.ao && !o.lean; if (ao) { this.pass('ao', this.ao, { pr: cam.projectionMatrix, rad: o.cockpit ? .14 : .55, str: o.cockpit ? 1.9 : 2.3 }); this.pass('aob', this.ao2, { t: this.ao.texture, dir: V(1 / q.aoScale, 0) }); this.pass('aob', this.ao, { t: this.ao2.texture, dir: V(0, 1 / q.aoScale) }); }
    const l = sky.light, c = sky.cur, S = l.shadow; const f = M.fog.uniforms; f.tSh.value = S.map?.texture || null; f.shM.value.copy(S.matrix); cam.getWorldPosition(f.cp.value); f.fc.value.setRGB(...c.fog); f.dens.value = c.fd * o.fogMul; f.fh.value = c.fh; f.by.value = o.baseY; f.haze.value = c.haze; f.lampI.value = o.lamp ? o.lamp.i : 0; if (o.lamp) { f.lampP.value[0].copy(o.lamp.a); f.lampP.value[1].copy(o.lamp.b); f.lampD.value.copy(o.lamp.d); }
    this.pass('fog', this.fog); this.pass('blur4', this.fog2, { t: this.fog.texture, s: V(2 / this.w, 2 / this.h) });
    this.pass('comp', this.comp, { t: this.main.texture, tA: this.ao.texture, tF: this.fog2.texture, fs: V(2 / this.w, 2 / this.h), aoOn: ao ? 1 : 0 });
    let src = this.comp; this.bl.forEach((b, i) => { this.pass('down', b, { t: src.texture, s: V(1 / src.width, 1 / src.height), th: i ? 0 : 1.15 }); src = b; });
    for (let i = 4; i >= 0; i--) { this.pass('upb', this.up[i], { t: src.texture, b: this.bl[i].texture, s: V(1 / src.width, 1 / src.height), k: .95 }); src = this.up[i]; }
    const dof = q.dof && o.aperture > .0004; if (dof) { this.pass('coc', this.dof, { t: this.comp.texture, foc: o.focus, ap: o.aperture, mx: o.maxBlur || .012 }); this.pass('dof', this.dof2, { t: this.dof.texture, asp: this.w / this.h }); }
    this.pass('final', null, { t: this.comp.texture, tB: this.up[0].texture, tD: this.dof2.texture, dofOn: dof ? 1 : 0, ex: c.exp * (o.exposure || 1), sat: c.sat, con: c.con, temp: c.temp, tired: o.tired || 0, flash: o.flash || 0, shc: new THREE.Vector3(...c.shadow), hic: new THREE.Vector3(...c.high) });
  }
}
