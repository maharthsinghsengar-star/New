import { THREE, clamp, lerp, ridge, fbm, TAU, smooth } from './util.js';
import { U } from './assets.js';

// sun: colour x intensity; fog: colour, density, height falloff; grade: temperature, saturation, contrast, lift tint
export const TIMES = {
  morning: { sky: 'sunrise', hi: 'सुबह', name: 'Sunrise', el: 9, su: .6006, az: .62, sun: [1.0, .66, .38], si: 4.4, env: 1.12, sk: .80, ground: [.20, .17, .13], fog: [.66, .57, .52], fd: .0024, fh: 26, haze: .55, exp: .98, sat: 1.12, con: 1.05, temp: .05, shadow: [.98, 1.0, 1.06], high: [1.06, 1.0, .92], night: .25, cloud: .15 },
  noon: { sky: 'noon', hi: 'दोपहर', name: 'Noon', el: 52, su: .5947, az: 2.35, sun: [1.0, .95, .86], si: 4.9, env: .72, sk: .74, ground: [.30, .25, .18], fog: [.62, .72, .84], fd: .0010, fh: 90, haze: .7, exp: .94, sat: 1.16, con: 1.07, temp: .015, shadow: [.98, 1.0, 1.04], high: [1.03, 1.0, .97], night: 0, cloud: .55 },
  golden: { sky: 'late', hi: 'शाम', name: 'Golden hour', el: 19, su: .6006, az: -.72, sun: [1.0, .74, .42], si: 4.9, env: .95, sk: .46, ground: [.30, .22, .14], fog: [.66, .56, .44], fd: .0010, fh: 60, haze: .42, exp: 1.04, sat: 1.18, con: 1.08, temp: .05, shadow: [.95, .99, 1.08], high: [1.08, 1.0, .88], night: 0, cloud: .35 },
  dusk: { sky: 'dusk', hi: 'सांझ', name: 'Dusk', el: 6, su: .6006, az: -.45, sun: [1.0, .46, .24], si: 2.6, env: .88, sk: .92, ground: [.12, .10, .11], fog: [.60, .46, .50], fd: .0019, fh: 40, haze: .6, exp: 1.10, sat: 1.16, con: 1.06, temp: .03, shadow: [.95, .96, 1.12], high: [1.08, .98, .92], night: .7, cloud: .3 },
  monsoon: { sky: 'rain', hi: 'मानसून', name: 'Monsoon', el: 48, su: .5811, az: 1.2, sun: [.82, .92, 1.0], si: 1.25, env: .95, sk: .95, ground: [.14, .15, .13], fog: [.52, .58, .62], fd: .0052, fh: 85, haze: .35, exp: 1.12, sat: 1.12, con: 1.05, temp: -.03, shadow: [.96, 1.02, 1.05], high: [.98, 1.0, 1.02], night: .3, cloud: .2, rain: 1 },
  night: { sky: 'night', hi: 'रात', name: 'Night', el: 42, su: .80, az: .9, sun: [.55, .70, 1.0], si: .50, env: .105, sk: .095, ground: [.05, .05, .06], fog: [.055, .07, .11], fd: .0030, fh: 45, haze: .5, exp: 1.62, sat: 1.05, con: 1.06, temp: -.04, shadow: [.90, .98, 1.16], high: [1.06, 1.0, .93], night: 1, cloud: .2 },
};
const SUN = 7; // brightest the sky may get on screen, so the sun is a disc and not a glare
export const ORDER = ['morning', 'noon', 'golden', 'dusk', 'night'];
const NUM = ['el', 'az', 'si', 'env', 'sk', 'fd', 'fh', 'haze', 'exp', 'sat', 'con', 'temp', 'night', 'cloud'], VEC = ['sun', 'ground', 'fog', 'shadow', 'high'];

export class Sky {
  constructor(renderer, scene, A, q, first = 'golden') {
    this.r = renderer; this.scene = scene; this.A = A; this.cur = structuredClone(TIMES[first]); this.key = first; const S0 = A.sky[TIMES[first].sky]; this.t = 1; this.dirty = true;
    const u = this.u = { a: { value: S0 }, b: { value: S0 }, k: { value: 1 }, ra: { value: 0 }, rb: { value: 0 }, ia: { value: 1 }, ib: { value: 1 }, ground: { value: new THREE.Color() }, sun: U.sunDir, sc: U.sunCol, clampV: { value: SUN }, below: { value: 0 }, fogc: { value: new THREE.Color() }, stars: { value: 0 }, time: U.time };
    const mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 d;void main(){d=(modelMatrix*vec4(position,0.)).xyz;gl_Position=(projectionMatrix*mat4(mat3(viewMatrix))*vec4(d,1.)).xyww;}',
      fragmentShader: `varying vec3 d;uniform sampler2D a,b;uniform float k,ra,rb,ia,ib,clampV,below,stars,time;uniform vec3 ground,sun,sc,fogc;
      vec3 S(sampler2D t,vec3 v,float r){vec2 u=vec2(atan(v.z,v.x)*.15915494+.5+r,asin(clamp(v.y,-1.,1.))*.31830989+.5);vec3 c=pow(textureLod(t,u,0.).rgb,vec3(2.2));return c/(1.-min(c,vec3(.985)));}
      float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      void main(){vec3 v=normalize(d),w=v;w.y=max(w.y,.004);w=normalize(w);vec3 c=mix(S(a,w,ra)*ia,S(b,w,rb)*ib,k);
      c=min(c,vec3(clampV));if(stars>.01&&v.y>0.){vec3 q=floor(v*190.);float s=step(.9965,h(q));vec3 f=fract(v*190.)-.5;c+=stars*s*smoothstep(.42,.05,length(f))*(.35+.65*fract(h(q+3.)*9.+time*.15))*vec3(.8,.9,1.1)*smoothstep(0.,.25,v.y);}
      c=mix(c,mix(fogc,ground,smoothstep(0.,-.25,v.y)),smoothstep(.0,-.03,v.y));gl_FragColor=vec4(c,1.);}` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat); this.dome.frustumCulled = false; this.dome.renderOrder = -100; this.dome.layers.enableAll(); scene.add(this.dome);
    this.envScene = new THREE.Scene(); this.envDome = this.dome.clone(); this.envDome.material = mat; this.envScene.add(this.envDome); this.pm = new THREE.PMREMGenerator(renderer); this.envAge = 9;
    const l = this.light = new THREE.DirectionalLight(0xffffff, 3); l.castShadow = true; l.shadow.mapSize.set(q.shadow, q.shadow); const c = l.shadow.camera; c.left = c.bottom = -58; c.right = c.top = 58; c.near = 10; c.far = 420; l.shadow.bias = -.0004; l.shadow.normalBias = .05; l.shadow.radius = 1.6; scene.add(l, l.target);
    this.ridges = this.backdrop(); scene.add(this.ridges);
    this.set(first, true);
  }
  backdrop() { // far mountain silhouettes that keep pace with the camera
    const g = new THREE.Group(); this.rm = [];
    [[2300, 330, .9, 3], [3100, 560, .6, 8]].forEach(([R, H, f, sd], j) => { const n = 220, P = [], N = [], C = [], I = []; for (let i = 0; i <= n; i++) { const a = i / n * TAU, x = Math.cos(a), z = Math.sin(a), h = H * (.18 + ridge(x * 3.2 * f + 9, z * 3.2 * f + 4, 5, sd)); for (let k = 0; k < 3; k++) { P.push(x * (R + k * 90), k === 0 ? -260 : k === 1 ? h * .55 : h, z * (R + k * 90)); N.push(-x * .8, .6, -z * .8); const q = k / 2; C.push(q, q, q); } if (i) { const b = i * 3, p = b - 3; for (let k = 0; k < 2; k++) I.push(p + k, b + k, p + k + 1, p + k + 1, b + k, b + k + 1); } }
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setIndex(I); const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, envMapIntensity: .7 }); const M = new THREE.Mesh(G, m); M.frustumCulled = false; M.layers.enable(0); g.add(M); this.rm.push(m); }); return g;
  }
  set(key, now) {
    if (key === this.key && !now) return; const T = TIMES[key], u = this.u; this.want = key;
    if (!this.A.sky[T.sky]) { this.A.loadSky(T.sky).then(t => { if (t && this.want === key) this.set(key, now); }); return; } u.a.value = u.b.value; u.ra.value = u.rb.value; u.ia.value = u.ib.value; u.b.value = this.A.sky[T.sky]; this.from = structuredClone(this.cur); this.key = key; this.t = now ? 1 : 0; this.dirty = true;
    for (const n in this.A.sky) if (this.A.sky[n] !== u.a.value && this.A.sky[n] !== u.b.value) this.A.dropSky(n);
    // turn the photograph so its sun sits where our sun light comes from
    const v = this.dir(T.el, T.az); u.rb.value = T.su - (Math.atan2(v.z, v.x) / TAU + .5); u.ib.value = T.sk; if (now) { u.a.value = u.b.value; u.ra.value = u.rb.value; u.ia.value = u.ib.value; this.from = structuredClone(T); } this.step(0);
  }
  dir(el, az) { const e = el * Math.PI / 180; return new THREE.Vector3(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)); }
  step(dt) {
    const T = TIMES[this.key], c = this.cur, F = this.from; if (this.t < 1) { this.t = Math.min(1, this.t + dt / 14); this.dirty = true; } const k = this.t * this.t * (3 - 2 * this.t); this.u.k.value = k;
    for (const n of NUM) c[n] = lerp(F[n], T[n], k); for (const n of VEC) c[n] = c[n].map((_, i) => lerp(F[n][i], T[n][i], k)); c.rain = lerp(F.rain || 0, T.rain || 0, smooth(.35, 1, this.t));
    U.sunDir.value.copy(this.dir(c.el, c.az)); this.light.color.setRGB(...c.sun); this.light.intensity = c.si; U.sunCol.value.setRGB(...c.sun.map(v => v * c.si / 3.14)); this.u.ground.value.setRGB(...c.ground); this.u.fogc.value.setRGB(...c.fog); U.amb.value.setRGB(...c.fog); U.night.value = c.night; U.cloud.value = c.cloud; this.u.stars.value = smooth(.75, 1, c.night) * .9; this.scene.environmentIntensity = c.env / c.sk;
  }
  update(dt, focus, cam, bw) {
    this.step(dt); this.envAge += dt;
    if (this.dirty && (this.t >= 1 || this.envAge > .6)) { this.u.clampV.value = 9; this.u.below.value = 1; const st = this.u.stars.value; this.u.stars.value = 0; const rt = this.pm.fromScene(this.envScene, 0, .1, 30); this.scene.environment = rt.texture; this.old?.dispose(); this.old = rt; this.u.clampV.value = SUN; this.u.stars.value = st; this.envAge = 0; if (this.t >= 1) this.dirty = false; }
    // stabilised shadow frustum around the truck
    const l = this.light, d = U.sunDir.value, tx = 116 / l.shadow.mapSize.x; const m = new THREE.Matrix4().lookAt(d, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), inv = m.clone().invert(), p = focus.clone().applyMatrix4(inv); p.x = Math.round(p.x / tx) * tx; p.y = Math.round(p.y / tx) * tx; p.applyMatrix4(m); l.target.position.copy(p); l.position.copy(p).addScaledVector(d, 210); l.target.updateMatrixWorld();
    this.ridges.position.set(cam.position.x, focus.y - 20, cam.position.z);
    const G = [[.10, .17, .09], [.16, .20, .11], [.34, .25, .15], [.30, .32, .36]]; for (const r of this.rm) { r.color.setRGB(...[0, 1, 2].map(i => G.reduce((a, g, j) => a + g[i] * bw[j], 0))); } this.ridges.scale.y = damped(this.ridges.scale.y, bw[0] * .9 + bw[1] * .16 + bw[2] * .28 + bw[3] * 1.7, dt);
  }
}
const damped = (a, b, dt) => a + (b - a) * (1 - Math.exp(-dt * .5));
