// The endless road. Everything is a pure function of s (metres travelled north, world z = -s)
// and d (metres to the right of the centre line), so any stretch can be rebuilt at any time.
import { n1, n2, fbm, ridge, smooth, lerp, clamp, hash, hash2 } from './util.js';

export const BIOMES = [
  { id: 'ghats', name: 'Sahyadri Ghats', hi: 'सह्याद्रि घाट', curve: 66, lam: 235, hill: 34, hlam: 520, bad: .42 },
  { id: 'plains', name: 'Punjab Plains', hi: 'पंजाब के खेत', curve: 50, lam: 480, hill: 3, hlam: 500, bad: .22 },
  { id: 'desert', name: 'Thar Desert', hi: 'थार मरुस्थल', curve: 62, lam: 430, hill: 9, hlam: 420, bad: .34 },
  { id: 'himalaya', name: 'Himalayan Pass', hi: 'हिमालय दर्रा', curve: 70, lam: 245, hill: 52, hlam: 640, bad: .55 },
];
export const BLEN = 3200, BLEND = 420, HALF = 3.6, EDGE = 5.4;   // biome length, blend length, tar half width, road strip half width
export const DHABA_GAP = 2400, DHABA_AT = 1150;

export function biomeW(s) { // weights for the four regions
  const w = [0, 0, 0, 0], k = Math.floor(s / BLEN), f = s - k * BLEN, a = ((k % 4) + 4) % 4, t = smooth(BLEN - BLEND, BLEN, f);
  w[a] += 1 - t; w[(a + 1) % 4] += t; return w;
}
export function mainBiome(s) { const w = biomeW(s); return w.indexOf(Math.max(...w)); }
const mix = (w, key) => { let v = 0; for (let i = 0; i < 4; i++) if (w[i]) v += w[i] * BIOMES[i][key]; return v; };

export function roadX(s) { const w = biomeW(s); let x = 0; for (let i = 0; i < 4; i++) if (w[i]) x += w[i] * BIOMES[i].curve * (n1(s / BIOMES[i].lam, 1 + i) * 1.6 + n1(s / BIOMES[i].lam / .47, 9 + i) * .22); return x + n1(s / 2600, 5) * 420; }
function rawY(s) { const w = biomeW(s); let y = 0; for (let i = 0; i < 4; i++) if (w[i]) y += w[i] * BIOMES[i].hill * (n1(s / BIOMES[i].hlam, 21 + i) * 1.7 + n1(s / BIOMES[i].hlam * 2.6, 31 + i) * .22); return y; }

export function roadY(s) { const k = Math.max(0, Math.round((s - DHABA_AT) / DHABA_GAP)), c = k * DHABA_GAP + DHABA_AT, e = Math.abs(s - c); if (e > 300) return rawY(s); return lerp(rawY(c), rawY(s), smooth(75, 300, e)); } // level ground at every dhaba
const E = .5;
export function frame(s, o = {}) { // position, unit heading (tx,tz), slope, arc length per metre of s
  const x = roadX(s), y = roadY(s), dx = (roadX(s + E) - roadX(s - E)), dy = (roadY(s + E) - roadY(s - E)), l = Math.hypot(1, dx);
  o.s = s; o.x = x; o.y = y; o.z = -s; o.tx = dx / l; o.tz = -1 / l; o.rx = 1 / l; o.rz = dx / l; o.slope = dy / l; o.len = l; o.yaw = -Math.atan(dx); return o;
}
export function curvature(s) { const h = 6, a = Math.atan((roadX(s) - roadX(s - h)) / h), b = Math.atan((roadX(s + h) - roadX(s)) / h); return (b - a) / h; }
const NEAR = 42; // beyond this the cross-section runs straight along x, so tight bends never fold
export function place(f, d, o = {}) { const c = clamp(d, -NEAR, NEAR), e = d - c; o.x = f.x + f.rx * c + e; o.z = f.z + f.rz * c; return o; }
const _f = {};
export function locate(x, z, s0) { // world -> (s, d)
  let s = s0; for (let i = 0; i < 6; i++) { frame(s, _f); const e = (x - _f.x) * _f.tx + (z - _f.z) * _f.tz; s += e / _f.len; if (Math.abs(e) < 1e-3) break; }
  frame(s, _f); return { s, d: (x - _f.x) * _f.rx + (z - _f.z) * _f.rz };
}

// ---------- landmarks ----------
export function dhabaNear(s) { const k = Math.max(0, Math.round((s - DHABA_AT) / DHABA_GAP)); return { k, s: k * DHABA_GAP + DHABA_AT }; }
export function nextDhaba(s) { const k = Math.max(0, Math.ceil((s - DHABA_AT - 20) / DHABA_GAP)); return { k, s: k * DHABA_GAP + DHABA_AT }; }
export function flat(s) { const e = Math.abs(s - dhabaNear(s).s); return 1 - smooth(58, 105, e); } // 1 where the dhaba lay-by is
const _lk = new Map();
export function lakeAt(s) { // roadside water between landmarks
  const k = Math.round((s - 420) / 1600); if (_lk.has(k)) return _lk.get(k); const c = k * 1600 + 420, b = mainBiome(c); let L = null;
  if (k >= 0 && b !== 2 && Math.abs(c - dhabaNear(c).s) > 300) { let y = 1e9; for (let i = -4; i <= 4; i++) y = Math.min(y, roadY(c + i * 45)); L = { k, s: c, side: mountainSide(c) > 0 ? -1 : 1, y: y - (b === 1 ? 1.4 : 4), len: 170, b }; }
  if (_lk.size > 400) _lk.clear(); _lk.set(k, L); return L;
}
export function mountainSide(s) { return clamp(n1(s / 1150, 71) * 7, -1, 1) || 1; } // +1: hill on the right, drop on the left
export function badness(s) { // 0 smooth tar .. 1 broken mud track
  const w = biomeW(s), b = mix(w, 'bad'); let q = smooth(1 - b, 1.12 - b * .6, n2(s / 170, 3.3, 41) * .75 + n2(s / 47, 8.1, 42) * .25);
  return q * (1 - flat(s) * .8) * smooth(60, 260, s);
}

// ---------- road surface ----------
export function pothole(s, d) { // [height, mask]
  const cs = 3.4, cd = 1.8, i = Math.floor(s / cs), j = Math.floor(d / cd); let h = 0, m = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const x = i + a, y = j + b, r = hash2(x, y + 500); const S = (x + .5) * cs, p = .035 + .30 * badness(S) ** 1.5; if (r > p || S < 90) continue;
    const u = hash2(x + 71, y), v = hash2(x, y + 97), R = .38 + .62 * hash2(x + 13, y + 29), cx = (x + .2 + u * .6) * cs, cy = (y + .2 + v * .6) * cd;
    const an = Math.atan2(s - cx, d - cy), e = Math.hypot((s - cx) * .82, d - cy) / (R * (1 + .16 * Math.sin(an * 3 + u * 9) + .1 * Math.sin(an * 5 + v * 9)));
    if (e < 1.35) { const k = 1 - smooth(.55, 1.02, e); m = Math.max(m, k); h += -k * (.05 + .085 * R) + .012 * smooth(.9, 1.08, e) * (1 - smooth(1.08, 1.35, e)); }
  }
  return [h, m];
}
export function surface(s, d, q = badness(s)) { // height above the ideal road plane
  const a = Math.abs(d); let h = .05 * (1 - (d / HALF) ** 2); if (a > HALF) h = -.02 - (a - HALF) * .035;
  const [ph, pm] = a < HALF + 1 ? pothole(s, d) : [0, 0]; h += ph;
  if (q > .01) { const rut = Math.exp(-(((a - 1.0) / .3) ** 2)) + Math.exp(-(((a - 2.85) / .3) ** 2)); h += q * (-.075 * rut + (n2(s * .55, d * .7, 51) - .5) * .13 + (n2(s * 1.9, d * 1.9, 52) - .5) * .035); }
  return { h, pm };
}

// ---------- landscape ----------
export function terrain(s, d, f, w = biomeW(s)) { // height relative to road centre
  const a = Math.abs(d), sg = Math.sign(d) || 1, t = a - EDGE; if (t <= 0) return surface(s, d).h;
  const x = f.x + d, base = -.09 - .035 * Math.min(t, 3), up = mountainSide(s) * sg * .5 + .5; let h = 0;
  const m = w[0] + w[3];
  if (m > 0) {
    const hi = w[3] / m, n = fbm(x / 34, s / 34, 3, 60), R = ridge(x / 260, s / 260, 4, 61), H = lerp(120, 300, hi), rough = lerp(.75, 1, hi);
    const U = smooth(.6, 5.5, t) * (3.2 + n * 7) + (1 - Math.exp(-Math.max(0, t - 4) / 150)) * H * (.25 + R * 1.05) + (n - .5) * 12 * rough * smooth(4, 30, t);
    const D = -smooth(2.2, 13, t) * (3.5 + n * 5) - (1 - Math.exp(-Math.max(0, t - 3) / 75)) * lerp(42, 66, hi) + (n - .5) * 9 * smooth(8, 40, t) + smooth(170, 520, t) * H * (.5 + R * 1.2);
    h += m * lerp(D, U, smooth(.12, .88, up));
  }
  if (w[1]) h += w[1] * (-.55 * smooth(0, 1.4, t) * (1 - smooth(2.2, 4.2, t)) + (fbm(x / 60, s / 60, 2, 62) - .5) * 1.6 * smooth(4, 40, t) + smooth(260, 700, t) * 16 * n2(x / 300, s / 300, 63));
  if (w[2]) { const du = ridge(x / 95 + n2(x / 80, s / 80, 65) * .8, s / 150, 2, 64); h += w[2] * (smooth(1, 26, t) * (du * 9 - 2.4) + smooth(60, 420, t) * du * 24 + (n2(x / 6, s / 9, 66) - .5) * .35 * smooth(1, 6, t)); }
  const fl = flat(s); if (fl > 0) { const side = d < 0 ? 1 - smooth(46, 78, a) : (1 - smooth(9, 22, a)) * .8; h = lerp(h, -.02, fl * side); }
  const L = lakeAt(s); if (L && sg === L.side) { // hold the banks above the waterline, then sink the bed below it
    const e = Math.abs(s - L.s), ring = (1 - smooth(L.len * 1.25, L.len * 1.9, e)) * smooth(5, 14, t) * (1 - smooth(390, 560, t)); if (ring > 0) h = lerp(h, Math.max(h, L.y - f.y + 2.2), ring);
    const k = (1 - smooth(L.len * .6, L.len, e)) * smooth(5, 16, t) * (1 - smooth(230, 330, t)); if (k > 0) h = lerp(h, L.y - f.y - 1.6 + (fbm(x / 22, s / 22, 2, 67) - .5) * 1.5, k); }
  return h + base;
}
export function height(s, d, f = frame(s, _f)) { return f.y + terrain(s, d, f); }
export function limitAt(s, d) { // how far off the tar the truck may wander before the parapet / hillside stops it
  const w = biomeW(s), fl = flat(s); if (fl > .6 && d < 0) return 40; const m = w[0] + w[3]; return lerp(26, EDGE + .75, smooth(.3, .7, m));
}
