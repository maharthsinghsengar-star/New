import { THREE, rng, canvas, ctex, merge, clamp, lerp, smooth, hash2, n2, TAU } from './util.js';
import { U, geoFrom, patch } from './assets.js';
import * as R from './road.js';
import { CH, fieldAt } from './terrain.js';

// ---------- foliage material: alpha-to-coverage cards, wind sway, light glowing through leaves ----------
function leafMat(map, key, { sway = .05, bright = 1.6, trans = .55, ground = false } = {}) {
  return patch(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .8, side: THREE.DoubleSide, alphaToCoverage: true, alphaTest: .02 }), s => {
    Object.assign(s.uniforms, { uTime: U.time, uWind: U.wind, uSun: U.sunDir, uSunC: U.sunCol });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime,uWind;varying vec3 vWN;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 wo=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;{float k=${ground ? 'transformed.y*transformed.y' : 'smoothstep(0.,6.,length(transformed.xz)+transformed.y*.3)'};float g=sin(uTime*1.3+wo.x*.13+wo.z*.09)*.6+sin(uTime*3.1+position.x*1.7+position.y*2.3+wo.x)*.4;transformed.x+=g*k*uWind*${sway.toFixed(3)};transformed.z+=g*k*uWind*${(sway * .6).toFixed(3)};}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWN=mat3(instanceMatrix)*objectNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;uniform vec3 uSun,uSunC;')
      .replace('#include <map_fragment>', `vec4 tx=texture2D(map,vMapUv);float a0=(tx.a-.42)/max(fwidth(tx.a),.02)+.5;tx.a=clamp(a0,0.,1.);if(tx.a<.05)discard;tx.rgb*=${bright.toFixed(2)};diffuseColor*=tx;`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize((viewMatrix*vec4(normalize(vWN),0.)).xyz);vec3 nonPerturbedNormal=normal;float faceDirection=1.;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n{vec3 v=normalize(-vViewPosition);vec3 sd=normalize((viewMatrix*vec4(uSun,0.)).xyz);float t=pow(max(dot(v,sd),0.),3.)*${trans.toFixed(2)}+.10;reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.05,1.15,.45)*uSunC*t*.32;}`);
  }, 'leaf' + key + sway + bright + ground);
}
const quad = (w, h, u0 = 0, v0 = 0, u1 = 1, v1 = 1) => { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, lerp(u0, u1, u.getX(i)), lerp(v0, v1, u.getY(i))); return g.toNonIndexed(); };
function setN(g, fn) { const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { fn(v.fromBufferAttribute(p, i)); v.normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g; }
function shade(g, fn) { const p = g.attributes.position, c = new Float32Array(p.count * 3), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { const k = fn(v.fromBufferAttribute(p, i)); c[i * 3] = k[0]; c[i * 3 + 1] = k[1]; c[i * 3 + 2] = k[2]; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }

function scannedTree(v, H, seed, { tint = [1, 1, 1], flower = null, grow = 1.25 } = {}) {
  const D = v.data, k = H / D.size[1], r = rng(seed), cx = D.mid[0], cz = D.mid[2], y0 = D.min[1], mid = new THREE.Vector3(0, H * .55, 0), list = [], q = new THREE.Quaternion(), out = new THREE.Vector3(), hw = Math.max(D.size[0], D.size[2]) * k / 2;
  for (const c of D.clusters) {
    const p = new THREE.Vector3((c[0] - cx) * k, (c[1] - y0) * k, (c[2] - cz) * k), S = D.cardR * k * 2 * c[3] * grow;
    for (let i = 0; i < 2; i++) {
      const t = (r() * 4) | 0, u = t % 2 * .5, w = t > 1 ? 0 : .5, g = quad(S, S, r() > .5 ? u : u + .5, w, 0, 0); // placeholder UVs replaced below
      const uv = g.attributes.uv, fx = r() > .5, base = new THREE.PlaneGeometry(1, 1).toNonIndexed().attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, u + (fx ? 1 - base.getX(j) : base.getX(j)) * .5, w + base.getY(j) * .5);
      out.copy(p).sub(mid).normalize(); q.setFromEuler(new THREE.Euler((r() - .5) * 1.1, Math.atan2(out.x, out.z) + (i ? 1.5 : 0) + (r() - .5) * .8, (r() - .5) * .7)); g.applyQuaternion(q); g.translate(p.x, p.y, p.z);
      setN(g, n => { n.sub(mid); n.y = n.y * 1.1 + H * .12; });
      const f = flower && r() < .62 ? flower : tint; shade(g, n => { const e = clamp(Math.hypot((n.x) / hw, (n.y - mid.y) / (H * .5), n.z / hw)), a = lerp(.42, 1.12, e * e) * lerp(.72, 1.08, clamp(n.y / H)); return f.map(z => z * a); });
      list.push({ g });
    }
  }
  const cards = merge(list), trunks = D.trunk.map(t => { const g = geoFrom(t); g.translate(-cx, -y0, -cz); g.scale(k, k, k); return { g, color: 0xffffff }; });
  const bh = D.H * 2 * k, bl = []; for (let i = 0; i < 2; i++) { const g = quad(bh, bh, i * .5, 0, i * .5 + .5, 1); g.translate(0, bh / 2, 0); if (i) g.rotateY(Math.PI / 2); setN(g, n => { n.sub(mid); n.y += H * .25; n.x *= .8; }); shade(g, n => { const a = lerp(.62, 1.05, clamp(n.y / H)); return (flower ? flower.map((f, j) => lerp(f, tint[j], .35)) : tint).map(z => z * a); }); bl.push({ g }); }
  return { trunk: merge(trunks), cards, bill: merge(bl), H, atlas: v.atlas, bark: v.bark, billTex: v.bill };
}

// ---------- hand-painted plants ----------
function frondTex() { return ctex(canvas(256, 1024, (x, w, h) => { x.lineCap = 'round'; for (let i = 0; i < 74; i++) { const y = 30 + i * 12.8, L = 118 * Math.sin(Math.PI * clamp((i + 9) / 86)) ** .55; for (const s of [-1, 1]) { x.strokeStyle = `hsl(${78 + (i * 37 % 22)},${46 + i % 5 * 5}%,${26 + (i * 13 % 14)}%)`; x.lineWidth = 6.5; x.beginPath(); x.moveTo(128, h - y); x.quadraticCurveTo(128 + s * L * .5, h - y - 26, 128 + s * L, h - y - 8 - (i * 29 % 17)); x.stroke(); } } x.strokeStyle = '#8c8a3e'; x.lineWidth = 9; x.beginPath(); x.moveTo(128, h); x.lineTo(128, 26); x.stroke(); })); }
function palmGeo(H, seed) {
  const r = rng(seed), lean = .1 + r() * .16, pts = []; for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector3(Math.sin(t * 1.4) * lean * H, t * H, 0)); }
  const cv = new THREE.CatmullRomCurve3(pts), tr = new THREE.TubeGeometry(cv, 14, .17, 9), p = tr.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 10) / 14, c = cv.getPoint(k), f = 1.5 - .75 * Math.min(1, k * 1.6) - .1 * k; p.setXYZ(i, c.x + (p.getX(i) - c.x) * f, p.getY(i), p.getZ(i) * f); } tr.computeVertexNormals(); const u = tr.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * 1, u.getX(i) * H * .5);
  const top = pts[6], fr = [], n = 17; for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(1.25, 4.2, 2, 6), q = g.attributes.position, up = .95 - 1.35 * (i % 3) / 2 - r() * .3; for (let j = 0; j < q.count; j++) { const x = q.getX(j), t = (q.getY(j) + 2.1) / 4.2, a = up - t * t * 1.5; q.setXYZ(j, x, Math.sin(a) * t * 3.4 - Math.abs(x) * .45 * t, Math.cos(a * .72) * t * 3.7); } g.computeVertexNormals(); g.rotateY(i / n * TAU * 2.6 + r()); g.translate(top.x, top.y, top.z); const h = g.toNonIndexed(); setN(h, v => { v.sub(top); v.y += 1.6; }); shade(h, () => { const a = .8 + r() * .5; return [a * 1.0, a, a * .8]; }); fr.push({ g: h }); }
  const nuts = []; for (let i = 0; i < 7; i++) { const g = new THREE.SphereGeometry(.15, 8, 6); g.translate(top.x + Math.cos(i) * .24, top.y - .2 - r() * .15, Math.sin(i) * .24); nuts.push({ g, color: 0x8a9a3a }); }
  return { trunk: merge([{ g: tr }, ...nuts]), cards: merge(fr), H };
}
function cropTex() { // 4 tiles: mustard, wheat, sugarcane, marigold
  return ctex(canvas(2048, 512, (x) => { const r = rng(5); x.lineCap = 'round';
    const tips = []; for (let i = 0; i < 74; i++) { const X = 26 + r() * 460, h = (190 + r() * 285) * (.72 + .28 * Math.sin((X - 14) / 484 * Math.PI)); tips.push([X, 512 - h]); x.strokeStyle = `hsl(${82 + r() * 20},55%,${24 + r() * 18}%)`; x.lineWidth = 4; x.beginPath(); x.moveTo(X, 512); x.quadraticCurveTo(X + r() * 20 - 10, 512 - h / 2, X + r() * 36 - 18, 512 - h); x.stroke(); for (let j = 0; j < 5; j++) { x.fillStyle = `hsl(${88 + r() * 20},50%,${25 + r() * 18}%)`; x.beginPath(); x.ellipse(X + r() * 44 - 22, 512 - r() * h * .7, 17, 5, r() * 3 - 1.5, 0, 7); x.fill(); } }
    for (const [X, Y0] of tips) for (let j = 0; j < 22; j++) { const t = r(), Y = Y0 + t * 92 - 8; x.fillStyle = `hsl(${47 + r() * 9},${92 + r() * 8}%,${44 + r() * 18}%)`; x.beginPath(); x.arc(X + (r() - .5) * (10 + t * 46), Math.max(8, Y), 3 + r() * 4.5, 0, 7); x.fill(); }
    for (let i = 0; i < 130; i++) { const X = 528 + r() * 480, h = 250 + r() * 190; x.strokeStyle = `hsl(${42 + r() * 9},${55 + r() * 18}%,${44 + r() * 20}%)`; x.lineWidth = 3.5; const e = X + r() * 60 - 30; x.beginPath(); x.moveTo(X, 512); x.quadraticCurveTo(X, 512 - h * .7, e, 512 - h); x.stroke(); x.lineWidth = 10; x.beginPath(); x.moveTo(e, 512 - h); x.lineTo(e + (e - X) * .3, 512 - h - 44); x.stroke(); }
    for (let i = 0; i < 26; i++) { const X = 1044 + r() * 470; x.strokeStyle = `hsl(${70 + r() * 25},45%,${30 + r() * 16}%)`; x.lineWidth = 9; x.beginPath(); x.moveTo(X, 512); x.lineTo(X + r() * 16 - 8, 130); x.stroke(); for (let j = 0; j < 7; j++) { const s = r() > .5 ? 1 : -1, Y = 60 + r() * 330; x.strokeStyle = `hsl(${84 + r() * 22},${50 + r() * 15}%,${28 + r() * 22}%)`; x.lineWidth = 8; x.beginPath(); x.moveTo(X, Y + 60); x.quadraticCurveTo(X + s * 34, Y - 40, X + s * (70 + r() * 40), Y + 30 + r() * 70); x.stroke(); } }
    for (let i = 0; i < 60; i++) { const X = 1556 + r() * 470, h = 200 + r() * 180; x.strokeStyle = `hsl(100,45%,${22 + r() * 14}%)`; x.lineWidth = 6; x.beginPath(); x.moveTo(X, 512); x.lineTo(X + r() * 30 - 15, 512 - h); x.stroke(); for (let j = 0; j < 5; j++) { x.fillStyle = `hsl(105,45%,${20 + r() * 16}%)`; x.beginPath(); x.ellipse(X + r() * 60 - 30, 512 - r() * h * .85, 26, 7, r() * 3, 0, 7); x.fill(); } const o = r() > .4; for (let k = 0; k < 14; k++) { x.fillStyle = `hsl(${(o ? 26 : 45) + r() * 6},100%,${46 + r() * 14}%)`; x.beginPath(); x.arc(X + r() * 34 - 17, 512 - h + r() * 26 - 13, 9, 0, 7); x.fill(); } }
  })); }
function crossCards(w, h, tile, n = 3, spread = 0) { const l = []; for (let i = 0; i < n; i++) { const g = quad(w, h, ...tile); g.translate(0, h / 2 - .03, spread * (i - (n - 1) / 2)); g.rotateY(spread ? 0 : i * Math.PI / n); setN(g, v => v.set(v.x * .5, 1.6, v.z * .5)); shade(g, v => { const a = lerp(.45, 1.1, clamp(v.y / h)); return [a, a, a]; }); l.push({ g }); } return merge(l); }

// ---------- instancing ----------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
class Pool {
  constructor(scene, geo, mat, cap, { cast = true, recv = true, layer = 0 } = {}) { this.m = new THREE.InstancedMesh(geo, mat, cap); this.m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); this.m.frustumCulled = false; this.m.castShadow = cast; this.m.receiveShadow = recv; if (layer) this.m.layers.set(layer); this.cap = cap; this.n = 0; scene.add(this.m); }
  begin() { this.n = 0; }
  put(o) { if (this.n >= this.cap) return; o.mat.toArray(this.m.instanceMatrix.array, this.n * 16); this.m.instanceColor.array.set(o.tint, this.n * 3); this.n++; }
  end() { this.m.count = this.n; this.m.visible = this.n > 0; for (const a of [this.m.instanceMatrix, this.m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; } }
}
export class Flora {
  constructor(scene, A, M, q) {
    this.q = q; this.chunks = new Map(); this.acc = 9; const S = this.S = {}, V = A.veg;
    const tree = (id, t, cap, bark) => {
      const lm = leafMat(t.atlas, id, { sway: .045 }), bm = t.billTex && leafMat(t.billTex, id + 'b', { sway: .02, bright: 1.75, trans: .4 });
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: t.atlas, alphaTest: .4, side: THREE.DoubleSide });
      const s = S[id] = { near: [new Pool(scene, t.trunk, bark, cap), new Pool(scene, t.cards, lm, cap)], far: t.bill && [new Pool(scene, t.bill, bm, cap * 26, { cast: false, recv: false })], R: q.treeNear, max: 900, tree: true }; s.near[1].m.customDepthMaterial = dm; return s;
    };
    const bark = v => new THREE.MeshStandardMaterial({ map: v.bark, roughness: .95, color: 0xe8ded0 });
    tree('jaca', scannedTree(V.jaca, 12.5, 1, { tint: [.78, 1.1, .55] }), 26, bark(V.jaca));
    tree('gul', scannedTree(V.jaca, 10, 2, { tint: [.8, 1.1, .5], flower: [3.3, .62, .16] }), 14, bark(V.jaca));
    tree('jungle', scannedTree(V.jungle, 9.5, 3, { tint: [.9, 1.12, .62], grow: 1.35 }), 48, bark(V.jungle));
    tree('acacia', scannedTree(V.acacia, 5.4, 4, { tint: [.95, 1.0, .72] }), 30, bark(V.acacia));
    tree('fir', scannedTree(V.fir, 16, 5, { tint: [.62, .82, .62], grow: 1.45 }), 34, bark(V.fir));
    const pg = palmGeo(9.5, 4); const ft = frondTex(); tree('palm', { ...pg, atlas: ft }, 60, M.palm); S.palm.R = 420; S.palm.near[1].m.material = leafMat(ft, 'palm', { sway: .09, bright: 1.25 });
    const small = (id, geo, mat, cap, max, cast = false) => { S[id] = { near: [new Pool(scene, geo, mat, cap, { cast, layer: q.reflGrass ? 0 : 1 })], R: max, max }; };
    const T = (i, h = 1) => [i % 3 / 3, i < 3 ? .5 : 0, i % 3 / 3 + 1 / 3, (i < 3 ? .5 : 0) + .5 * h];
    const pm = leafMat(V.plants, 'plants', { sway: .28, ground: true, bright: 2.0 }), k = q.grass;
    small('grassA', crossCards(1.5, .62, T(0, .46), 3), pm, 2600 * k | 0, 62); small('grassB', crossCards(1.5, .66, T(1, .45), 3), pm, 2200 * k | 0, 62);
    small('fern', crossCards(1.25, .56, T(2, .45), 3), pm, 420 * k | 0, 80); small('shrub', crossCards(1.8, 1.7, T(3), 3), pm, 320 * k | 0, 110); small('scrub', crossCards(1.3, 1.0, T(5, .78), 3), pm, 520 * k | 0, 130);
    const bush = (v, seed, tint) => { const r = rng(seed), l = []; for (let i = 0; i < 9; i++) { const t = (r() * 4) | 0, g = quad(1.7, 1.5, t % 2 * .5, t > 1 ? 0 : .5, t % 2 * .5 + .5, t > 1 ? .5 : 1); g.rotateX(-r() * .5); g.rotateY(r() * TAU); g.translate(r() * 1.1 - .55, .35 + r() * .55, r() * 1.1 - .55); setN(g, n => { n.y += .5; }); shade(g, n => { const a = lerp(.4, 1.1, clamp(n.y / 1.4)); return tint.map(z => z * a); }); l.push({ g }); } return merge(l); };
    small('bush', bush(V.jungle, 8, [.85, 1.1, .6]), leafMat(V.jungle.atlas, 'bush', { sway: .03, ground: true }), 520 * k | 0, 190, true); small('bushA', bush(V.acacia, 9, [1, 1, .75]), leafMat(V.acacia.atlas, 'bushA', { sway: .03, ground: true }), 260 * k | 0, 170, true);
    const cm = leafMat(cropTex(), 'crop', { sway: .10, ground: true, bright: 1.15 }), C = (i, w, h, n, sp) => crossCards(w, h, [i / 4, 0, i / 4 + .25, 1], n, sp);
    small('mustard', C(0, 2.0, 1.3, 3), cm, 2600 * k | 0, 78); small('wheat', C(1, 2.0, 1.0, 3), cm, 2400 * k | 0, 78); small('cane', C(2, 2.4, 2.6, 3, .8), cm, 1500 * k | 0, 105); small('marigold', C(3, 1.3, .8, 3), cm, 260 * k | 0, 90);
    for (const [n, sc] of [['rockA', 1], ['rockB', .7], ['rockC', .7]]) { const mt = patch(M['prop_' + n].clone(), s => { s.uniforms.uWet = U.wet; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=1.-.4*uWet;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor*=1.-.5*uWet;'); }, 'rock'); mt.vertexColors = false; const g = geoFrom(A.propGeo[n], sc); S[n] = { near: [new Pool(scene, g, mt, 150)], R: 260, max: 260 }; }
  }
  scatter(i) { // everything growing on chunk i
    const out = [], s0 = i * CH, r = rng(i * 17 + 5), f = {}, pt = {}, q = this.q;
    const put = (id, s, d, sc, tint = [1, 1, 1], tilt = 0, sink = 0) => {
      R.frame(s, f); const h = R.terrain(s, d, f); const e = .8, sl = Math.abs(R.terrain(s, d + e, f) - R.terrain(s, d - e, f)) / (2 * e); const lk = R.lakeAt(s); if (lk && f.y + h < lk.y + .15 && Math.sign(d) === lk.side) return; if (id.startsWith('rock')) sink += sl * sc * .5 + .05 * sc; if (sl > (id.startsWith('rock') ? 1.5 : id === 'bush' ? 1.6 : 1.05)) return;
      R.place(f, d, pt); _q.setFromAxisAngle(Y, r() * TAU); _p.set(pt.x, f.y + h - sink, pt.z); _s.setScalar(sc); if (id.startsWith('rock')) { _q.setFromEuler(new THREE.Euler(r() * .7 - .35, r() * TAU, r() * .7 - .35)); _s.set(sc * (.8 + r() * .5), sc * (.7 + r() * .5), sc * (.8 + r() * .5)); }
      const v = .82 + r() * .36; out.push({ id, x: _p.x, y: _p.y, z: _p.z, mat: _m.compose(_p, _q, _s).clone(), tint: tint.map(t => t * v) });
    };
    const w = R.biomeW(s0 + 32), S = () => s0 + r() * CH, side = () => r() < .5 ? -1 : 1, clear = (s, d) => !(R.flat(s) > .05 && d < 3 && d > -56) && !this.blocked?.(s, d);
    const many = (n, fn) => { n *= 1; for (let k = 0; k < n; k++) if (k < Math.floor(n) || r() < n % 1) fn(); };
    const T = (id, n, a, b, s1, s2, pw = 1.6, tint) => many(n, () => { const s = S(), d = side() * (a + (b - a) * r() ** pw); if (clear(s, d)) put(id, s, d, lerp(s1, s2, r()), tint, 0, .08); });
    if (w[0] > .02) { const k = w[0]; T('jungle', 30 * k, 10, 120, .7, 1.4); T('jungle', 75 * k, 90, 420, .9, 1.7, 1); T('jaca', 5.5 * k, 13, 260, .65, 1.05); T('gul', 1.1 * k, 9.5, 40, .7, 1, 1); T('palm', 4.5 * k, 10, 130, .75, 1.25, 1.3); T('bush', 46 * k, 7, 110, .7, 1.9); T('fern', 40 * k * q.grass, 6.4, 40, .7, 1.8); T('grassA', 300 * k * q.grass, 6.1, 60, .7, 1.5, 1.7, [.8, 1.2, .55]); T('shrub', 9 * k, 7, 50, .6, 1.1, 1, [.8, 1.2, .6]); T('rockA', 4 * k, 7, 70, .4, 1.6); T('rockC', 3 * k, 6.6, 60, .3, 1); }
    if (w[1] > .02) { const k = w[1]; T('jaca', 2.4 * k, 9.5, 300, .7, 1.05, 1.5); T('gul', .55 * k, 9, 30, .7, 1, 1); T('jungle', 5 * k, 60, 420, .8, 1.5, 1); T('palm', .8 * k, 12, 160, .8, 1.2); T('grassA', 240 * k * q.grass, 6, 11, .6, 1.3, 1, [.85, 1.15, .5]); T('grassB', 90 * k * q.grass, 5.8, 10, .6, 1.2, 1, [1.1, 1.1, .7]); T('marigold', 6 * k, 6.5, 9, .7, 1.2, 1); T('bush', 5 * k, 8, 60, .5, 1.1);
      const st = 1.9 / Math.sqrt(q.grass); for (let s = s0; s < s0 + CH; s += st) for (const g of [-1, 1]) for (let d = 10.2; d < 74; d += st * (d > 45 ? 1.5 : 1)) { const F = fieldAt(s, g * d); if (!F.t || F.e < .9 || (d - 9) % 44 < 1.2 || r() > k) continue; const D = g * (d + r() * .4); if (!clear(s, D)) continue; const id = F.t === 1 ? 'mustard' : F.t === 2 ? 'wheat' : 'cane'; const n = out.length; put(id, s + r() * .5, D, .85 + r() * .4); if (out.length > n) { const o = out[n]; _q.setFromAxisAngle(Y, r() * TAU); _p.set(o.x, o.y, o.z); _s.setScalar(.85 + r() * .35); o.mat.compose(_p, _q, _s); } } }
    if (w[2] > .02) { const k = w[2]; T('acacia', 2.6 * k, 9, 280, .7, 1.25, 1.5, [1, 1, .9]); T('scrub', 24 * k, 6.5, 150, .6, 1.7, 1.5, [1.05, 1, .8]); T('grassB', 85 * k * q.grass, 6.2, 55, .5, 1.1, 1.5, [1.25, 1.05, .7]); T('bushA', 5 * k, 8, 130, .4, .9); T('rockB', 1.3 * k, 8, 100, .3, 1.1); T('palm', .22 * k, 20, 120, .7, .9); }
    if (w[3] > .02) { const k = w[3]; T('fir', 21 * k, 11, 330, .55, 1.35, 1.5); T('scrub', 9 * k, 7, 90, .5, 1.2, 1.5, [.9, 1, .8]); T('grassB', 95 * k * q.grass, 6.2, 50, .5, 1, 1.6, [.9, 1, .65]); T('rockA', 9 * k, 6.6, 110, .4, 2.4); T('rockB', 8 * k, 6.4, 80, .3, 1.5); T('bushA', 5 * k, 7.5, 80, .4, .8, 1.5, [.8, 1, .8]); }
    const dh = R.dhabaNear(s0 + 32).s; for (const [a, b] of [[-17, -20], [20, -44], [-40, -45], [38, -14]]) if (dh + a >= s0 && dh + a < s0 + CH) put('jaca', dh + a, b, .95 + r() * .2);
    this.chunks.set(i, out); this.acc = 9;
  }
  trunks(i) { const R0 = { jungle: .30, jaca: .42, gul: .30, palm: .20, acacia: .24, fir: .26 }, o = [], v = new THREE.Vector3(); for (const t of this.chunks.get(i) || []) { const r = R0[t.id]; if (r) o.push([t.x, t.z, r * v.setFromMatrixScale(t.mat).y, 'tree']); } return o; } // solid trunks for collisions
  drop(i) { this.chunks.delete(i); this.acc = 9; }
  update(dt, cam, cone) { // re-sort instances into near meshes, far billboards or nothing
    this.acc += dt; if (this.acc < .22) return; this.acc = 0; const S = this.S; for (const k in S) { S[k].near.forEach(p => p.begin()); S[k].far?.forEach(p => p.begin()); }
    const e = cam.matrixWorld.elements, cx = e[12], cz = e[14], dx = -e[8], dz = -e[10], l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    const order = [...this.chunks.keys()].sort((a, b) => Math.abs(a * CH + 32 + cz) - Math.abs(b * CH + 32 + cz));
    for (const k of order) for (const o of this.chunks.get(k)) {
      const s = S[o.id], x = o.x - cx, z = o.z - cz, d = Math.sqrt(x * x + z * z); if (d > s.max) continue;
      const f = x * ux + z * uz; if (cone && d > (s.tree ? 45 : 9) && f < d * cone) continue;
      if (d < s.R && (!s.far || s.near[0].n < s.near[0].cap)) s.near.forEach(p => p.put(o)); else s.far?.forEach(p => p.put(o));
    }
    for (const k in S) { S[k].near.forEach(p => p.end()); S[k].far?.forEach(p => p.end()); }
  }
}
