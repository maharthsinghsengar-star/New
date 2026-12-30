import * as THREE from '../vendor/three.module.min.js';
export { THREE };

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;

// ---------- deterministic hashing and noise ----------
export function hash(n) { n = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
export const hash2 = (x, y) => hash((Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663)) | 0);
export function rng(seed) { let s = (seed * 7919 + 13) | 0; return () => hash(s = (s + 0x6d2b79f5) | 0); }
const q5 = t => t * t * t * (t * (t * 6 - 15) + 10);
// 1D gradient noise, C2 continuous, roughly -0.5..0.5
export function n1(x, seed = 0) {
  const i = Math.floor(x), f = x - i, a = hash(i * 131 + seed * 7177) * 2 - 1, b = hash((i + 1) * 131 + seed * 7177) * 2 - 1;
  return lerp(a * f, b * (f - 1), q5(f));
}
// 2D value noise 0..1
export function n2(x, y, seed = 0) {
  const i = Math.floor(x), j = Math.floor(y), f = q5(x - i), g = q5(y - j), s = seed * 911;
  const a = hash2(i + s, j), b = hash2(i + 1 + s, j), c = hash2(i + s, j + 1), d = hash2(i + 1 + s, j + 1);
  return lerp(lerp(a, b, f), lerp(c, d, f), g);
}
export function fbm(x, y, o = 4, seed = 0) { let v = 0, a = .5, t = 0; for (let k = 0; k < o; k++) { v += a * n2(x, y, seed + k); t += a; a *= .5; x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; } return v / t; }
export function ridge(x, y, o = 4, seed = 0) { let v = 0, a = .5, t = 0; for (let k = 0; k < o; k++) { const n = 1 - Math.abs(n2(x, y, seed + k) * 2 - 1); v += a * n * n; t += a; a *= .5; x = x * 2.1 + 11.3; y = y * 2.1 + 5.9; } return v / t; }

export const ART = { k: 1, d: 1 }; // k: scale of painted canvases, d: roundness of curved parts; phones use less of both
const seg = (n, lo = 5) => ART.d === 1 ? n : Math.max(Math.min(n, lo), Math.round(n * ART.d));

// ---------- geometry helpers ----------
const V = THREE.Vector3;
export function rbox(w, h, d, r = .02, k = 2) {
  r = Math.min(r, w / 2, h / 2, d / 2); if (ART.d < 1 && r < .06) k = 1; const n = k * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed(), p = g.attributes.position, nn = g.attributes.normal, hs = .5 / n;
  const v = new V(), m = new V(), b = new V(w / 2 - r, h / 2 - r, d / 2 - r);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); m.copy(v);
    m.x -= Math.sign(m.x) * hs; m.y -= Math.sign(m.y) * hs; m.z -= Math.sign(m.z) * hs;
    m.set(Math.abs(m.x) < 1e-5 ? 0 : m.x, Math.abs(m.y) < 1e-5 ? 0 : m.y, Math.abs(m.z) < 1e-5 ? 0 : m.z).normalize();
    p.setXYZ(i, b.x * Math.sign(v.x) + m.x * r, b.y * Math.sign(v.y) + m.y * r, b.z * Math.sign(v.z) + m.z * r); nn.setXYZ(i, m.x, m.y, m.z);
  }
  return g;
}
export const cyl = (r1, r2, h, n = 20, open = false) => new THREE.CylinderGeometry(r1, r2, h, seg(n, 6), 1, open);
export const sph = (r, a = 18, b = 12) => new THREE.SphereGeometry(r, seg(a, 6), seg(b, 4));
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const tor = (R, r, a = 12, b = 32, arc = TAU) => new THREE.TorusGeometry(R, r, seg(a, 5), seg(b, 10), arc);
export const lathe = (pts, n = 32) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg(n, 6));
export function tube(pts, r = .02, sg = 24, rad = 8, closed = false) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V(...p)), closed), seg(sg, 8), r, seg(rad, 5), closed); }
export function capsule(a, b, r1, r2 = r1, n = 10) { // tapered limb between two points
  const A = new V(...a), B = new V(...b), d = B.clone().sub(A), L = d.length(), pts = [], q = ART.d < 1 ? 2 : 4;
  for (let i = 0; i <= q; i++) { const t = -Math.PI / 2 + i / q * Math.PI / 2; pts.push([Math.cos(t) * r1 + 1e-4, Math.sin(t) * r1]); }
  for (let i = 0; i <= q; i++) { const t = i / q * Math.PI / 2; pts.push([Math.cos(t) * r2 + 1e-4, L + Math.sin(t) * r2]); }
  const g = lathe(pts, n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.normalize())); g.translate(...a); return g;
}
export function shapeGeo(outline, holes, depth, bevel = .012, curve = 6) {
  const s = outline instanceof THREE.Shape ? outline : poly(outline); (holes || []).forEach(h => s.holes.push(h instanceof THREE.Path ? h : poly(h, true)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: curve });
}
// polygon with rounded corners: points are [x, y, radius?]
export function poly(pts, hole = false) {
  const s = hole ? new THREE.Path() : new THREE.Shape(), n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = p[2] || 0;
    if (!r) { i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]); continue; }
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), q = Math.min(r, la / 2, lb / 2);
    const x1 = p[0] + (a[0] - p[0]) / la * q, y1 = p[1] + (a[1] - p[1]) / la * q, x2 = p[0] + (b[0] - p[0]) / lb * q, y2 = p[1] + (b[1] - p[1]) / lb * q;
    i ? s.lineTo(x1, y1) : s.moveTo(x1, y1); s.quadraticCurveTo(p[0], p[1], x2, y2);
  }
  s.closePath(); return s;
}
export function uvBox(g, sc = 1) { // box-projected UVs in metres
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    const a = x > y && x > z ? [p.getZ(i), p.getY(i)] : y > z ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    u[i * 2] = a[0] * sc; u[i * 2 + 1] = a[1] * sc;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g;
}
export function uvFit(g, ax, ay, x0, x1, y0, y1) { // planar 0..1 UVs over a rectangle; axis names 'x','y','z'
  const p = g.attributes.position, u = new Float32Array(p.count * 2), ix = 'xyz'.indexOf(ax), iy = 'xyz'.indexOf(ay);
  for (let i = 0; i < p.count; i++) { u[i * 2] = (p.getComponent(i, ix) - x0) / (x1 - x0); u[i * 2 + 1] = (p.getComponent(i, iy) - y0) / (y1 - y0); }
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g;
}
export function xf(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const m = new THREE.Matrix4().compose(new V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), Array.isArray(s) ? new V(...s) : new V(s, s, s));
  g.applyMatrix4(m); if (m.determinant() < 0) flip(g); return g;
}
function flip(g) { if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } } else for (const k in g.attributes) { const at = g.attributes[k], s = at.itemSize, a = at.array; for (let i = 0; i < at.count; i += 3) for (let c = 0; c < s; c++) { const t = a[i * s + c]; a[i * s + c] = a[(i + 1) * s + c]; a[(i + 1) * s + c] = t; } } }

const _c = new THREE.Color();
export function merge(list) { // [{g, color}] -> one non-indexed geometry with position/normal/uv/color
  let n = 0; for (const e of list) { if (e.g.index) e.g = e.g.toNonIndexed(); n += e.g.attributes.position.count; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3); let o = 0;
  for (const { g, color } of list) {
    const c = g.attributes.position.count; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2);
    if (g.attributes.color) C.set(g.attributes.color.array, o * 3); else { _c.set(color ?? 0xffffff); for (let i = o; i < o + c; i++) { C[i * 3] = _c.r; C[i * 3 + 1] = _c.g; C[i * 3 + 2] = _c.b; } }
    o += c;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
// Collects parts by material, then merges to one mesh per material.
export class Kit {
  constructor() { this.b = {}; }
  add(mat, g, color, ...t) { if (t.length) xf(g, ...t); (this.b[mat] ||= []).push({ g, color }); return this; }
  both(mat, mk, color, x, ...t) { this.add(mat, mk(), color, x, ...t); const g = xf(mk(), x, ...t); return this.add(mat, xf(g, 0, 0, 0, 0, 0, 0, [-1, 1, 1]), color); }
  geos() { const o = {}; for (const k in this.b) o[k] = merge(this.b[k]); return o; }
  build(mats, group = new THREE.Group(), shadow = true) { const G = this.geos(); for (const k in G) { const m = new THREE.Mesh(G[k], mats[k]); if (!mats[k]) console.warn('no material', k); m.castShadow = shadow && !mats[k]?.transparent; m.receiveShadow = true; m.name = k; group.add(m); } return group; }
}
// Some phone browsers ignore textAlign for Hindi and start the words at the centre line instead. So centring is done here,
// from where the ink really lands: each text is painted once on a spare canvas, always left aligned, and its pixels are found.
const inks = new Map(); let spare;
function ink(font, t) {
  const key = font + '|' + t; let k = inks.get(key); if (k) return k; const W = 2048, H = 160, X = 500, px = t.length > 26 ? 32 : 64; if (!spare) { const c = document.createElement('canvas'); c.width = W; c.height = H; spare = c.getContext('2d', { willReadFrequently: true }); }
  spare.clearRect(0, 0, W, H); spare.font = font.replace(/[\d.]+px/, px + 'px'); spare.textBaseline = 'middle'; spare.textAlign = 'left'; spare.fillStyle = '#000'; spare.fillText(t, X, H / 2); const d = spare.getImageData(0, 0, W, H).data; let l = W, r = -1; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 60) { if (x < l) l = x; if (x > r) r = x; }
  k = r < 0 ? { l: 0, r: spare.measureText(t).width / px } : { l: (l - X) / px, r: (r + 1 - X) / px }; inks.set(key, k); return k;
}
function steady(x) {
  const size = () => +/([\d.]+)px/.exec(x.font)[1], P = Object.getPrototypeOf(x); x.measureText = t => { const k = ink(x.font, t); return { width: (k.r - k.l) * size() }; };
  for (const f of ['fillText', 'strokeText']) x[f] = (t, cx, cy, fit) => { const al = x.textAlign; t = String(t); if (fit && x.measureText(t).width > fit) { const q = fit / x.measureText(t).width; x.save(); x.translate(cx, cy); x.scale(q, 1); x[f](t, 0, 0); x.restore(); return; } if (al === 'center' || al === 'right') { const k = ink(x.font, t); cx -= (al === 'center' ? (k.l + k.r) / 2 : k.r) * size(); x.textAlign = 'left'; } P[f].call(x, t, cx, cy); x.textAlign = al; }; return x;
}
export function canvas(w, h, draw) { const c = document.createElement('canvas'), k = w > 600 ? ART.k : 1; c.width = w * k; c.height = h * k; const x = steady(c.getContext('2d')); x.scale(k, k); draw(x, w, h); return c; }
export const freeAfterUpload = root => root.traverse(m => { if (m.isMesh && !m.isInstancedMesh && !m.userData.keep) { const g = m.geometry, f = function () { this.array = null; }; for (const k in g.attributes) g.attributes[k].onUpload(f); g.index?.onUpload(f); } });
export function ctex(c, { srgb = true, repeat = false, aniso = 8 } = {}) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; }
