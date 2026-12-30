// Crash damage: pushes real vertices in where something hit, bends the normals with them and scrapes the paint.
import { THREE, clamp, smooth } from './util.js';
const PAINTED = new Set(['paint', 'body', 'side', 'sideM', 'front', 'carpaint', 'bumper', 'tail', 'crown', 'visor', 'chevron', 'gloss', 'planks']), PANELS = new Set(['body', 'side', 'sideM', 'front', 'carpaint', 'bumper', 'tail']), _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3(), _g = new THREE.Vector3();
function tessellate(g, max) { // split long edges so flat panels have something to bend
  g = g.index ? g.toNonIndexed() : g; const keys = ['position', 'normal', 'uv', 'color'].filter(k => g.attributes[k]), A = keys.map(k => g.attributes[k]), S = A.map(a => a.itemSize), W = S.reduce((a, b) => a + b, 0), out = [], st = [], get = i => { const v = []; A.forEach((a, k) => { for (let j = 0; j < S[k]; j++) v.push(a.array[i * S[k] + j]); }); return v; }, L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), mid = (a, b) => a.map((v, j) => (v + b[j]) / 2);
  for (let i = 0; i < A[0].count; i += 3) { st.push([get(i), get(i + 1), get(i + 2)]); while (st.length) { const [a, b, c] = st.pop(), x = L(a, b), y = L(b, c), z = L(c, a), m = Math.max(x, y, z); if (m <= max) { out.push(a, b, c); continue; } if (m === x) { const q = mid(a, b); st.push([a, q, c], [q, b, c]); } else if (m === y) { const q = mid(b, c); st.push([a, b, q], [a, q, c]); } else { const q = mid(c, a); st.push([a, b, q], [q, b, c]); } } }
  const o = new THREE.BufferGeometry(); let off = 0; keys.forEach((k, i) => { const f = new Float32Array(out.length * S[i]); for (let v = 0; v < out.length; v++) for (let j = 0; j < S[i]; j++) f[v * S[i] + j] = out[v][off + j]; o.setAttribute(k, new THREE.BufferAttribute(f, S[i])); off += S[i]; }); o.boundingSphere = g.boundingSphere; o.boundingBox = g.boundingBox; return o;
}
export class Dents {
  constructor(root, meshes, { clone = false, max = .2, limit = .34 } = {}) { this.root = root; this.limit = limit; this.items = meshes.map(m => { const shared = m.geometry; m.geometry = PANELS.has(m.name) ? tessellate(shared, max) : clone ? shared.clone() : shared; return { m, shared: clone ? shared : null, base: null }; }); this.n = 0; }
  // p, dir: contact point and inward direction in the root's own space
  hit(p, dir, depth, rad) {
    this.n++; const seed = this.n * 2.37 + p.x * 3.1; this.root.updateWorldMatrix(true, false); const inv = _i.copy(this.root.matrixWorld).invert();
    for (const it of this.items) {
      const m = it.m, G = m.geometry.attributes, P = G.position.array, N = G.normal.array, C = G.color?.array, same = m.parent === this.root && m.matrix.equals(ID); m.updateWorldMatrix(true, false); let q = p, d = dir; if (!same) { _m.multiplyMatrices(inv, m.matrixWorld).invert(); q = _p.copy(p).applyMatrix4(_m); d = _d.copy(dir).transformDirection(_m); }
      const paint = PAINTED.has(m.name), qx = q.x, qy = q.y, qz = q.z, dx = d.x, dy = d.y, dz = d.z, r2 = rad * rad; let hit = false;
      const h = (x, y, z) => { const e = (x - qx) ** 2 + (y - qy) ** 2 + (z - qz) ** 2; if (e >= r2) return 0; const f = 1 - e / r2, w = Math.sin(x * 21 + y * 13 + seed) * Math.sin(y * 24 - z * 17 + seed * 1.7), c = 1 - Math.abs(Math.sin(x * 9 - y * 11 + z * 10 + seed * .6)); return depth * f * f * (.72 + .26 * w + .34 * c); };
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2]; if (Math.abs(x - qx) > rad || Math.abs(y - qy) > rad || Math.abs(z - qz) > rad) continue; const a = h(x, y, z); if (a < .0008) continue;
        if (!hit) { hit = true; it.base ||= { p: P.slice(), n: N.slice(), c: C?.slice() }; } const B = it.base, e = .012;
        _g.set(h(x + e, y, z) - a, h(x, y + e, z) - a, h(x, y, z + e) - a).multiplyScalar(1 / e); const nd = N[i] * dx + N[i + 1] * dy + N[i + 2] * dz, k = nd / Math.max(.35, 1 + _g.x * dx + _g.y * dy + _g.z * dz); _n.set(N[i] - _g.x * k, N[i + 1] - _g.y * k, N[i + 2] - _g.z * k).normalize(); N[i] = _n.x; N[i + 1] = _n.y; N[i + 2] = _n.z;
        let ox = x + dx * a - B.p[i], oy = y + dy * a - B.p[i + 1], oz = z + dz * a - B.p[i + 2]; const l = Math.hypot(ox, oy, oz), s = l > this.limit ? this.limit / l : 1; P[i] = B.p[i] + ox * s; P[i + 1] = B.p[i + 1] + oy * s; P[i + 2] = B.p[i + 2] + oz * s;
        if (C && paint) { const f = 1 - Math.hypot(x - qx, y - qy, z - qz) / rad, w = .5 + .5 * Math.sin(x * 47 + z * 39 + seed) * Math.sin(y * 71 + seed * 2.1), t = clamp(smooth(.25, .95, f * (.62 + .75 * w)) * .85); C[i] += (.17 - C[i]) * t; C[i + 1] += (.155 - C[i + 1]) * t; C[i + 2] += (.14 - C[i + 2]) * t; }
      }
      if (hit) { G.position.needsUpdate = G.normal.needsUpdate = true; if (C) G.color.needsUpdate = true; }
    }
  }
  relax(k) { for (const it of this.items) if (it.base) { const G = it.m.geometry.attributes, mix = (a, b) => { for (let i = 0; i < a.length; i++) a[i] += (b[i] - a[i]) * k; }; mix(G.position.array, it.base.p); mix(G.normal.array, it.base.n); if (it.base.c) { mix(G.color.array, it.base.c); G.color.needsUpdate = true; } G.position.needsUpdate = G.normal.needsUpdate = true; } } // beat the panels part of the way back
  reset() { for (const it of this.items) if (it.base) { const G = it.m.geometry.attributes; G.position.array.set(it.base.p); G.normal.array.set(it.base.n); if (it.base.c) G.color.array.set(it.base.c); G.position.needsUpdate = G.normal.needsUpdate = true; if (G.color) G.color.needsUpdate = true; it.base = null; } this.n = 0; }
  dispose() { for (const it of this.items) if (it.shared) { it.m.geometry.dispose(); it.m.geometry = it.shared; } }
}
const ID = new THREE.Matrix4();
