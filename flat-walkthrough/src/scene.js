// Builds the flat: architecture, furniture and lights, organised as "sets".
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import * as T from './textures.js';
const { rnd, rr } = T;

export const H = 2.85; // ceiling height
const loader = new THREE.TextureLoader();
const loadTex = url => new Promise(r => loader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; r(t); }));

// ------------------------------------------------------------------ helpers
function worldUV(geo, scale = 1) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u * scale, v * scale);
  }
  uv.needsUpdate = true; return geo;
}
// box from extents, world-space UVs
function B(parent, mat, x0, x1, y0, y1, z0, z1, { uv = 1, cast = true, recv = true } = {}) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  worldUV(g, uv);
  const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = recv; parent.add(m); return m;
}
function RB(parent, mat, w, h, d, r, x, y, z, seg = 3) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, r), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
}
function mesh(parent, geo, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m;
}
const std = (o) => new THREE.MeshStandardMaterial(o);
function repeatTex(t, rx, ry) { const c = t.clone(); c.repeat.set(rx, ry); c.needsUpdate = true; return c; }

// walls: along X at z (from x0..x1) / along Z at x, with openings
const WT = 0.14;
function wallX(p, mat, z, x0, x1, opens = [], h = H) {
  let cur = x0;
  const segs = [...opens].sort((a, b) => a.a - b.a);
  for (const o of segs) {
    if (o.a > cur) B(p, mat, cur, o.a, 0, h, z - WT / 2, z + WT / 2);
    if ((o.y0 || 0) > 0) B(p, mat, o.a, o.b, 0, o.y0, z - WT / 2, z + WT / 2);
    B(p, mat, o.a, o.b, o.y1, h, z - WT / 2, z + WT / 2);
    cur = o.b;
  }
  if (cur < x1) B(p, mat, cur, x1, 0, h, z - WT / 2, z + WT / 2);
}
function wallZ(p, mat, x, z0, z1, opens = [], h = H) {
  let cur = z0;
  for (const o of [...opens].sort((a, b) => a.a - b.a)) {
    if (o.a > cur) B(p, mat, x - WT / 2, x + WT / 2, 0, h, cur, o.a);
    if ((o.y0 || 0) > 0) B(p, mat, x - WT / 2, x + WT / 2, 0, o.y0, o.a, o.b);
    B(p, mat, x - WT / 2, x + WT / 2, o.y1, h, o.a, o.b);
    cur = o.b;
  }
  if (cur < z1) B(p, mat, x - WT / 2, x + WT / 2, 0, h, cur, z1);
}
function floorCeil(p, mats, x0, x1, z0, z1, { floor = mats.floor, ceil = true, h = H } = {}) {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), floor);
  f.rotation.x = -Math.PI / 2; f.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); f.receiveShadow = true;
  // world UVs on floor
  const uv = f.geometry.attributes.uv, pos = f.geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + (x0 + x1) / 2) / 2.4, (-pos.getY(i) + (z0 + z1) / 2) / 2.4);
  p.add(f);
  if (ceil) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mats.ceiling);
    c.rotation.x = Math.PI / 2; c.position.set((x0 + x1) / 2, h, (z0 + z1) / 2); c.receiveShadow = true; p.add(c);
  }
}
// cornice + skirting around a rectangle (inner face lines)
function trims(p, mats, x0, x1, z0, z1, { cornice = true, skirt = true, h = H } = {}) {
  const e = WT / 2;
  const lines = [[x0 + e, x1 - e, z0 + e, z0 + e, 'x'], [x0 + e, x1 - e, z1 - e, z1 - e, 'x'], [z0 + e, z1 - e, x0 + e, x0 + e, 'z'], [z0 + e, z1 - e, x1 - e, x1 - e, 'z']];
  for (const [a, b, c, , ax] of lines) {
    const inward = (c === x0 + e || c === z0 + e) ? 1 : -1;
    const steps = cornice ? [[0.05, 0.06], [0.1, 0.03], [0.14, 0.015]] : [];
    for (const [dh, dd] of steps) {
      if (ax === 'x') B(p, mats.trim, a, b, h - dh, h, Math.min(c, c + inward * dd), Math.max(c, c + inward * dd), { cast: false });
      else B(p, mats.trim, Math.min(c, c + inward * dd), Math.max(c, c + inward * dd), h - dh, h, a, b, { cast: false });
    }
    if (skirt) {
      if (ax === 'x') B(p, mats.skirt, a, b, 0, 0.08, Math.min(c, c + inward * .012), Math.max(c, c + inward * .012), { cast: false });
      else B(p, mats.skirt, Math.min(c, c + inward * .012), Math.max(c, c + inward * .012), 0, 0.08, a, b, { cast: false });
    }
  }
}

// emissive tube light + rect area light. dir = direction the wall faces (into room)
function tubeLight(p, x, y, z, dir, len = 1.2, intensity = 9, color = 0xf4f7ff) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  const ang = Math.atan2(dir.x, dir.z); g.rotation.y = ang;
  const base = new THREE.Mesh(new THREE.BoxGeometry(len + .04, .035, .03), std({ color: 0xdddddd, roughness: .6 })); base.position.z = .015; g.add(base);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, len, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: color, emissiveIntensity: 9 }));
  tube.rotation.z = Math.PI / 2; tube.position.z = .04; g.add(tube);
  const ra = new THREE.RectAreaLight(color, intensity, len, .16); ra.position.set(0, 0, .06); ra.rotation.set(.25, Math.PI, 0); g.add(ra);
  p.add(g); return g;
}
function shadowSpot(p, x, y, z, tx, ty, tz, intensity = 6, color = 0xfff1dc, angle = 1.25) {
  const s = new THREE.SpotLight(color, intensity, 0, angle, 1, 2);
  s.position.set(x, y, z); s.target.position.set(tx, ty, tz);
  s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.02; s.shadow.radius = 6;
  s.shadow.camera.near = 0.1; s.shadow.camera.far = 12;
  p.add(s, s.target); return s;
}

// --------------------------------------------------------------- furniture
function pillowGeo(w, h, d, puff = .75) {
  const g = new THREE.BoxGeometry(w, h, d, 14, 14, 4); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = x / (w / 2), ny = y / (h / 2);
    const f = (1 - nx * nx) * (1 - ny * ny);
    p.setXYZ(i, x * (1 - .07 * ny * ny), y * (1 - .07 * nx * nx), z * ((1 - puff) + puff * f));
  }
  g.computeVertexNormals(); return g;
}

function ceilingFan(p, x, z, h = H) {
  const g = new THREE.Group(); g.position.set(x, h, z);
  const body = std({ color: 0x2a221c, metalness: .55, roughness: .35 });
  const gold = std({ color: 0xb08d57, metalness: .9, roughness: .3 });
  mesh(g, new THREE.CylinderGeometry(.055, .07, .05, 24), body, 0, -.025, 0, false);
  mesh(g, new THREE.CylinderGeometry(.012, .012, .2, 10), body, 0, -.14, 0);
  const rotor = new THREE.Group(); rotor.position.y = -.27; g.add(rotor);
  const prof = [[0, -.06], [.09, -.055], [.12, -.03], [.12, .02], [.08, .05], [0, .055]].map(([a, b]) => new THREE.Vector2(a, b));
  mesh(rotor, new THREE.LatheGeometry(prof, 32), body);
  mesh(rotor, new THREE.TorusGeometry(.12, .006, 8, 40), gold).rotation.x = Math.PI / 2;
  const bladeGeo = new THREE.SphereGeometry(1, 24, 12); bladeGeo.scale(.36, .008, .065);
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group(); arm.rotation.y = i * Math.PI * 2 / 3; rotor.add(arm);
    const b = mesh(arm, bladeGeo, body, .5, 0, 0); b.rotation.x = .1;
    mesh(arm, new THREE.BoxGeometry(.12, .012, .045), gold, .16, 0, 0);
  }
  g.userData.rotor = rotor; p.add(g); return g;
}

function curtain(p, mats, x0, x1, y0, y1, z, dir = 1, { lace = false, axis = 'x' } = {}) {
  // dir: +1 means room is toward +z (or +x for axis z)
  const g = new THREE.Group(); p.add(g);
  const w = x1 - x0, hh = y1 - y0;
  const folds = (geo, amp, freq, phase = 0) => {
    const pp = geo.attributes.position;
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i); pp.setZ(i, Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.3 + y * .7) * amp * .25); }
    geo.computeVertexNormals(); return geo;
  };
  // main panels (leave a gap in the middle if lace)
  const panels = lace ? [[x0, x0 + w * .38], [x1 - w * .38, x1]] : [[x0, x1]];
  for (const [a, b] of panels) {
    const geo = folds(new THREE.PlaneGeometry(b - a, hh - .4, 90, 6), .028, 2 * Math.PI / .14);
    const m = mesh(g, geo, mats.curtain, (a + b) / 2, y0 + (hh - .4) / 2, 0); m.material.side = THREE.DoubleSide;
    const vg = folds(new THREE.PlaneGeometry(b - a, .36, 90, 2), .025, 2 * Math.PI / .17, 1);
    mesh(g, vg, mats.satin, (a + b) / 2, y1 - .2, .03);
    mesh(g, new THREE.BoxGeometry(b - a, .035, .02), mats.fringe, (a + b) / 2, y1 - .39, .04);
    for (let x = a + .08; x < b; x += .16) { const r = mesh(g, new THREE.TorusGeometry(.025, .007, 8, 16), mats.brass, x, y1 - .03, .03); }
  }
  if (lace) {
    const geo = folds(new THREE.PlaneGeometry(w * .26, hh - .1, 60, 4), .02, 2 * Math.PI / .1);
    const m = mesh(g, geo, mats.lace, (x0 + x1) / 2, y0 + (hh - .1) / 2, -.03, false);
  }
  const rod = mesh(g, new THREE.CylinderGeometry(.012, .012, w + .3, 12), mats.brass, (x0 + x1) / 2, y1 - .03, .03); rod.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) mesh(g, new THREE.SphereGeometry(.025, 12, 8), mats.brass, (x0 + x1) / 2 + s * (w / 2 + .16), y1 - .03, .03);
  if (axis === 'x') { g.position.z = z; if (dir < 0) { g.rotation.y = Math.PI; g.position.x = x0 + x1; } }
  else { // along z: build along x then rotate
    g.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; g.position.set(z, 0, 0);
    if (dir > 0) g.position.z = x0 + x1; // mirror correction
  }
  return g;
}

function plant(p, mats, x, z, { h = 1.0, type = 'banana', pot = .17 } = {}) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.name = `PLANT_${type}_${h}`; p.add(g);
  const prof = [[0, 0], [pot * .72, 0], [pot, pot * 2], [pot * 1.02, pot * 2.15], [pot * .93, pot * 2.15], [pot * .9, pot * 1.9], [0, pot * 1.9]].map(([a, b]) => new THREE.Vector2(a, b));
  mesh(g, new THREE.LatheGeometry(prof, 40), mats.pot);
  const soil = mesh(g, new THREE.CircleGeometry(pot * .9, 24), std({ color: 0x2a1d14, roughness: 1 }), 0, pot * 1.9, 0); soil.rotation.x = -Math.PI / 2;
  const n = type === 'banana' ? 7 : 6;
  for (let i = 0; i < n; i++) {
    const ang = i / n * Math.PI * 2 + rr(-.3, .3), tilt = rr(.25, .6), len = h * rr(.55, .9);
    const stem = new THREE.Group(); stem.position.y = pot * 1.9; stem.rotation.y = ang; g.add(stem);
    const sg = new THREE.CylinderGeometry(.006, .009, len, 6); sg.translate(0, len / 2, 0);
    const s = mesh(stem, sg, mats.leaf); s.rotation.z = -tilt * .6;
    // leaf
    const L = type === 'banana' ? rr(.38, .55) * h : rr(.22, .3) * h, W = type === 'banana' ? L * .32 : L * .85;
    const shape = new THREE.Shape(); shape.moveTo(0, 0);
    shape.bezierCurveTo(W * .6, L * .15, W * .55, L * .75, 0, L); shape.bezierCurveTo(-W * .55, L * .75, -W * .6, L * .15, 0, 0);
    const lg = new THREE.ShapeGeometry(shape, 16); const lp = lg.attributes.position;
    for (let k = 0; k < lp.count; k++) { const lx = lp.getX(k), ly = lp.getY(k); lp.setZ(k, -Math.pow(ly / L, 2) * L * .35 + Math.abs(lx) * .35 + (type === 'banana' ? Math.sin(ly * 40) * .004 : 0)); }
    lg.computeVertexNormals();
    const leaf = mesh(stem, lg, mats.leaf, 0, 0, 0);
    const tip = new THREE.Vector3(0, len, 0).applyEuler(new THREE.Euler(0, 0, -tilt * .6));
    leaf.position.copy(tip); leaf.rotation.set(-.3, Math.PI / 2, -tilt * 1.4);
    // midrib
    const rib = mesh(leaf, new THREE.CylinderGeometry(.002, .004, L * .95, 4), mats.leafRib, 0, L * .47, .01);
  }
  return g;
}

function books(p, x, y, z0, z1) { // shelf along z on wall x (books face +x)
  let z = z0; const cols = ['#3e0b0b', '#111b33', '#1a301a', '#121212', '#2e1c0e', '#4c1010', '#0c2626', '#6a5020', '#c8bca0', '#1a1a30', '#561f0a', '#2a0f1c'];
  const pages = std({ color: 0xefe7d6, roughness: .9 });
  while (z < z1) {
    const t = rr(.025, .05), h = rr(.21, .26), d = rr(.14, .17), col = cols[Math.floor(rnd() * cols.length)];
    const light = col !== '#c8bca0' && col !== '#8a6a2a';
    const cover = std({ color: col, roughness: .6 });
    const spine = std({ map: T.spineTexture(col, light), roughness: .55 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, t), [spine, cover, pages, pages, cover, cover]);
    b.position.set(x + d / 2, y + h / 2, z + t / 2); b.castShadow = b.receiveShadow = true; p.add(b);
    z += t + .001;
  }
}

function roseHead(mat, size) { // layered cupped petals around a bud, spiral (golden angle) order
  const g = new THREE.Group(), n = 16;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), R = size * (.38 + .62 * k), w = 1.25 + k * .9;
    const geo = new THREE.SphereGeometry(R, 12, 10, -w / 2, w, .12 + k * .15, .95 + k * .75);
    const pp = geo.attributes.position;
    for (let j = 0; j < pp.count; j++) { // flare the rim outward on outer petals, curl the edge
      const v = new THREE.Vector3().fromBufferAttribute(pp, j), th = Math.acos(THREE.MathUtils.clamp(v.y / R, -1, 1));
      const fl = 1 + Math.max(0, th - .9) * k * .55, ph = Math.atan2(v.x, v.z);
      v.x *= fl; v.z *= fl; v.y += Math.max(0, th - 1.1) * k * R * .5 - Math.abs(ph) * .08 * R;
      pp.setXYZ(j, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.rotation.y = i * 2.39996; m.position.y = -k * size * .18; m.castShadow = true; g.add(m);
  }
  const sep = std({ color: 0x3c5a24, roughness: .7, side: THREE.DoubleSide });
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(.006, size * 1.1, 4), sep); s.position.set(Math.sin(i * 1.26) * size * .45, -size * .55, Math.cos(i * 1.26) * size * .45); s.rotation.set(Math.cos(i * 1.26) * 2.3, 0, -Math.sin(i * 1.26) * 2.3); g.add(s); }
  return g;
}

function leafGeo(L, W) { // pointed oval leaf, slightly folded along the midrib and arched
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(W, L * .35, 0, L); sh.quadraticCurveTo(-W, L * .35, 0, 0);
  const geo = new THREE.ShapeGeometry(sh, 10), pp = geo.attributes.position;
  for (let j = 0; j < pp.count; j++) { const x = pp.getX(j), y = pp.getY(j); pp.setZ(j, Math.abs(x) * .35 + (y / L) ** 2 * L * .25); }
  geo.computeVertexNormals(); return geo;
}

function roses(p, x, y, z, mats) {
  const g = new THREE.Group(); g.position.set(x, y, z); p.add(g);
  const prof = []; for (let i = 0; i <= 24; i++) { const t = i / 24; prof.push(new THREE.Vector2(.03 + Math.sin(t * Math.PI) * .04 - t * .008 + (t > .86 ? (t - .86) * .28 : 0), t * .3)); }
  const glaze = new THREE.MeshPhysicalMaterial({ color: 0x0e5a2e, roughness: .18, clearcoat: 1, clearcoatRoughness: .05 });
  mesh(g, new THREE.LatheGeometry(prof, 48), glaze);
  mesh(g, new THREE.CylinderGeometry(.045, .05, .015, 32), std({ color: 0x15110c, roughness: .35 }), 0, .0075, 0);
  const petal = std({ color: 0xf2b394, roughness: .55, side: THREE.DoubleSide });
  const stemM = std({ color: 0x3f5f22, roughness: .6 }), leafM = std({ color: 0x2f5a1e, roughness: .5, side: THREE.DoubleSide });
  const heads = [[0, .47, 0, .034], [.045, .43, .02, .03], [-.04, .44, .03, .031], [.02, .41, -.045, .028], [-.03, .4, -.035, .027], [.055, .39, -.02, .025]];
  heads.forEach(([hx, hy, hz, sz], i) => {
    const top = new THREE.Vector3(hx, hy, hz), base = new THREE.Vector3(hx * .15, .26, hz * .15);
    const len = top.distanceTo(base), stem = new THREE.Mesh(new THREE.CylinderGeometry(.0025, .003, len, 6), stemM);
    stem.position.copy(top).add(base).multiplyScalar(.5); stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(base).normalize()); g.add(stem);
    const h = roseHead(petal, sz); h.position.copy(top); h.rotation.set(hz * 4, rr(0, 6), -hx * 4); g.add(h);
    for (let k = 0; k < 2; k++) {
      const lf = new THREE.Mesh(leafGeo(.05, .018), leafM), t = .35 + k * .3, a = i * 2.1 + k * 2.6;
      lf.position.copy(base).lerp(top, t); lf.rotation.set(-1.0 + rr(-.2, .2), a, 0, 'YXZ'); lf.castShadow = true; g.add(lf);
    }
  });
}

function tuftedSofa(p, mats, len, x, z, rotY, { cushions = 3, backH = .6 } = {}) {
  // built along +x from 0..len, back against z=0, seat toward +z
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; p.add(g);
  const D = .8;
  const leather = std({ map: repeatTex(mats.tuft.map, len / .5, backH / .5), bumpMap: repeatTex(mats.tuft.bump, len / .5, backH / .5), bumpScale: 4, color: 0xffffff, roughness: .32, metalness: 0 }); leather.name = 'tuftLeather';
  const baseLeather = std({ color: 0x3a1a10, roughness: .38 }); baseLeather.name = 'tuftBase';
  RB(g, baseLeather, len, .36, D - .02, .02, len / 2, .05 + .18, D / 2);
  B(g, std({ color: 0x150b07 }), .02, len - .02, 0, .05, .05, D - .05);
  RB(g, leather, len, backH, .2, .04, len / 2, .38 + backH / 2, .1);
  const cover = std({ map: repeatTex(mats.rib.map, len / .6, 1.4), bumpMap: repeatTex(mats.rib.bump, len / .6, 1.4), bumpScale: 1.5, roughness: .95, color: 0xeadfc8 });
  const seat = RB(g, cover, len - .02, .11, D - .2, .04, len / 2, .46, .2 + (D - .2) / 2);
  // front drape of the cover with lace edge
  const drape = new THREE.Mesh(new THREE.PlaneGeometry(len - .02, .32), cover); drape.position.set(len / 2, .29, D + .004); g.add(drape);
  const lace = new THREE.Mesh(new THREE.PlaneGeometry(len - .02, .03), std({ color: 0xf3eedd, roughness: 1 })); lace.position.set(len / 2, .12, D + .006); g.add(lace);
  const pg = pillowGeo(.46, .46, .15);
  for (let i = 0; i < cushions; i++) {
    const c = mesh(g, pg, mats.tweed, (i + .5) * len / cushions, .76, .3);
    c.rotation.set(-.16, rr(-.06, .06), rr(-.05, .05));
  }
  return g;
}

function coffeeTable(p, mats, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); p.add(g);
  const metal = std({ color: 0x141414, roughness: .45, metalness: .5 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(g, metal, sx * .45 - .02, sx * .45 + .02, 0, .44, sz * .25 - .02, sz * .25 + .02);
  for (let i = -4; i <= 4; i++) B(g, metal, -.45, .45, .1, .12, i * .05 - .01, i * .05 + .01);
  B(g, metal, -.47, .47, .42, .45, -.27, .27);
  const cloth = mesh(g, new THREE.PlaneGeometry(1.08, .74), mats.floral, 0, .455, 0); cloth.rotation.x = -Math.PI / 2;
  // hanging sides
  const sides = [[0, .37, 1.08, 0], [0, -.37, 1.08, Math.PI], [.54, 0, .74, Math.PI / 2], [-.54, 0, .74, -Math.PI / 2]];
  for (const [sx, sz, w, ry] of sides) {
    const geo = new THREE.PlaneGeometry(w, .2, 40, 4); const pp = geo.attributes.position;
    for (let k = 0; k < pp.count; k++) { const yy = pp.getY(k); pp.setZ(k, (.1 - yy) * .12 + Math.sin(pp.getX(k) * 30) * .006 * (.1 - yy) * 5); }
    geo.computeVertexNormals();
    const m = mesh(g, geo, mats.floralSide, sx, .355, sz); m.rotation.y = ry; m.material.side = THREE.DoubleSide;
  }
  // basket with diffuser
  const basket = mesh(g, new THREE.CylinderGeometry(.1, .09, .05, 32, 1, true), std({ color: 0xc8b48c, roughness: .9, side: THREE.DoubleSide }), 0, .485, 0);
  mesh(g, new THREE.CylinderGeometry(.09, .09, .005, 24), std({ color: 0xc8b48c, roughness: .9 }), 0, .462, 0);
  mesh(g, new THREE.SphereGeometry(.03, 16, 12), std({ color: 0x8a6436, roughness: .6 }), 0, .495, 0).scale.y = 1.4;
  return g;
}

function fanChair(p, mats, x, z, ry) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; p.add(g);
  const black = std({ color: 0x0d0d0f, roughness: .35, metalness: .3 }), seat = std({ color: 0x1a1d24, roughness: .45 });
  const silver = std({ color: 0xcfcfcf, metalness: 1, roughness: .2 });
  RB(g, seat, .42, .06, .42, .02, 0, .47, 0);
  B(g, black, -.2, .2, .42, .45, -.2, .2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = mesh(g, new THREE.CylinderGeometry(.012, .009, .45, 8), black, sx * .17, .22, sz * .17); l.rotation.set(sz * .08, 0, -sx * .08); }
  for (let i = 0; i < 8; i++) {
    const t = i / 7 - .5, len = .55;
    const rod = new THREE.Group(); rod.position.set(t * .26, .48, -.2); rod.rotation.set(-.12, 0, -t * .55); g.add(rod);
    const cg = new THREE.CylinderGeometry(.008, .01, len, 8); cg.translate(0, len / 2, 0);
    mesh(rod, cg, black); mesh(rod, new THREE.CylinderGeometry(.011, .011, .03, 10), silver, 0, len, 0);
    mesh(rod, new THREE.SphereGeometry(.011, 10, 6), silver, 0, len + .015, 0);
  }
  return g;
}

function door(p, mats, w, h, glossy = true) { // pivot at hinge (x=0), extends to +x
  const g = new THREE.Group(); p.add(g);
  const m = glossy ? mats.doorGloss : mats.doorWood;
  B(g, m, 0, w, 0, h, -.02, .02);
  const handle = std({ color: 0xc9c9c9, metalness: 1, roughness: .25 });
  B(g, handle, w - .12, w - .1, 1.0, 1.15, .02, .045);
  B(g, handle, w - .2, w - .06, 1.08, 1.1, .04, .05);
  return g;
}

function grillDoorLeaf(mats, w, h, mirror) { // pivot at hinge x=0, leaf extends toward +x (or -x if mirror)
  const g = new THREE.Group(), m = mats.grill, s = mirror ? -1 : 1;
  const bar = (x0, x1, y0, y1, z0 = -.015, z1 = .015) => B(g, m, Math.min(s * x0, s * x1), Math.max(s * x0, s * x1), y0, y1, z0, z1);
  bar(0, .04, 0, h); bar(w - .04, w, 0, h); bar(0, w, h - .04, h); bar(0, w, 0, .04);
  bar(0, w, 1.05, 1.1); bar(0, w, .92, .96); bar(0, w, .5, .53);
  // lower panels (sheet metal)
  B(g, m, Math.min(0, s * w), Math.max(0, s * w), .04, .92, -.005, .005);
  for (const yy of [.5, .52]) bar(.06, w - .06, yy, yy + .015, .005, .015);
  // diagonal lattice on top portion
  const top0 = 1.1, top1 = h - .04, lw = w - .08;
  const grp = new THREE.Group(); grp.position.set(s * w / 2, (top0 + top1) / 2, 0); g.add(grp);
  const hw = lw / 2, hh2 = (top1 - top0) / 2;
  for (const d of [1, -1]) for (let k = -14; k <= 14; k++) {
    const c = k * .085; // line y = d*x + c
    const pts = [];
    for (const x of [-hw, hw]) { const y = d * x + c; if (y >= -hh2 && y <= hh2) pts.push([x, y]); }
    for (const y of [-hh2, hh2]) { const x = (y - c) / d; if (x > -hw && x < hw) pts.push([x, y]); }
    if (pts.length < 2) continue;
    const [a, b] = pts; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < .02) continue;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(.016, len, .012), m);
    bar.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); bar.rotation.z = -Math.atan2(b[0] - a[0], b[1] - a[1]); bar.castShadow = true; grp.add(bar);
  }
  g.userData.lattice = grp; g.userData.box = [lw, top1 - top0];
  return g;
}

function bed(p, mats, { w = 1.6, l = 2.0, sheet, throwMat, quilt }) { // head at local z=0, foot toward +z
  const g = new THREE.Group(); p.add(g);
  const frame = std({ color: 0xf1efe9, roughness: .4 });
  RB(g, frame, w + .06, .3, l + .04, .02, 0, .2, l / 2);
  for (const sx of [-1, 1]) for (const sz of [.05, l - .05]) mesh(g, new THREE.CylinderGeometry(.025, .02, .06, 12), std({ color: 0xcfcfcf, metalness: 1, roughness: .3 }), sx * (w / 2 - .05), .03, sz);
  // mattress with sheet (rounded box + slight top wrinkles)
  const mg = new RoundedBoxGeometry(w, .22, l, 6, .05); const pp = mg.attributes.position;
  for (let i = 0; i < pp.count; i++) if (pp.getY(i) > .09) pp.setY(i, pp.getY(i) + T.fbm(pp.getX(i) * 3 + 5, pp.getZ(i) * 3) * .02);
  mg.computeVertexNormals();
  mesh(g, mg, sheet, 0, .46, l / 2);
  const pg = pillowGeo(.65, .4, .16, .8);
  for (const sx of [-1, 1]) { const pl = mesh(g, pg, sheet, sx * w * .25, .62, .28); pl.rotation.set(-1.2, 0, sx * .03); }
  if (throwMat) { // throw draped over foot
    const tg = new THREE.PlaneGeometry(w + .3, .9, 40, 30); const tp = tg.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), y = tp.getY(i); // y along length
      const u = (y + .45); // 0..0.9 from foot side
      let px = x, py = .58, pz = l - .6 + u;
      if (Math.abs(x) > w / 2) { const over = Math.abs(x) - w / 2; px = Math.sign(x) * (w / 2 + .02); py = .58 - over; }
      if (pz > l) { const over = pz - l; pz = l + .03; py = Math.min(py, .58 - over); }
      py += T.fbm(x * 4, y * 4) * .025;
      tp.setXYZ(i, px, py, pz);
    }
    tg.computeVertexNormals(); const t = mesh(g, tg, throwMat); t.material.side = THREE.DoubleSide;
  }
  if (quilt) {
    const qg = new THREE.PlaneGeometry(w * 1.0, 1.15, 40, 30); const qp = qg.attributes.position;
    for (let i = 0; i < qp.count; i++) { const x = qp.getX(i), y = qp.getY(i); qp.setXYZ(i, x * 1.0, .6 + T.fbm(x * 3, y * 3 + 2) * .05 + (1 - Math.abs(x) / (w / 2)) * .02, l * .55 + y); }
    qg.computeVertexNormals(); const q = mesh(g, qg, quilt); q.material.side = THREE.DoubleSide;
  }
  return g;
}

// beaded string curtain (returns object with update)
function beadCurtain(p, mats, x0, x1, ytop, ybot, z) {
  const strands = [];
  const L = ytop - ybot;
  const makeGeo = (beadEvery, beadR) => {
    const parts = [new THREE.CylinderGeometry(.0012, .0012, L, 4).translate(0, -L / 2, 0)];
    for (let y = .05; y < L; y += beadEvery) parts.push(new THREE.SphereGeometry(beadR, 6, 4).translate(0, -y, 0));
    return mergeGeometries(parts);
  };
  const geos = [makeGeo(.035, .0035), makeGeo(.06, .005)];
  const gold = std({ color: 0xc9a65a, metalness: .85, roughness: .3 }), dark = std({ color: 0x2a1c12, metalness: .3, roughness: .4 });
  const n = Math.floor((x1 - x0) / .022);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geos[i % 2], i % 3 === 0 ? dark : gold);
    m.position.set(x0 + (i + .5) * (x1 - x0) / n + rr(-.004, .004), ytop, z + rr(-.01, .01));
    m.scale.y = rr(.9, 1.0);
    m.castShadow = false; p.add(m);
    strands.push({ m, ax: 0, az: 0, vx: 0, vz: 0, ph: rnd() * 6 });
  }
  // valance
  B(p, mats.curtain, x0 - .05, x1 + .05, ytop - .02, ytop + .14, z - .03, z + .03);
  const world = new THREE.Vector3();
  return {
    strands,
    update(cam, t, dt) {
      for (const s of strands) {
        s.m.getWorldPosition(world);
        const dx = cam.position.x - world.x, dz = cam.position.z - world.z;
        let tx = Math.sin(t * .7 + s.ph) * .012, tz = Math.cos(t * .5 + s.ph) * .01;
        const near = Math.exp(-(dz * dz) / (.35 * .35)) * Math.exp(-(dx * dx) / (.28 * .28));
        tx += -Math.sign(dx) * near * .55; tz += Math.sign(-dz) * near * .25;
        // spring
        s.vx += ((tx - s.ax) * 30 - s.vx * 5) * dt; s.vz += ((tz - s.az) * 30 - s.vz * 5) * dt;
        s.ax += s.vx * dt; s.az += s.vz * dt;
        s.m.rotation.set(s.az, 0, s.ax);
      }
    }
  };
}

// ======================================================================
export async function buildWorld(scene, renderer) {
  const [muralTex, signImg] = await Promise.all([loadTex('assets/mural.jpg'), new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'assets/sign.jpg'; })]);
  const floor = T.floorTextures(), slat = T.slatTextures(), brick = T.brickTextures();
  const plaster = T.plasterBump();
  const mats = {
    floor: new THREE.MeshPhysicalMaterial({ color: 0xe6d6ca, map: floor.map, bumpMap: floor.bump, bumpScale: 1.2, roughness: .38, clearcoat: .35, clearcoatRoughness: .25 }),
    wall: std({ color: 0xece3b6, roughness: .92, bumpMap: plaster, bumpScale: .6 }),
    wallWhite: std({ color: 0xf2f0e8, roughness: .9, bumpMap: plaster, bumpScale: .6 }),
    ceiling: std({ color: 0xf5f4f0, roughness: .95 }),
    trim: std({ color: 0xf7f6f2, roughness: .8 }),
    skirt: std({ color: 0x8c8a84, roughness: .5 }),
    slat: std({ map: slat.map, bumpMap: slat.bump, bumpScale: 2, roughness: .55 }),
    tuft: T.tuftTextures([72, 34, 22]), rib: T.ribTextures(),
    tweed: std({ map: T.tweedTexture(), color: 0xb4b2a6, roughness: .5, metalness: .2 }),
    floral: std({ map: T.floralCloth(), roughness: .6 }),
    curtain: std({ map: T.curtainTexture(), roughness: .6, metalness: .05, side: THREE.DoubleSide }),
    satin: new THREE.MeshPhysicalMaterial({ map: T.satinTexture(), roughness: .35, sheen: 1, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide }),
    fringe: std({ color: 0x2a1a10, roughness: .8 }),
    brass: std({ color: 0xb8975e, metalness: 1, roughness: .3 }),
    lace: std({ map: T.laceTexture(), transparent: true, side: THREE.DoubleSide, roughness: 1, depthWrite: false }),
    pot: std({ color: 0xf2f0ea, roughness: .7 }),
    leaf: new THREE.MeshPhysicalMaterial({ color: 0x1d5a26, roughness: .45, side: THREE.DoubleSide, sheen: .5, sheenColor: new THREE.Color(0x77aa66) }),
    leafRib: std({ color: 0x5c8a3a, roughness: .6 }),
    doorGloss: new THREE.MeshPhysicalMaterial({ color: 0x3a1a0f, roughness: .25, clearcoat: 1, clearcoatRoughness: .05 }),
    doorWood: std({ color: 0x4a2a1a, roughness: .5 }),
    grill: std({ color: 0x3a1d16, roughness: .45, metalness: .5 }),
    brick: std({ map: brick.map, bumpMap: brick.bump, bumpScale: 2, roughness: .9 }),
    marble: new THREE.MeshPhysicalMaterial({ map: T.marbleTexture(), roughness: .12, clearcoat: .6 }),
  };
  mats.floralSide = mats.floral.clone(); mats.floralSide.map = repeatTex(mats.floral.map, 1, .25); mats.floralSide.map.offset.y = .0;
  for (const k of ['brick']) { mats[k].map.repeat.set(.5, .5); mats[k].bumpMap.repeat.set(.5, .5); }
  mats.slat.map.repeat.set(1 / slat.unit, 1 / 2.4); mats.slat.bumpMap.repeat.set(1 / slat.unit, 1 / 2.4);

  const sets = {}; const animated = { fans: [], beads: [], doors: {}, updaters: [], tracked: [] };
  const mk = (name, ox = 0, oz = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(ox, 0, oz); scene.add(g); sets[name] = g; return g; };

  // =============================== LIVING + DINING + KITCHEN (origin)
  const L = mk('living');
  // floors & ceilings
  floorCeil(L, mats, 0, 4.4, 0, 4.0); 
  // dining + kitchen block sits 1.2 m east so its doorway is on the LEFT of the mural wall (seen from the living room)
  const D = new THREE.Group(); D.name = 'diningKitchen'; D.position.x = 1.2; L.add(D);
  floorCeil(D, mats, 0, 3.2, 4.0, 7.2); floorCeil(D, mats, 3.2, 6.0, 4.0, 7.2);
  // walls
  wallX(L, mats.wall, 0, -WT / 2, 4.4 + WT / 2, [{ a: 1.0, b: 3.4, y0: .85, y1: 2.35 }]); // north with window
  wallZ(L, mats.wall, 4.4, 0, 4.0);
  wallZ(L, mats.wall, 0, 0, 4.0, [{ a: 2.6, b: 3.6, y1: 2.15 }]); // west, entrance
  wallZ(D, mats.wall, 0, 4.0, 7.2); // dining west
  wallX(L, mats.wall, 4.0, 0, 7.2, [{ a: 2.45, b: 4.2, y1: 2.25 }]); // mural wall: doorway left, mural right
  wallZ(D, mats.wall, 3.2, 4.0, 7.2, [{ a: 4.2, b: 5.2, y1: 2.15 }, { a: 5.6, b: 6.4, y1: 2.1 }]); // kitchen opening, washroom door
  wallX(D, mats.wall, 7.2, 0, 6.0, [{ a: .75, b: 1.6, y1: 2.15 }]); // TV-room door in the far wall // washroom door in the dining area's far wall
  wallZ(D, mats.wall, 6.0, 4.0, 7.2, [{ a: 5.0, b: 6.4, y0: 1.55, y1: 2.15 }]);
  trims(L, mats, 0, 4.4, 0, 4.0); trims(D, mats, 0, 3.2, 4.0, 7.2); trims(D, mats, 3.2, 6.0, 4.0, 7.2, { cornice: false });
  // window behind curtain: glowing daylight
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.65, 1.8) })); sky.position.set(2.2, 1.6, -.2); L.add(sky);
  const winLight = new THREE.RectAreaLight(0xe8eeff, 3, 2.2, 1.3); winLight.position.set(2.2, 1.6, .1); winLight.lookAt(2.2, 1.2, 2); L.add(winLight);
  curtain(L, mats, .55, 3.85, .25, 2.5, .125, 1);
  // clock
  const clock = mesh(L, new THREE.CylinderGeometry(.19, .19, .035, 48), [std({ color: 0x1a1612, metalness: .5, roughness: .4 }), std({ map: T.clockTexture(), roughness: .4 }), std({ color: 0x1a1612 })], 2.2, 2.6, .1);
  clock.rotation.x = Math.PI / 2;
  const hands = new THREE.Group(); hands.position.set(2.2, 2.6, .12); L.add(hands);
  const handMat = std({ color: 0xe8d8a8, metalness: .8, roughness: .3 });
  const hh = mesh(hands, new THREE.BoxGeometry(.012, .1, .004).translate(0, .05, 0), handMat); hh.rotation.z = -2.1;
  const mh = mesh(hands, new THREE.BoxGeometry(.008, .15, .004).translate(0, .075, 0), handMat); mh.rotation.z = .6;
  // sofa L
  tuftedSofa(L, mats, 3.45, .95, .18, 0, { cushions: 3 });
  tuftedSofa(L, mats, 2.3, 4.33, .87, -Math.PI / 2, { cushions: 3 });
  coffeeTable(L, mats, 2.55, 1.55);
  tubeLight(L, 4.33, 2.35, 2.2, new THREE.Vector3(-1, 0, 0), 1.2, 10);
  // west wall niches + shelf
  const molding = mats.trim;
  for (const [y0, y1] of [[1.5, 2.55], [.15, 1.32]]) {
    const z0 = .45, z1 = 1.85, x = WT / 2;
    B(L, molding, x, x + .035, y0, y0 + .05, z0, z1); B(L, molding, x, x + .035, y1 - .05, y1, z0, z1);
    B(L, molding, x, x + .035, y0, y1, z0, z0 + .05); B(L, molding, x, x + .035, y0, y1, z1 - .05, z1);
  }
  B(L, std({ color: 0xbdb7aa, roughness: .5 }), WT / 2, WT / 2 + .2, 1.38, 1.41, .35, 1.95);
  books(L, WT / 2 + .01, 1.41, .38, 1.02);
  roses(L, WT / 2 + .1, 1.41, 1.75, mats);
  const mag = B(L, std({ color: 0xd8d0c0, roughness: .8 }), WT / 2 + .02, WT / 2 + .18, 1.41, 1.415, 1.1, 1.45);
  plant(L, mats, .35, 2.25, { h: 1.0, type: 'banana', pot: .14 });
  // switchboard
  B(L, std({ color: 0xf2f2f2, roughness: .4 }), WT / 2, WT / 2 + .02, 1.15, 1.25, 2.3, 2.5);
  // ceiling fans
  animated.fans.push(ceilingFan(L, 2.3, 1.7), ceilingFan(L, 2.0, 3.1), ceilingFan(D, 1.5, 5.6));
  // mural pillar (living side of wall z=4.0)
  const mz = 4.0 - WT / 2;
  const slatPanel = (x0, x1, y0, y1, z) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, .02); g.translate((x0 + x1) / 2, (y0 + y1) / 2, z); worldUV(g, 1);
    mesh(L, g, mats.slat);
  };
  slatPanel(.1, .62, 0, 2.62, mz - .01); slatPanel(1.78, 2.3, 0, 2.62, mz - .01);
  const muralW = 1.16, muralH = 2.5;
  const mural = mesh(L, new THREE.PlaneGeometry(muralW, muralH), new THREE.MeshPhysicalMaterial({ map: muralTex, roughness: .35, clearcoat: .4, clearcoatRoughness: .2 }), 1.2, .12 + muralH / 2, mz - .006, false);
  mural.rotation.y = Math.PI;
  B(L, std({ color: 0x9a968c, roughness: .5 }), 0.62, 1.78, 0, .12, mz - .03, mz); // granite plinth
  plant(L, mats, 2.12, mz - .3, { h: .7, type: 'monstera', pot: .13 });
  // beaded curtain in dining doorway
  animated.beads.push(beadCurtain(L, mats, 2.5, 4.15, 2.2, .3, 4.0));
  // ---- dining
  const tbl = new THREE.Group(); tbl.position.set(1.35, 0, 5.75); D.add(tbl);
  const blk = std({ color: 0x111111, roughness: .4, metalness: .4 });
  mesh(tbl, new THREE.CylinderGeometry(.05, .06, .72, 16), blk, 0, .36, 0);
  for (let i = 0; i < 4; i++) { const f = mesh(tbl, new THREE.BoxGeometry(.6, .03, .06), blk, 0, .02, 0); f.rotation.y = i * Math.PI / 4 + .4; }
  const top = mesh(tbl, new THREE.CircleGeometry(.6, 64), std({ map: T.mandalaCloth(), roughness: .75 }), 0, .755, 0); top.rotation.x = -Math.PI / 2; top.rotation.z = .3;
  const sk = new THREE.CylinderGeometry(.6, .63, .2, 96, 3, true); const sp = sk.attributes.position;
  for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), z = sp.getZ(i), a = Math.atan2(z, x); if (sp.getY(i) < -.09) { sp.setY(i, sp.getY(i) + Math.sin(a * 48) * .008); const r = 1 + Math.sin(a * 9) * .02; sp.setX(i, x * r); sp.setZ(i, z * r); } }
  sk.computeVertexNormals();
  mesh(tbl, sk, std({ map: T.mandalaSkirt(), roughness: .75, side: THREE.DoubleSide }), 0, .655, 0);
  const brassLamp = std({ color: 0xa8824a, metalness: .7, roughness: .4 });
  mesh(tbl, new THREE.CylinderGeometry(.07, .07, .015, 24), brassLamp, 0, .765, 0);
  const lp = [[0, 0], [.035, 0], [.04, .04], [.03, .09], [.012, .13], [0, .14]].map(([a, b]) => new THREE.Vector2(a, b));
  mesh(tbl, new THREE.LatheGeometry(lp, 24), brassLamp, 0, .77, 0);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .25; fanChair(tbl, mats, Math.sin(a) * .7, Math.cos(a) * .7, a + Math.PI); }
  tubeLight(D, WT / 2, 2.3, 5.3, new THREE.Vector3(1, 0, 0), 1.2, 9);
  B(D, std({ color: 0xf2f2f2, roughness: .4 }), WT / 2, WT / 2 + .02, 1.2, 1.3, 5.75, 5.95);
  // ---- wash area inside the dining space: basin + mirror and washroom door on the far wall, TV-bedroom door (closed) on the west wall
  {
    D.updateMatrixWorld(true);
    const frameMat = mats.doorWood;
    const archZ = (x, a, b, h, dir) => {
      const f = x + dir * WT / 2, x0 = Math.min(f, f + dir * .022), x1 = Math.max(f, f + dir * .022);
      B(D, frameMat, x0, x1, 0, h + .07, a - .07, a); B(D, frameMat, x0, x1, 0, h + .07, b, b + .07); B(D, frameMat, x0, x1, h, h + .07, a - .07, b + .07);
    };
    const archX = (z, a, b, h, dir) => {
      const f = z + dir * WT / 2, z0 = Math.min(f, f + dir * .022), z1 = Math.max(f, f + dir * .022);
      B(D, frameMat, a - .07, a, 0, h + .07, z0, z1); B(D, frameMat, b, b + .07, 0, h + .07, z0, z1); B(D, frameMat, a - .07, b + .07, h, h + .07, z0, z1);
    };
    archZ(3.2, 5.6, 6.4, 2.1, -1); archX(7.2, .75, 1.6, 2.15, -1);
    const dTV = door(D, mats, .85, 2.13); dTV.position.set(1.6, 0, 7.2 - .03); dTV.rotation.y = Math.PI;
    const dW = door(D, { ...mats, doorGloss: std({ color: 0xe9e5dc, roughness: .35 }) }, .8, 2.08); dW.position.set(3.2 - .03, 0, 5.6); dW.rotation.y = -Math.PI / 2;
    // basin
    const bz = 7.2 - WT / 2, bx = 2.75;
    const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xf7f7f4, roughness: .12, clearcoat: 1, clearcoatRoughness: .05 });
    mesh(D, new RoundedBoxGeometry(.52, .15, .42, 4, .045), ceramic, bx, .805, bz - .21);
    const bowl = mesh(D, new THREE.CircleGeometry(.17, 48), std({ map: T.basinBowl(), roughness: .15 }), bx, .8805, bz - .22, false); bowl.rotation.x = -Math.PI / 2; bowl.scale.set(1.3, 1, 1);
    const chrome = std({ color: 0xdedede, metalness: 1, roughness: .12 });
    mesh(D, new THREE.CylinderGeometry(.022, .022, .12, 20), chrome, bx, .94, bz - .05);
    const spout = mesh(D, new THREE.CylinderGeometry(.012, .012, .12, 12), chrome, bx, .99, bz - .1); spout.rotation.x = Math.PI / 2;
    mesh(D, new THREE.CylinderGeometry(.02, .02, .6, 12), chrome, bx, .43, bz - .12);
    mesh(D, new THREE.CylinderGeometry(.03, .032, .13, 20), std({ color: 0x3a7a5a, roughness: .3 }), bx + .19, .95, bz - .07);
    mesh(D, new THREE.CylinderGeometry(.006, .006, .05, 8), std({ color: 0x222222 }), bx + .19, 1.04, bz - .07);
    B(D, std({ color: 0x1a1a1a, roughness: .4 }), bx - .29, bx + .29, 1.12, 1.88, bz - .025, bz);
    const pm = new Reflector(new THREE.PlaneGeometry(.5, .7), { textureWidth: 512, textureHeight: 720, color: 0xb8b8b8, clipBias: .003 });
    pm.position.set(bx, 1.5, bz - .027); pm.rotation.y = Math.PI; D.add(pm);
    mesh(D, new THREE.BoxGeometry(.5, .03, .06), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.3, 2.0) }), bx, 1.95, bz - .05, false);
    const ledL = new THREE.RectAreaLight(0xfff2dc, 4, .5, .06); ledL.position.set(bx, 1.94, bz - .08); D.add(ledL); ledL.lookAt(bx + D.position.x, 1.2, bz - .6);
  }
  // ---- kitchen
  const K = D; D.updateMatrixWorld(true);
  const cab = std({ color: 0x14161c, roughness: .35, metalness: .1 }), steel = std({ color: 0xc9cbcf, metalness: .9, roughness: .3 });
  const granite = std({ map: T.graniteTexture(), roughness: .35 }), tile = std({ map: T.kitchenTile(), roughness: .2 }); granite.name = 'granite'; tile.name = 'kitchenTile';
  tile.map.repeat.set(1 / .6, 1 / .6);
  // counters: east (x 5.35..6.0, z 4.6..7.2), south (x 3.9..6.0, z 6.6..7.2)
  B(K, cab, 5.37, 5.93, .08, .84, 4.6, 7.13); B(K, cab, 4.0, 5.93, .08, .84, 6.57, 7.13);
  B(K, granite, 5.32, 5.93, .84, .89, 4.55, 7.13); B(K, granite, 3.98, 5.93, .84, .89, 6.55, 7.13);
  for (let z = 4.65; z < 6.5; z += .5) { B(K, std({ color: 0x050608, roughness: .6 }), 5.364, 5.37, .1, .82, z + .48, z + .5); mesh(K, new THREE.CylinderGeometry(.006, .006, .1, 8), steel, 5.35, .7, z + .4).rotation.x = Math.PI / 2; }
  for (const yy of [.3, .55, .75]) { const h = mesh(K, new THREE.CylinderGeometry(.006, .006, .1, 8), steel, 5.35, yy, 5.1); h.rotation.x = Math.PI / 2; }
  for (let x = 4.0; x < 5.3; x += .5) { const h = mesh(K, new THREE.CylinderGeometry(.006, .006, .1, 8), steel, x + .4, .7, 6.55); h.rotation.z = Math.PI / 2; }
  // backsplash tiles
  const tl = (x0, x1, z0, z1) => { B(K, tile, x0, x1, .89, 1.55, z0, z1, { cast: false }); };
  tl(5.92, 5.93, 4.6, 7.13); tl(3.98, 5.93, 7.12, 7.13);
  // window (east) with grill, outside light
  const kwin = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.35, 1.45) })); kwin.position.set(6.12, 1.85, 5.7); kwin.rotation.y = -Math.PI / 2; K.add(kwin);
  for (let z = 5.0; z <= 6.4; z += .1) B(K, steel, 6.0, 6.02, 1.55, 2.15, z - .006, z + .006);
  for (let y = 1.55; y <= 2.15; y += .1) B(K, steel, 6.0, 6.02, y - .006, y + .006, 5.0, 6.4);
  const kl = new THREE.RectAreaLight(0xeef2ff, 2.5, 1.4, .6); kl.position.set(5.95, 1.85, 5.7); kl.lookAt(4 + D.position.x, 1.2, 5.7); K.add(kl);
  // stove, chimney, sink, RO, fridge
  RB(K, std({ color: 0x0a0a0a, roughness: .1, metalness: .2 }), .38, .06, .72, .01, 5.62, .92, 5.7);
  for (const dz of [-.24, 0, .24]) { mesh(K, new THREE.CylinderGeometry(.045, .05, .025, 20), std({ color: 0x222222, metalness: .7, roughness: .4 }), 5.62, .965, 5.7 + dz); for (let i = 0; i < 4; i++) B(K, std({ color: 0x111111 }), 5.62 - .07, 5.62 + .07, .975, .985, 5.7 + dz - .006, 5.7 + dz + .006).rotation.y = i * Math.PI / 4; }
  const hood = B(K, steel, 5.55, 5.93, 1.7, 1.8, 5.3, 6.1); B(K, steel, 5.6, 5.93, 1.8, 1.86, 5.4, 6.0);
  mesh(K, new THREE.CylinderGeometry(.06, .06, .65, 20), std({ color: 0xece6d8, roughness: .7 }), 5.85, 2.2, 5.7);
  B(K, steel, 4.95, 5.5, .855, .895, 6.65, 7.05); B(K, std({ color: 0x777777, metalness: .9, roughness: .4 }), 5.0, 5.45, .7, .86, 6.7, 7.0);
  mesh(K, new THREE.CylinderGeometry(.01, .01, .2, 8), steel, 5.2, 1.0, 7.08);
  RB(K, std({ color: 0xf4f4f4, roughness: .3 }), .2, .42, .32, .03, 5.78, 1.85, 6.8);
  RB(K, std({ color: 0x2456a8, roughness: .2 }), .21, .2, .12, .02, 5.74, 1.95, 6.8);
  RB(K, std({ color: 0xbfc3c8, metalness: .8, roughness: .35 }), .66, 1.75, .66, .03, 3.62, .875, 6.8);
  B(K, std({ color: 0x8a8c90, metalness: .8, roughness: .3 }), 3.92, 3.98, .5, 1.5, 6.49, 6.51);
  // upper cabinets
  B(K, std({ color: 0xd8a898, roughness: .25 }), 3.3, 4.7, 1.95, 2.6, 4.07, 4.42); B(K, cab, 4.1, 5.5, 1.7, 2.35, 6.75, 7.13);
  for (const x of [4.5, 4.6, 4.9, 5.0]) mesh(K, new THREE.CylinderGeometry(.006, .006, .1, 8), steel, x, 1.85, 6.74).rotation.x = 0;
  // bottles on counter
  for (const [x, c] of [[5.6, 0xf4f4f4], [5.7, 0x2a6ac0], [5.8, 0xaaaaaa]]) mesh(K, new THREE.CylinderGeometry(.03, .03, .22, 16), std({ color: c, roughness: .3 }), x, 1.0, 6.95);
  tubeLight(K, 5.25, 2.45, 4.08, new THREE.Vector3(0, 0, 1), 1.0, 6);
  // living / dining warm fill & shadows
  shadowSpot(L, 2.2, 2.8, 1.8, 2.4, 0, 1.8, 7);
  shadowSpot(D, 1.4, 2.8, 5.6, 1.4, 0, 5.7, 6);
  shadowSpot(D, 4.6, 2.8, 5.6, 5.0, 0, 5.8, 4, 0xf4f6ff);
  const warmFill = new THREE.PointLight(0xffd9a8, 1.2, 0, 2); warmFill.position.set(2.2, 2.0, 2.6); L.add(warmFill);

  // ================================ LOBBY (outside entrance, west of x=0)
  const LB = mk('lobby');
  floorCeil(LB, { ...mats, ceiling: mats.wallWhite }, -3.6, -WT / 2, 1.3, 4.5, { floor: std({ color: 0x8a8378, roughness: .6 }) });
  wallZ(LB, mats.brick, -WT / 2 - .03, 1.3, 4.5, [{ a: 2.6, b: 3.6, y1: 2.15 }]);
  wallX(LB, mats.brick, 1.3, -3.6, 0); wallX(LB, mats.brick, 4.5, -3.6, 0);
  wallZ(LB, mats.brick, -3.6, 1.3, 4.5);
  // door frame
  const df = std({ color: 0x2b150f, roughness: .5, metalness: .4 });
  B(LB, df, -WT / 2 - .14, -WT / 2 - .1, 0, 2.2, 2.55, 2.6); B(LB, df, -WT / 2 - .14, -WT / 2 - .1, 0, 2.2, 3.6, 3.65); B(LB, df, -WT / 2 - .14, -WT / 2 - .1, 2.15, 2.2, 2.55, 3.65);
  const leafL = grillDoorLeaf(mats, .5, 2.13, false), leafR = grillDoorLeaf(mats, .5, 2.13, true);
  // leaves face -x: rotate so their local +x runs along +z
  const hingeL = new THREE.Group(); hingeL.position.set(-WT / 2 - .12, .01, 2.6); hingeL.rotation.y = -Math.PI / 2; hingeL.add(leafL); LB.add(hingeL);
  const hingeR = new THREE.Group(); hingeR.position.set(-WT / 2 - .12, .01, 3.6); hingeR.rotation.y = -Math.PI / 2; hingeR.add(leafR); LB.add(hingeR);
  // latch bolt on the left leaf
  B(leafL, std({ color: 0x55504a, metalness: .9, roughness: .4 }), .3, .62, 1.05, 1.1, .015, .04);
  animated.doors.entry = [hingeL, hingeR];
  const signTex = T.featheredDecal(signImg, .12);
  const sign = mesh(LB, new THREE.PlaneGeometry(.62, .62), std({ map: signTex, transparent: true, roughness: .8 }), -WT / 2 - .175, 1.85, 2.05, false); sign.rotation.y = -Math.PI / 2;
  // flat number
  { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#8a2a1e'; g.font = '64px Inter'; g.textAlign = 'center'; g.fillText('303', 128, 84);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const n = mesh(LB, new THREE.PlaneGeometry(.2, .1), std({ map: t, transparent: true }), -WT / 2 - .175, 1.3, 1.85, false); n.rotation.y = -Math.PI / 2; }
  B(LB, std({ color: 0xeeeeee, roughness: .4 }), -WT / 2 - .19, -WT / 2 - .17, 1.12, 1.22, 1.8, 1.95);
  tubeLight(LB, -1.8, 2.7, 1.3 + WT / 2, new THREE.Vector3(0, 0, 1), 1.2, 6, 0xf6f8ff);
  shadowSpot(LB, -1.5, 2.8, 2.9, -.5, 0, 3.0, 5, 0xf4f6ff, 1.1);

  // ================================ BEDROOM 1 (green bed) offset x=20
  const B1 = mk('bed1', 20, 0);
  floorCeil(B1, mats, 0, 3.4, 0, 4.6); floorCeil(B1, mats, 2.3, 3.4, 4.6, 6.3);
  wallZ(B1, mats.wall, 0, 0, 4.6, [{ a: 1.9, b: 3.4, y0: 1.0, y1: 2.3 }]);
  wallZ(B1, mats.wall, 3.4, -.5, 6.3); wallX(B1, mats.wall, 4.6, 0, 3.4, [{ a: 2.35, b: 3.33, y1: 2.35 }]);
  wallZ(B1, mats.wall, 2.3, 4.6, 6.3, [{ a: 5.45, b: 6.15, y1: 2.1 }]); wallX(B1, mats.wall, 6.3, 2.2, 3.4); wallX(B1, mats.wall, 0, 0, 3.4, [{ a: .4, b: 1.3, y1: 2.15 }]);
  trims(B1, mats, 0, 3.4, 0, 4.6, { cornice: false });
  B(B1, mats.wall, 3.0, 3.4 - WT / 2, 2.6, H, 0, 6.3); // bulkhead beam
  // wardrobe (left wall)
  const wd = std({ color: 0x3e2316, roughness: .45 });
  B(B1, wd, 2.75, 3.33, 0, 2.6, .1, 3.3);
  for (let z = .1; z < 3.3; z += .64) { B(B1, std({ color: 0x1e100a }), 2.745, 2.75, .02, 2.58, z, z + .006); }
  for (let z = .7; z < 3.3; z += 1.28) { const h = mesh(B1, new THREE.TorusGeometry(.06, .008, 8, 24, Math.PI), std({ color: 0xc9c9c9, metalness: 1, roughness: .2 }), 2.73, 1.05, z); h.rotation.set(0, Math.PI / 2, Math.PI / 2); }
  tubeLight(B1, 2.99, 2.45, 2.0, new THREE.Vector3(-1, 0, 0), 1.2, 4);
  // window with curtains + lace on right wall (x=0)
  const bwin = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 1.15, 1.3) })); bwin.position.set(-.2, 1.65, 2.65); bwin.rotation.y = Math.PI / 2; B1.add(bwin);
  curtain(B1, mats, 1.75, 3.55, .9, 2.55, .125, 1, { lace: true, axis: 'z' });
  const bwl = new THREE.RectAreaLight(0xdde6ff, 2, 1.4, 1.2); bwl.position.set(.1, 1.65, 2.65); bwl.lookAt(22, 1.3, 2.65); B1.add(bwl);
  // bed: head against x=0 wall, foot toward +x
  const throwMat = std({ map: T.throwTexture(), roughness: .9 }); throwMat.map.repeat.set(1, 1);
  const b1 = bed(B1, mats, { w: 1.65, l: 2.0, sheet: std({ map: T.fabricTexture([150, 200, 40], 18), roughness: .9 }), throwMat });
  b1.rotation.y = Math.PI / 2; b1.position.set(.08, 0, 2.65);
  // side table + lamp
  const st = std({ color: 0x2c2c30, roughness: .4 });
  B(B1, st, .12, .55, 0, .5, .95, 1.4); B(B1, std({ color: 0x77777a, metalness: .8, roughness: .3 }), .55, .552, .3, .34, 1.1, 1.25);
  const lampG = new THREE.Group(); lampG.position.set(.32, .5, 1.17); B1.add(lampG);
  const lb = [[0, 0], [.06, 0], [.07, .04], [.05, .1], [.07, .16], [.04, .22], [.015, .26], [.015, .3], [0, .3]].map(([a, b]) => new THREE.Vector2(a, b));
  mesh(lampG, new THREE.LatheGeometry(lb, 32), std({ color: 0xe8e4dc, roughness: .3 }));
  const shade = mesh(lampG, new THREE.CylinderGeometry(.09, .15, .2, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x3a1e12, emissive: 0xff8a3a, emissiveIntensity: .9, side: THREE.DoubleSide, roughness: .9 }), 0, .38, 0, false);
  const bulb = new THREE.PointLight(0xffa860, 2.2, 0, 2); bulb.position.set(0, .34, 0); bulb.castShadow = true; bulb.shadow.mapSize.set(1024, 1024); bulb.shadow.bias = -.002; lampG.add(bulb);
  mesh(lampG, new THREE.SphereGeometry(.03, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.8, 1.6) }), 0, .34, 0, false);
  B(B1, std({ color: 0x8a6a40, roughness: .5 }), .2, .42, .5, .52, 1.0, 1.15); // tray
  fanChair(B1, mats, 1.35, 4.3, Math.PI + .1);
  ceilingFan(B1, 1.8, 2.4); animated.fans.push(B1.children[B1.children.length - 1]);
  // corridor: slat wall end + arched LED mirror + bathroom door
  const cs = new THREE.BoxGeometry(1.0, H, .02); cs.translate(2.85, H / 2, 6.3 - WT / 2 - .01); worldUV(cs, 1); mesh(B1, cs, mats.slat);
  B(B1, mats.wall, 2.3 + WT / 2, 2.6, 2.35, H, 4.6, 6.3); // corridor soffit
  const arch = new THREE.Shape(); const aw = .3, ah0 = .55, ah1 = 1.6;
  arch.moveTo(-aw, ah0); arch.lineTo(aw, ah0); arch.lineTo(aw, ah1); arch.absarc(0, ah1, aw, 0, Math.PI, false); arch.lineTo(-aw, ah0);
  const mirror = new Reflector(new THREE.ShapeGeometry(arch, 32), { textureWidth: 1024, textureHeight: 1024, color: 0xb8b8b8, clipBias: .003 });
  mirror.position.set(2.85, 0, 6.3 - WT / 2 - .025); mirror.rotation.y = Math.PI; B1.add(mirror);
  const ledPath = new THREE.CurvePath();
  ledPath.add(new THREE.LineCurve3(new THREE.Vector3(-aw, ah0, 0), new THREE.Vector3(-aw, ah1, 0)));
  ledPath.add(new THREE.CatmullRomCurve3(new THREE.EllipseCurve(0, ah1, aw, aw, Math.PI, 0, true).getPoints(48).map(v => new THREE.Vector3(v.x, v.y, 0))));
  ledPath.add(new THREE.LineCurve3(new THREE.Vector3(aw, ah1, 0), new THREE.Vector3(aw, ah0, 0)));
  const led = new THREE.Mesh(new THREE.TubeGeometry(ledPath, 200, .012, 8, false), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.8, 2.2) }));
  led.position.copy(mirror.position); led.position.z -= .005; led.rotation.y = Math.PI; B1.add(led);
  const ledLight = new THREE.RectAreaLight(0xffc27a, 2.5, .7, 1.3); ledLight.position.set(2.85, 1.25, 6.1); ledLight.lookAt(22.85, 1.1, 4); B1.add(ledLight);
  const ledGlow = new THREE.PointLight(0xffb060, .35, 0, 2); ledGlow.position.set(2.85, 1.4, 5.7); B1.add(ledGlow);
  const bd = door(B1, mats, .7, 2.1); bd.position.set(2.3 + WT / 2, 0, 6.15); bd.rotation.y = Math.PI / 2 + .02;
  const mat = mesh(B1, new THREE.PlaneGeometry(.5, .35), std({ color: 0x3a3e44, roughness: 1 }), 2.75, .004, 5.75); mat.rotation.x = -Math.PI / 2;
  shadowSpot(B1, 1.6, 2.8, 2.4, 1.4, 0, 2.6, 3.5, 0xffe8cc);
  const b1fill = new THREE.PointLight(0xffd2a0, .6, 0, 2); b1fill.position.set(1.5, 1.8, 1.0); B1.add(b1fill);

  // ================================ BEDROOM 2 (blue comforter + TV) offset x=40
  const B2 = mk('bed2', 40, 0);
  floorCeil(B2, mats, 0, 4.2, 0, 5.4);
  wallX(B2, mats.wall, 0, 0, 4.2);
  wallZ(B2, mats.wall, 0, 0, 5.4, [{ a: .45, b: 1.3, y1: 2.15 }]); wallZ(B2, mats.wall, 4.2, 0, 5.4, [{ a: .2, b: 1.05, y1: 2.15 }]); wallX(B2, mats.wall, 5.4, 0, 4.2, [{ a: 1.4, b: 2.7, y0: .98, y1: 1.98 }]);
  trims(B2, mats, 0, 4.2, 0, 5.4, { cornice: false });
  B(B2, mats.wall, WT / 2, .4, 2.55, H, 0, 5.4); B(B2, mats.wall, 3.75, 4.2 - WT / 2, 2.55, H, 0, 5.4); // beams
  B(B2, mats.wall, 3.5, 4.2, 2.3, 2.55, 0, 5.4);
  const tvs = new THREE.BoxGeometry(3.3, H, .02); tvs.translate(2.05, H / 2, WT / 2 + .01); worldUV(tvs, 1); mesh(B2, tvs, mats.slat);
  RB(B2, std({ color: 0x0a0a0c, roughness: .4 }), .82, .48, .05, .01, 1.85, 1.5, WT / 2 + .05);
  mesh(B2, new THREE.PlaneGeometry(.79, .45), new THREE.MeshPhysicalMaterial({ color: 0x050608, roughness: .08, clearcoat: 1 }), 1.85, 1.5, WT / 2 + .076);
  tubeLight(B2, 1.85, 2.3, WT / 2 + .02, new THREE.Vector3(0, 0, 1), 1.0, 8);
  // main entrance: side wall next to the TV corner; the door stands open into the room
  const d2 = door(B2, mats, .8, 2.12); d2.position.set(4.2 - WT / 2, 0, .22); d2.rotation.y = Math.PI + .2;
  const d3 = door(B2, mats, .85, 2.12); d3.position.set(WT / 2 + .02, 0, .45); d3.rotation.y = -Math.PI / 2;
  // room beyond right door
  curtain(B2, mats, 2.3, 3.4, .2, 2.5, .125, 1, { axis: 'z' });
  const b2 = bed(B2, mats, { w: 1.7, l: 2.0, sheet: std({ map: T.fabricTexture([236, 236, 232], 10), roughness: .9 }), quilt: std({ map: T.quiltTexture(), roughness: .85 }) });
  b2.rotation.y = Math.PI; b2.position.set(2.05, 0, 5.4);
  fanChair(B2, mats, .45, 2.0, Math.PI / 2 - .2);
  plant(B2, mats, 3.9, 2.4, { h: .7, type: 'monstera', pot: .14 });
  ceilingFan(B2, 2.1, 2.6); animated.fans.push(B2.children[B2.children.length - 1]);
  B(B2, std({ color: 0xc23a6a, roughness: 1 }), 3.5, 4.0, 0, .01, .5, .85);
  B(B2, std({ color: 0xeeeeee, roughness: .4 }), 4.2 - WT / 2 - .02, 4.2 - WT / 2, 1.1, 1.25, 1.6, 1.85);
  // hallway outside the entrance (with the ironing board seen through the door)
  floorCeil(B2, mats, 4.2, 6.6, -1.2, 2.4);
  wallX(B2, mats.wall, -1.2, 4.2, 6.6); wallX(B2, mats.wall, 2.4, 4.2, 6.6); wallZ(B2, mats.wall, 6.6, -1.2, 2.4);
  trims(B2, mats, 4.2, 6.6, -1.2, 2.4, { cornice: false });
  { const fr = std({ color: 0x2b150f, roughness: .4 }), x0 = 4.2 - WT / 2 - .01, x1 = 4.2 + WT / 2 + .01;
    B(B2, fr, x0, x1, 0, 2.2, .15, .2); B(B2, fr, x0, x1, 0, 2.2, 1.05, 1.1); B(B2, fr, x0, x1, 2.15, 2.2, .15, 1.1);
    const steelI = std({ color: 0xcfd3d8, metalness: .6, roughness: .4 });
    B(B2, std({ color: 0xd9d4c8, roughness: .8 }), 5.2, 6.1, .88, .9, 1.75, 2.1);
    for (const s2 of [-1, 1]) { const l = B(B2, steelI, 5.62, 5.66, 0, .9, 1.9, 1.94); l.rotation.x = 0; }
    { const leg = mesh(B2, new THREE.CylinderGeometry(.01, .01, 1.05, 8), steelI, 5.65, .45, 1.92); leg.rotation.x = .55; const leg2 = mesh(B2, new THREE.CylinderGeometry(.01, .01, 1.05, 8), steelI, 5.65, .45, 1.92); leg2.rotation.x = -.55; }
    RB(B2, std({ color: 0xf4f2ee, roughness: 1 }), .4, .08, .28, .03, 5.55, .95, 1.93);
  }
  tubeLight(B2, 5.4, 2.4, -1.2 + WT / 2, new THREE.Vector3(0, 0, 1), 1.0, 5);
  // window between the bed and the AC (head wall, facing -z)
  { const z = 5.4, alu = std({ color: 0xc4c6c8, metalness: .7, roughness: .35 }), steel = std({ color: 0xe2e2e0, metalness: .5, roughness: .4 });
    const out = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.3, 1.45) }));
    out.position.set(2.05, 1.48, z + .3); out.rotation.y = Math.PI; B2.add(out);
    // outer frame + sliding sashes
    B(B2, alu, 1.4, 2.7, .98, 1.03, z - .05, z + .05); B(B2, alu, 1.4, 2.7, 1.93, 1.98, z - .05, z + .05);
    B(B2, alu, 1.4, 1.45, .98, 1.98, z - .05, z + .05); B(B2, alu, 2.65, 2.7, .98, 1.98, z - .05, z + .05);
    B(B2, alu, 2.02, 2.06, 1.03, 1.93, z - .03, z + .01); B(B2, alu, 2.06, 2.1, 1.03, 1.93, z + .01, z + .04);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ee, roughness: .05, metalness: 0, transparent: true, opacity: .22, clearcoat: 1 });
    for (const [x0, x1, zz] of [[1.45, 2.06, z - .01], [2.06, 2.65, z + .025]]) { const g = mesh(B2, new THREE.PlaneGeometry(x1 - x0, .9), glass, (x0 + x1) / 2, 1.48, zz, false); g.rotation.y = Math.PI; }
    // steel safety grill on the room side
    for (let x = 1.45; x <= 2.66; x += .11) B(B2, steel, x - .006, x + .006, 1.03, 1.93, z - .075, z - .062);
    for (let y = 1.03; y <= 1.94; y += .11) B(B2, steel, 1.45, 2.65, y - .006, y + .006, z - .075, z - .062);
    // marble sill
    B(B2, std({ color: 0xbdb8ac, roughness: .35 }), 1.35, 2.75, .95, .98, z - .12, z + .07);
    const wl = new THREE.RectAreaLight(0xe6eeff, 3, 1.2, .9); wl.position.set(2.05, 1.48, z - .1); wl.lookAt(42.05, .9, 3); B2.add(wl);
  }
  // white wardrobe on the right-hand wall (x=0), in the corner by the head wall, doors facing +x
  { const x0 = WT / 2, x1 = x0 + .58, z0 = 4.2, z1 = 5.4 - WT / 2 - .02;
    const wht = new THREE.MeshPhysicalMaterial({ color: 0xf3f2ee, roughness: .3, clearcoat: .6, clearcoatRoughness: .15 });
    B(B2, wht, x0, x1, .06, 2.15, z0, z1);
    B(B2, std({ color: 0xd8d6d0, roughness: .5 }), x0, x1 - .03, 0, .06, z0 + .01, z1 - .01); // plinth
    const seam = std({ color: 0xb8b6b0, roughness: .6 }), zc = (z0 + z1) / 2;
    B(B2, seam, x1, x1 + .003, .08, 2.13, zc - .003, zc + .003);      // door split
    B(B2, seam, x1, x1 + .003, 1.72, 1.726, z0 + .01, z1 - .01);      // loft line
    B(B2, seam, x1, x1 + .003, 1.735, 2.13, zc - .003, zc + .003);
    const steel = std({ color: 0xc8c8c8, metalness: 1, roughness: .22 });
    for (const dz of [-.05, .05]) B(B2, steel, x1 + .005, x1 + .03, .85, 1.35, zc + dz - .008, zc + dz + .008);
  }
  // small wooden bedside cabinet, left of the bed, with lamp and charging point
  { const z1 = 5.4 - WT / 2, z0 = z1 - .42, x0 = 3.0, x1 = 3.48, h = .58;
    const wood = std({ map: repeatTex(mats.slat.map, 1, 1), color: 0xc9a07a, roughness: .45 });
    const wd = std({ color: 0x6b4128, roughness: .45 });
    B(B2, wd, x0, x1, .05, h, z0, z1); B(B2, wd, x0 - .01, x1 + .01, h, h + .03, z0 - .01, z1);
    for (const [y0, y1] of [[.08, .3], [.33, .55]]) {
      B(B2, std({ color: 0x7a4c2e, roughness: .4 }), x0 + .02, x1 - .02, y0, y1, z0 - .012, z0);
      B(B2, std({ color: 0xb08d57, metalness: .9, roughness: .3 }), (x0 + x1) / 2 - .05, (x0 + x1) / 2 + .05, (y0 + y1) / 2 - .008, (y0 + y1) / 2 + .008, z0 - .03, z0 - .012);
    }
    for (const sx of [x0 + .03, x1 - .03]) for (const sz of [z0 + .03, z1 - .03]) mesh(B2, new THREE.CylinderGeometry(.015, .012, .05, 10), std({ color: 0x3a2416 }), sx, .025, sz);
    // lamp
    const lg = new THREE.Group(); lg.position.set(x1 - .14, h + .03, (z0 + z1) / 2 + .03); B2.add(lg);
    const prof = [[0, 0], [.055, 0], [.06, .03], [.04, .09], [.06, .15], [.035, .2], [.012, .24], [.012, .28], [0, .28]].map(([a, b]) => new THREE.Vector2(a, b));
    mesh(lg, new THREE.LatheGeometry(prof, 32), new THREE.MeshPhysicalMaterial({ color: 0xe9e2d4, roughness: .25, clearcoat: .8 }));
    mesh(lg, new THREE.CylinderGeometry(.08, .13, .18, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xe8dcc4, emissive: 0xffa858, emissiveIntensity: .8, side: THREE.DoubleSide, roughness: .9 }), 0, .35, 0, false);
    mesh(lg, new THREE.SphereGeometry(.025, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.8, 1.6) }), 0, .32, 0, false);
    const bl = new THREE.PointLight(0xffaa66, 1.6, 0, 2); bl.position.set(0, .32, 0); bl.castShadow = true; bl.shadow.mapSize.set(512, 512); bl.shadow.bias = -.002; lg.add(bl);
    // charging dock with a phone on the cabinet top
    RB(B2, std({ color: 0x1c1c1f, roughness: .35 }), .1, .012, .1, .004, x0 + .12, h + .036, (z0 + z1) / 2 - .02);
    RB(B2, new THREE.MeshPhysicalMaterial({ color: 0x0b0b0e, roughness: .1, clearcoat: 1 }), .075, .008, .155, .006, x0 + .12, h + .046, (z0 + z1) / 2 - .02);
    mesh(B2, new THREE.SphereGeometry(.004, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(.3, 2, .6) }), x0 + .175, h + .045, (z0 + z1) / 2 + .03, false);
    // wall charging point above the cabinet: 2 sockets + USB, with indicator
    const plate = std({ color: 0xf6f6f4, roughness: .35 });
    B(B2, plate, x0 + .04, x1 - .04, .74, .86, z1 - .012, z1);
    const dark = std({ color: 0x2a2a2a, roughness: .5 });
    for (const dx of [.1, .22]) for (const [ox, oy] of [[-.012, .012], [.012, .012], [0, -.012]]) mesh(B2, new THREE.CylinderGeometry(.0045, .0045, .004, 8), dark, x0 + dx + ox, .80 + oy, z1 - .013).rotation.x = Math.PI / 2;
    for (const dy of [.012, -.012]) B(B2, dark, x0 + .33, x0 + .35, .80 + dy - .003, .80 + dy + .003, z1 - .015, z1 - .012);
    mesh(B2, new THREE.PlaneGeometry(.008, .008), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, .3, .2) }), x0 + .4, .835, z1 - .0125, false).rotation.y = Math.PI;
  }
  // split AC above the bed (on the head wall z=5.4, facing -z)
  { const ac = new THREE.Group(); ac.position.set(2.05, 2.28, 5.4 - WT / 2); ac.rotation.y = Math.PI; B2.add(ac);
    const white = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f2, roughness: .35, clearcoat: .5 });
    RB(ac, white, .98, .3, .22, .04, 0, 0, .11);
    RB(ac, std({ color: 0xfafaf8, roughness: .25 }), .94, .2, .02, .01, 0, .03, .222);
    B(ac, std({ color: 0x2a2c30, roughness: .6 }), -.42, .42, -.135, -.1, .17, .222);
    for (let i = 0; i < 9; i++) B(ac, std({ color: 0xd8d8d6, roughness: .5 }), -.41, .41, -.13 + i * .0035, -.128 + i * .0035, .19 + i * .003, .2 + i * .003);
    mesh(ac, new THREE.PlaneGeometry(.04, .012), new THREE.MeshBasicMaterial({ color: new THREE.Color(.4, 1.6, 2.2) }), .36, -.04, .233, false);
    mesh(ac, new THREE.PlaneGeometry(.12, .02), std({ color: 0xb0b2b6, metalness: .8, roughness: .3 }), 0, .09, .233, false);
    const pipe = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(.45, -.08, .05), new THREE.Vector3(.55, -.1, .04), new THREE.Vector3(.6, .1, .03), new THREE.Vector3(.62, .45, .03)]), 20, .022, 8);
    mesh(ac, pipe, std({ color: 0xeeeeea, roughness: .6 }));
  }
  shadowSpot(B2, 2.1, 2.8, 2.4, 2.0, 0, 2.2, 4, 0xfff0e0);
  const b2fill = new THREE.PointLight(0xffe0c0, .6, 0, 2); b2fill.position.set(2.1, 1.8, 4.2); B2.add(b2fill);

  // ================================ BATHROOM offset x=60
  const BA = mk('bath', 60, 0);
  const bathFloor = std({ color: 0x7a5c48, roughness: .3, metalness: 0 }); bathFloor.name = 'bathFloor';
  floorCeil(BA, mats, 0, 2.2, 0, 2.6, { floor: bathFloor });
  const marbleBand = (orient, c, a0, a1) => {
    if (orient === 'x') { B(BA, mats.marble, a0, a1, 0, 2.15, c - .02, c + .02, { uv: .5 }); B(BA, mats.wallWhite, a0, a1, 2.15, H, c - .02, c + .02); }
    else { B(BA, mats.marble, c - .02, c + .02, 0, 2.15, a0, a1, { uv: .5 }); B(BA, mats.wallWhite, c - .02, c + .02, 2.15, H, a0, a1); }
  };
  // back wall with window hole
  B(BA, mats.marble, 0, .55, 0, 2.15, -.02, .02, { uv: .5 }); B(BA, mats.marble, 1.65, 2.2, 0, 2.15, -.02, .02, { uv: .5 });
  B(BA, mats.marble, .55, 1.65, 0, 1.6, -.02, .02, { uv: .5 }); B(BA, mats.wallWhite, 0, 2.2, 2.15, H, -.02, .02);
  B(BA, mats.wallWhite, .55, 1.65, 2.13, 2.15, -.1, .02);
  marbleBand('z', 0, 0, 2.6); marbleBand('z', 2.2, 0, 2.6); marbleBand('x', 2.6, 0, 2.2);
  // louvre window
  const bwin2 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .55), new THREE.MeshBasicMaterial({ color: new THREE.Color(.62, .7, .8) })); bwin2.position.set(1.1, 1.875, -.12); BA.add(bwin2);
  for (let y = 1.65; y < 2.12; y += .09) { const lv = B(BA, new THREE.MeshPhysicalMaterial({ color: 0x5e6c78, roughness: .35, clearcoat: .5, transparent: true, opacity: .85 }), .57, 1.63, y, y + .07, -.08, -.06); lv.rotation.x = .3; }
  const wg = std({ color: 0xc8c8c4, metalness: .3, roughness: .45 });
  for (let x = .55; x <= 1.66; x += .123) B(BA, wg, x - .007, x + .007, 1.6, 2.15, .02, .04);
  for (let y = 1.6; y <= 2.16; y += .11) B(BA, wg, .55, 1.65, y - .007, y + .007, .02, .04);
  const bwl2 = new THREE.RectAreaLight(0xeef2ff, 3, 1.1, .55); bwl2.position.set(1.1, 1.875, .05); bwl2.lookAt(61.1, 1.0, 2); BA.add(bwl2);
  // toilet: lofted one-piece ceramic bowl with a real opening, seat ring, raised lid, low tank
  const cer = new THREE.MeshPhysicalMaterial({ color: 0xf6f6f3, roughness: .06, clearcoat: 1, clearcoatRoughness: .03, side: THREE.DoubleSide });
  const ringPts = (w, d, y, N = 64) => { const pts = []; for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t); const z = d / 2 * Math.sign(sn) * Math.abs(sn) ** (2 / 3.2); let x = w / 2 * Math.sign(c) * Math.abs(c) ** (2 / 3.2); x *= 1 - .12 * Math.max(0, z / (d / 2)); pts.push(new THREE.Vector3(x, y, z)); } return pts; };
  const loft = (levels, N = 64) => {
    const pos = [], idx = [];
    levels.forEach(([w, d, y]) => ringPts(w, d, y, N).forEach(v => pos.push(v.x, v.y, v.z)));
    for (let l = 0; l < levels.length - 1; l++) for (let i = 0; i < N; i++) { const a = l * N + i, b = l * N + (i + 1) % N, c = a + N, d = b + N; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const TL = new THREE.Group(); TL.position.set(.78, 0, .4); BA.add(TL);
  mesh(TL, loft([[.25, .4, 0], [.26, .42, .12], [.29, .47, .24], [.35, .55, .33], [.37, .58, .385], [.37, .58, .4], [.35, .55, .408], [.32, .49, .41], [.3, .45, .39], [.25, .36, .32], [.17, .24, .25], [.08, .1, .2]]), cer);
  const water = mesh(TL, new THREE.CircleGeometry(1, 40), new THREE.MeshPhysicalMaterial({ color: 0xc4d2d6, roughness: .02, transmission: .6 }), 0, .262, .01); water.rotation.x = -Math.PI / 2; water.scale.set(.095, .135, 1);
  const flat = (pts) => { const sh = new THREE.Shape(); pts.forEach((v, i) => i ? sh.lineTo(v.x, -v.z) : sh.moveTo(v.x, -v.z)); return sh; };
  const seatSh = flat(ringPts(.36, .46, 0)); seatSh.holes.push(new THREE.Path(ringPts(.25, .33, 0).map(v => new THREE.Vector2(v.x, -v.z))));
  const seatM = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f1, roughness: .15, clearcoat: .8 });
  const seat = mesh(TL, new THREE.ExtrudeGeometry(seatSh, { depth: .012, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 3, curveSegments: 12 }), seatM, 0, .418, .04); seat.rotation.x = -Math.PI / 2;
  const lidG = new THREE.Group(); lidG.position.set(0, .43, -.19); TL.add(lidG); lidG.rotation.x = -1.42;
  const lid = mesh(lidG, new THREE.ExtrudeGeometry(flat(ringPts(.36, .46, 0)), { depth: .012, bevelEnabled: true, bevelThickness: .007, bevelSize: .007, bevelSegments: 3, curveSegments: 12 }), seatM, 0, 0, .23); lid.rotation.x = -Math.PI / 2;
  RB(BA, cer, .38, .32, .15, .045, .78, .56, .105, 5);
  mesh(BA, new THREE.CylinderGeometry(.022, .022, .008, 24), std({ color: 0xcccccc, metalness: 1, roughness: .15 }), .78, .724, .105);
  // health faucet + shower + shelf
  const chrome = std({ color: 0xdddddd, metalness: 1, roughness: .12 });
  B(BA, chrome, 1.3, 1.36, .78, .84, .02, .07); B(BA, chrome, 1.3, 1.34, 1.15, 1.25, .02, .06);
  const hose = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(1.33, .8, .06), new THREE.Vector3(1.25, .55, .08), new THREE.Vector3(1.32, .45, .08), new THREE.Vector3(1.4, .7, .07), new THREE.Vector3(1.32, 1.18, .07)]), 40, .008, 6);
  mesh(BA, hose, chrome);
  B(BA, chrome, 1.9, 2.18, 2.28, 2.3, 1.0, 1.25);
  const shelfS = new THREE.Shape(); shelfS.moveTo(0, 0); shelfS.lineTo(.28, 0); shelfS.lineTo(0, .28); shelfS.lineTo(0, 0);
  const shelf = mesh(BA, new THREE.ExtrudeGeometry(shelfS, { depth: .02, bevelEnabled: false }), std({ color: 0x111111, roughness: .4 }), 2.18, 1.35, .02); shelf.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  // buckets
  const bucketMat = std({ map: T.bucketTexture(), roughness: .4 });
  for (const [x, z, s] of [[1.8, 1.5, 1], [2.0, 1.85, .75]]) mesh(BA, new THREE.CylinderGeometry(.19 * s, .15 * s, .32 * s, 40, 1, true), [bucketMat], x, .16 * s, z).material.side = THREE.DoubleSide;
  mesh(BA, new THREE.CylinderGeometry(.15, .15, .01, 30), std({ color: 0xf4f2ee }), 1.8, .005, 1.5);
  const ld = door(BA, mats, .75, 2.1, true); ld.position.set(.04, 0, 2.55); ld.rotation.y = Math.PI / 2 - .35;
  tubeLight(BA, 1.1, 2.55, 2.58, new THREE.Vector3(0, 0, -1), .6, 6, 0xf6f8ff);
  shadowSpot(BA, 1.1, 2.8, 1.2, 1.0, 0, 1.0, 4, 0xf4f6ff);

  // ================================ BALCONY (night) offset x=80
  const BC = mk('balcony', 80, 0);
  floorCeil(BC, { ...mats, ceiling: mats.wallWhite }, 0, 1.45, -.1, 5.2, { floor: std({ color: 0x9a948a, roughness: .55 }) });
  wallZ(BC, mats.wallWhite, 0, -.1, 5.2, [{ a: 1.8, b: 3.8, y0: .7, y1: 2.2 }]); wallX(BC, mats.wallWhite, 5.2, 0, 1.45);
  // parapets with grill windows
  const par = mats.wallWhite, grillMat = std({ map: T.scrollGrill(), transparent: true, alphaTest: .5, side: THREE.DoubleSide, roughness: .5, metalness: .5 });
  const parZ = (x, zs) => { // along z at x
    let cur = -.1;
    for (const [a, b] of zs) { B(BC, par, x, x + .18, 0, .95, cur, a); B(BC, par, x, x + .18, 0, .25, a, b); B(BC, par, x, x + .18, .82, .95, a, b); const g = mesh(BC, new THREE.PlaneGeometry(b - a, .57), grillMat, x + .09, .535, (a + b) / 2); g.rotation.y = Math.PI / 2; cur = b; }
    B(BC, par, x, x + .18, 0, .95, cur, 5.2);
  };
  parZ(1.45, [[.5, .85], [2.0, 2.35], [3.6, 3.95]]);
  B(BC, par, -.05, .65, 0, .95, -.28, -.1); B(BC, par, 1.0, 1.63, 0, .95, -.28, -.1); B(BC, par, .65, 1.0, 0, .25, -.28, -.1); B(BC, par, .65, 1.0, .82, .95, -.28, -.1);
  mesh(BC, new THREE.PlaneGeometry(.35, .57), grillMat, .825, .535, -.19);
  B(BC, std({ color: 0xcfcac0, roughness: .5 }), 1.42, 1.66, .95, .99, -.3, 5.2);
  B(BC, mats.wallWhite, 1.45, 1.66, 2.45, H, -.3, 5.2); B(BC, mats.wallWhite, -.05, 1.66, 2.45, H, -.3, -.1);
  // net
  const net = T.netTexture();
  const netM = std({ map: net, transparent: true, alphaTest: .3, side: THREE.DoubleSide, roughness: .9 });
  const n1 = mesh(BC, new THREE.PlaneGeometry(1.4, 1.5), netM, 1.5, 1.7, 4.5, false); n1.rotation.y = Math.PI / 2;
  const netM2 = netM.clone(); netM2.map = repeatTex(net, 4, 3); mesh(BC, new THREE.PlaneGeometry(1.7, 1.5), netM2, .8, 1.7, -.2, false);
  // ---- golden-hour street below (3rd floor): road, traffic, people, buildings, metro viaduct
  {
    const G0 = -10, upd = animated.updaters;
    const sk = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 24), new THREE.MeshBasicMaterial({ map: T.duskSky(), side: THREE.BackSide, color: new THREE.Color(1.25, 1.2, 1.15) }));
    BC.add(sk);
    const sun = mesh(BC, new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6, 3) }), -182, 137, 304, false);
    const skl = new THREE.Mesh(new THREE.CylinderGeometry(260, 260, 40, 96, 1, true), new THREE.MeshBasicMaterial({ map: T.duskSkyline(), side: THREE.BackSide, transparent: true, alphaTest: .4, color: new THREE.Color(1.1, 1.05, 1.1) }));
    skl.position.set(0, G0 + 20, 0); skl.material.map.repeat.set(3, 1); BC.add(skl);
    const ground = mesh(BC, new THREE.PlaneGeometry(600, 600), std({ color: 0x7a7060, roughness: 1 }), 100, G0 - .02, 0, false); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = false;
    const roadT = T.roadTexture(); roadT.repeat.set(1, 400 / 48);
    const road = mesh(BC, new THREE.PlaneGeometry(12, 400), std({ map: roadT, roughness: .8 }), 15, G0, 0, false); road.rotation.x = -Math.PI / 2;
    const kerbY = std({ color: 0xd8c040, roughness: .7 }), paver = std({ color: 0xb8a48a, roughness: .9 }), kerbW = std({ color: 0xc8c4bc, roughness: .8 });
    B(BC, kerbY, 14.6, 15.4, G0, G0 + .3, -200, 200, { cast: false });
    B(BC, paver, 6.6, 9, G0, G0 + .15, -200, 200, { cast: false }); B(BC, paver, 21, 23.4, G0, G0 + .15, -200, 200, { cast: false });
    B(BC, kerbW, 8.85, 9, G0, G0 + .18, -200, 200, { cast: false }); B(BC, kerbW, 21, 21.15, G0, G0 + .18, -200, 200, { cast: false });
    B(BC, std({ color: 0xe0d6c4, roughness: .9 }), 6.4, 6.6, G0, G0 + 1.6, -200, 200); // compound wall
    const grass = mesh(BC, new THREE.PlaneGeometry(4.8, 400), std({ color: 0x5e7a3a, roughness: 1 }), 4.0, G0 + .01, 0, false); grass.rotation.x = -Math.PI / 2;
    // facade of our own building below the balcony
    B(BC, mats.wallWhite, 1.45, 1.66, G0, -.02, -12, 18);
    for (let k = 1; k <= 3; k++) B(BC, std({ color: 0xcfcac0, roughness: .5 }), 1.42, 1.9, -k * 3.2 + .95, -k * 3.2 + 1.0, -12, 18);
    // trees (neem + gulmohar)
    const leafG = std({ color: 0x3f6e2a, roughness: .8 }), leafG2 = std({ color: 0x5a8a30, roughness: .8 }), flower = std({ color: 0xff5a1e, roughness: .7, emissive: 0x401000 }), bark = std({ color: 0x4a3a2c, roughness: 1 });
    const blob = (r) => { const g = new THREE.IcosahedronGeometry(r, 4); const pp = g.attributes.position; for (let i = 0; i < pp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(pp, i); v.multiplyScalar(1 + (T.fbm(v.x * .9 + 3, v.y * .9 + v.z * .7) - .5) * .5); pp.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
    const tree = (x, z, h, gul) => {
      const tg = new THREE.Group(); tg.name = `TREE_${gul ? 1 : 0}_${h.toFixed(2)}`; tg.position.set(x, G0, z); BC.add(tg);
      const t = mesh(tg, new THREE.CylinderGeometry(.18, .28, h * .55, 8), bark, 0, h * .27, 0, false);
      for (let k = 0; k < 8; k++) mesh(tg, blob(rr(1.0, 1.8)), (gul && k % 3 === 1) ? flower : (k % 2 ? leafG : leafG2), rr(-1.4, 1.4), h * rr(.62, .85), rr(-1.4, 1.4), false);
    };
    for (let z = -60; z < 140; z += rr(14, 22)) tree(7.8, z, rr(6.5, 8.5), rnd() < .45);
    for (let z = -50; z < 140; z += rr(16, 26)) tree(22.4, z, rr(6, 8), rnd() < .4);
    for (const z of [-6, 9]) tree(3.6, z, 5.5, false);
    // street lights
    const poleM = std({ color: 0x8a8e94, metalness: .6, roughness: .4 }), lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 2.2) });
    for (let z = -80; z < 160; z += 26) for (const [x, dir] of [[14.8, 1], [15.2, -1]]) {
      mesh(BC, new THREE.CylinderGeometry(.07, .1, 8.5, 8), poleM, 15, G0 + 4.25, z, false);
      B(BC, poleM, Math.min(15, 15 + dir * 2.2), Math.max(15, 15 + dir * 2.2), G0 + 8.3, G0 + 8.4, z - .05, z + .05, { cast: false });
      B(BC, lampM, Math.min(15 + dir * 1.6, 15 + dir * 2.3), Math.max(15 + dir * 1.6, 15 + dir * 2.3), G0 + 8.22, G0 + 8.3, z - .12, z + .12, { cast: false });
    }
    // buildings across the road and beyond
    const palettes = ['#e8dcc4', '#f0c8a0', '#d8e0e4', '#f4ecdc', '#e4b49a', '#c8d8c0', '#efe0b0'];
    const facades = palettes.map(c => T.facadeTextures(c));
    const bldg = (x0, x1, z0, z1, h) => {
      const w = x1 - x0, d = z1 - z0, g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
      const fw = [d, d, w, w, w, w];
      for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * fw[f] / 24, uv.getY(i) * h / 24); }
      const F = facades[Math.floor(rnd() * facades.length)];
      const m = std({ map: F.map, emissiveMap: F.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: .85 }); m.name = 'wallFacade';
      mesh(BC, g, m, (x0 + x1) / 2, G0 + h / 2, (z0 + z1) / 2, false);
      B(BC, std({ color: 0xbab2a4, roughness: .9 }), x0 - .2, x1 + .2, G0 + h, G0 + h + .9, z0 - .2, z1 + .2, { cast: false }); // parapet
      if (rnd() < .5) mesh(BC, new THREE.CylinderGeometry(.7, .7, 1.4, 12), std({ color: 0x222222, roughness: .6 }), x0 + 2, G0 + h + 1.6, z0 + 2, false); // water tank
    };
    let z = -90;
    while (z < 180) { const d = rr(12, 22); if (!(z < 47 && z + d > 39)) bldg(25, 25 + rr(12, 18), z, z + d, rr(9, 18)); z += d + rr(3, 9); }
    z = -90;
    while (z < 200) { const d = rr(14, 26); bldg(rr(52, 62), rr(70, 80), z, z + d, rr(18, 42)); z += d + rr(4, 12); }
    z = 30;
    while (z < 200) { const d = rr(12, 20); bldg(-40, rr(-30, -20), z, z + d, rr(10, 30)); z += d + rr(4, 10); }
    // metro viaduct crossing at z = 43, deck ~13 m above the road
    const conc = std({ color: 0xc9c4ba, roughness: .85 }), concD = std({ color: 0xa8a298, roughness: .9 });
    const VZ = 43, VY = G0 + 12.5;
    B(BC, conc, -120, 260, VY, VY + 1.6, VZ - 4.4, VZ + 4.4);
    B(BC, concD, -120, 260, VY - .6, VY, VZ - 3.0, VZ + 3.0);
    B(BC, conc, -120, 260, VY + 1.6, VY + 2.6, VZ - 4.4, VZ - 4.15); B(BC, conc, -120, 260, VY + 1.6, VY + 2.6, VZ + 4.15, VZ + 4.4);
    for (let x = -105; x < 260; x += 30) {
      const px = x + (15 - (-105 % 30 + 30) % 30) % 30;
      mesh(BC, new THREE.CylinderGeometry(1.1, 1.2, 12.5, 20), conc, px, G0 + 6.25, VZ, false);
      B(BC, conc, px - 1.2, px + 1.2, VY - 1.9, VY - .6, VZ - 3.4, VZ + 3.4);
    }
    // OHE masts
    for (let x = -120; x < 260; x += 15) { B(BC, poleM, x - .08, x + .08, VY + 1.6, VY + 7.2, VZ - 4.1, VZ - 3.95, { cast: false }); B(BC, poleM, x - .05, x + .05, VY + 7.0, VY + 7.1, VZ - 4.1, VZ + 1.5, { cast: false }); }
    B(BC, std({ color: 0x333333 }), -120, 260, VY + 6.4, VY + 6.43, VZ - 1.62, VZ - 1.58, { cast: false }); B(BC, std({ color: 0x333333 }), -120, 260, VY + 6.4, VY + 6.43, VZ + 1.58, VZ + 1.62, { cast: false });
    // metro train: 3 coaches, white with magenta band, lit windows
    const train = new THREE.Group(); BC.add(train);
    const white = std({ color: 0xf4f4f2, roughness: .3, metalness: .2 }), band = std({ color: 0xc0287a, roughness: .35 }), glassM = std({ color: 0x1a2430, roughness: .1, metalness: .4 });
    const winM = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.1, 1.8) });
    for (let c = 0; c < 3; c++) {
      const cx = -c * 21.6, cg = new THREE.Group(); cg.position.x = cx; train.add(cg);
      mesh(cg, new RoundedBoxGeometry(21, 3.6, 2.9, 4, .35), white, 0, VY + 1.6 + .55 + 1.8, -1.6 + VZ, false);
      B(cg, band, -10.5, 10.5, VY + 2.45, VY + 2.75, VZ - 3.07, VZ - 3.04, { cast: false });
      for (let w = -9; w <= 9; w += 2.2) B(cg, winM, w - .8, w + .8, VY + 3.15, VY + 4.15, VZ - 3.06, VZ - 3.03, { cast: false });
      for (const dx of [-6.5, 6.5]) B(cg, glassM, dx - .65, dx + .65, VY + 2.3, VY + 4.6, VZ - 3.065, VZ - 3.035, { cast: false });
      B(cg, std({ color: 0x2a2a2a }), -9, 9, VY + 1.6, VY + 2.2, VZ - 2.8, VZ - .4, { cast: false });
      if (c === 0) { B(cg, glassM, 10.3, 10.52, VY + 3.0, VY + 4.5, VZ - 2.8, VZ - .4, { cast: false }); B(cg, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 4.5) }), 10.4, 10.53, VY + 2.5, VY + 2.65, VZ - 2.7, VZ - 2.4, { cast: false }); }
    }
    upd.push(t => { train.position.x = -62 + 10.5 * t; }); animated.tracked.push(train);
    // vehicles
    const vehicles = [];
    const tailM = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, .3, .2) }), headM = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 4.4) });
    const tyre = std({ color: 0x111111, roughness: .8 }), darkGlass = std({ color: 0x141a22, roughness: .08, metalness: .5 });
    const lights = (g, len, w, y) => { for (const s of [-1, 1]) { B(g, headM, s * w * .32 - .12, s * w * .32 + .12, y, y + .1, len / 2 - .02, len / 2 + .02, { cast: false }); B(g, tailM, s * w * .34 - .1, s * w * .34 + .1, y, y + .08, -len / 2 - .02, -len / 2 + .02, { cast: false }); } };
    const wheels = (g, len, w) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wh = mesh(g, new THREE.CylinderGeometry(.32, .32, .22, 14), tyre, sx * w / 2, .32, sz * len * .32, false); wh.rotation.z = Math.PI / 2; } };
    const car = (col) => { const g = new THREE.Group(); const paint = new THREE.MeshPhysicalMaterial({ color: col, roughness: .25, metalness: .5, clearcoat: 1 });
      mesh(g, new RoundedBoxGeometry(1.75, .7, 4.2, 3, .18), paint, 0, .62, 0, false); mesh(g, new RoundedBoxGeometry(1.55, .6, 2.2, 3, .2), darkGlass, 0, 1.18, -.2, false);
      mesh(g, new RoundedBoxGeometry(1.5, .08, 2.0, 2, .04), paint, 0, 1.49, -.2, false); wheels(g, 4.2, 1.6); lights(g, 4.2, 1.75, .7); return g; };
    const auto = () => { const g = new THREE.Group(); mesh(g, new RoundedBoxGeometry(1.3, .9, 2.6, 3, .2), std({ color: 0x1e7a3a, roughness: .4 }), 0, .75, 0, false);
      mesh(g, new RoundedBoxGeometry(1.35, .12, 2.0, 2, .05), std({ color: 0xe8c81a, roughness: .4 }), 0, 1.8, -.2, false); B(g, std({ color: 0x111111 }), -.62, .62, 1.2, 1.78, -1.1, .7, { cast: false });
      for (const [x, zz] of [[0, 1.0], [-.55, -.8], [.55, -.8]]) { const wh = mesh(g, new THREE.CylinderGeometry(.22, .22, .14, 12), tyre, x, .22, zz, false); wh.rotation.z = Math.PI / 2; }
      lights(g, 2.6, 1.0, .9); return g; };
    const bus = () => { const g = new THREE.Group(); mesh(g, new RoundedBoxGeometry(2.5, 2.8, 11, 3, .2), std({ color: 0x6a2a8a, roughness: .35, metalness: .2 }), 0, 1.8, 0, false);
      B(g, darkGlass, -1.27, 1.27, 1.9, 2.8, -5.0, 5.0, { cast: false }); wheels(g, 11, 2.3); lights(g, 11, 2.5, .9); return g; };
    const scooter = (col) => { const g = new THREE.Group(); B(g, std({ color: col, roughness: .3 }), -.18, .18, .3, .8, -.8, .8);
      for (const zz of [-.6, .6]) { const wh = mesh(g, new THREE.CylinderGeometry(.25, .25, .1, 12), tyre, 0, .25, zz, false); wh.rotation.z = Math.PI / 2; }
      mesh(g, new THREE.CapsuleGeometry(.2, .5, 4, 8), std({ color: [0x2a4a8a, 0xe0e0e0, 0x8a1a1a, 0x333333][Math.floor(rnd() * 4)], roughness: .8 }), 0, 1.25, -.1, false);
      mesh(g, new THREE.SphereGeometry(.15, 12, 10), std({ color: [0x111111, 0xc01818, 0xf0f0f0][Math.floor(rnd() * 3)], roughness: .3 }), 0, 1.75, -.05, false);
      B(g, headM, -.08, .08, .85, .95, .82, .86, { cast: false }); return g; };
    const cols = [0xf2f2f2, 0xb02020, 0x9aa0a8, 0x1a3a7a, 0x111111, 0xe8e8e8, 0x8a0f1a, 0xd8d0c0, 0x2a6a8a, 0xf2f2f2];
    const lanes = [[10.4, -1], [13.0, -1], [17.0, 1], [19.6, 1]];
    const spawn = (g, lane, z0, v) => { BC.add(g); const [x, dir] = lanes[lane]; g.position.x = x + rr(-.25, .25); if (dir < 0) g.rotation.y = Math.PI; vehicles.push({ g, z0, v: v * dir }); animated.tracked.push(g); };
    for (let i = 0; i < 10; i++) spawn(car(cols[i]), i % 4, rr(-120, 140), rr(9, 13));
    for (let i = 0; i < 4; i++) spawn(auto(), (i + 1) % 4, rr(-120, 140), rr(7, 9));
    spawn(bus(), 1, 30, 8); spawn(bus(), 2, -60, 8.5);
    for (let i = 0; i < 7; i++) spawn(scooter(cols[(i * 3) % cols.length]), [0, 3, 1, 2][i % 4], rr(-120, 140), rr(10, 14));
    // people on the footpaths
    const people = [];
    const clothes = [0xd81b60, 0xff8f00, 0x00897b, 0xfdd835, 0xf5f5f5, 0x3949ab, 0xe53935, 0x8e24aa, 0x43a047, 0xffb300];
    const skin = [0x8d5524, 0xa86b3c, 0xc68642, 0x7a4a2a];
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group(), side = i % 2, dir = rnd() < .5 ? 1 : -1;
      const c = std({ color: clothes[i % clothes.length], roughness: .85 }), legM = std({ color: rnd() < .5 ? 0x2a2a3a : clothes[(i + 3) % clothes.length], roughness: .9 });
      const legs = [];
      for (const s of [-1, 1]) { const lg = new THREE.Group(); lg.position.set(s * .1, .85, 0); g.add(lg); B(lg, legM, -.06, .06, -.85, 0, -.06, .06); legs.push(lg); }
      mesh(g, new THREE.CapsuleGeometry(.19, .45, 4, 10), c, 0, 1.2, 0, false);
      mesh(g, new THREE.SphereGeometry(.11, 12, 10), std({ color: skin[i % 4], roughness: .7 }), 0, 1.66, 0, false);
      mesh(g, new THREE.SphereGeometry(.115, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0x0c0a08, roughness: .6 }), 0, 1.68, -.01, false);
      g.position.set(side ? rr(21.6, 23) : rr(7.0, 8.4), G0 + .15, 0); if (dir < 0) g.rotation.y = Math.PI;
      BC.add(g); people.push({ g, legs, z0: rr(-30, 50), v: rr(1.0, 1.5) * dir, ph: rnd() * 6 }); animated.tracked.push(g, ...legs);
    }
    upd.push(t => {
      for (const o of vehicles) { const L = 300; let zz = ((o.z0 + o.v * t + 150) % L + L) % L - 150; o.g.position.z = zz; o.g.position.y = G0; }
      for (const p of people) { p.g.position.z = p.z0 + p.v * t; const a = Math.sin(t * 5.2 + p.ph) * .35; p.legs[0].rotation.x = a; p.legs[1].rotation.x = -a; }
    });
    // golden-hour light
    const hemiS = new THREE.HemisphereLight(0xa8bce8, 0x8a6a50, 2.0); BC.add(hemiS);
    const sunL = new THREE.DirectionalLight(0xffb27a, 4.5); sunL.position.set(-40, 30, 60); sunL.target.position.set(.7, 0, 2.5); BC.add(sunL, sunL.target);
    sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048); sunL.shadow.bias = -.0005; sunL.shadow.normalBias = .02;
    Object.assign(sunL.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 20, far: 160 });
  }
  // sliding window
  B(BC, std({ color: 0xbdbdbd, metalness: .6, roughness: .4 }), WT / 2, WT / 2 + .05, .7, 2.2, 1.8, 3.8);
  const glass = mesh(BC, new THREE.PlaneGeometry(1.9, 1.4), new THREE.MeshPhysicalMaterial({ color: 0x2a2e34, roughness: .05, metalness: .2, clearcoat: 1 }), WT / 2 + .03, 1.45, 2.8); glass.rotation.y = Math.PI / 2;
  for (let z = 1.9; z < 3.8; z += .14) B(BC, std({ color: 0x999999, metalness: .5, roughness: .5 }), WT / 2 - .03, WT / 2, .7, 2.2, z, z + .015);
  for (let y = .8; y < 2.2; y += .14) B(BC, std({ color: 0x999999, metalness: .5, roughness: .5 }), WT / 2 - .03, WT / 2, y, y + .015, 1.8, 3.8);
  B(BC, std({ color: 0xbdbdbd, metalness: .6 }), WT / 2, WT / 2 + .06, .7, 2.2, 2.78, 2.82);
  // washing machine with black cover
  const wmg = new RoundedBoxGeometry(.58, .95, .58, 4, .04); const wp = wmg.attributes.position;
  for (let i = 0; i < wp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(wp, i); const n = T.fbm(v.x * 6 + v.y * 4, v.z * 6 + v.y * 5) - .5; wp.setXYZ(i, v.x * (1 + n * .05), v.y + (v.y > .4 ? n * .015 : 0), v.z * (1 + n * .05)); }
  wmg.computeVertexNormals();
  mesh(BC, wmg, std({ color: 0x1e1f22, roughness: .55, metalness: .1 }), .42, .475, 1.05);
  tubeLight(BC, WT / 2, 2.55, 2.9, new THREE.Vector3(1, 0, 0), 1.2, 14, 0xf6f8ff);
  B(BC, std({ color: 0xffffff, roughness: .4 }), WT / 2, WT / 2 + .02, 1.3, 1.4, 1.5, 1.65);
  // clothes rods and towel
  for (const x of [1.1, 1.22, 1.34]) { const r = mesh(BC, new THREE.CylinderGeometry(.008, .008, 5, 8), std({ color: 0xdddddd, metalness: .8, roughness: .3 }), x, 2.4, 2.5); r.rotation.x = Math.PI / 2; }
  const tg = new THREE.PlaneGeometry(.45, .7, 20, 20); const tpp = tg.attributes.position;
  for (let i = 0; i < tpp.count; i++) tpp.setZ(i, Math.sin(tpp.getX(i) * 18) * .015 + T.fbm(tpp.getX(i) * 5, tpp.getY(i) * 5) * .03);
  tg.computeVertexNormals();
  const towel = mesh(BC, tg, std({ map: T.fabricTexture([190, 186, 175], 25, 2, 2), side: THREE.DoubleSide, roughness: 1 }), 1.34, 2.05, 4.4); towel.rotation.y = Math.PI / 2;
  shadowSpot(BC, .5, 2.8, 2.6, .7, 0, 2.0, 4, 0xf0f4ff);

  return { sets, animated, mats };
}
