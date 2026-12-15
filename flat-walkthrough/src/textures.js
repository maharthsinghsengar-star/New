// Procedural canvas textures for the flat.
import * as THREE from 'three';

let seed = 12345;
export function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
export const rr = (a, b) => a + (b - a) * rnd();

// value noise
const P = new Uint8Array(512);
for (let i = 0; i < 256; i++) P[i] = i;
for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
for (let i = 0; i < 256; i++) P[i + 256] = P[i];
const fade = t => t * t * (3 - 2 * t);
function vnoise(x, y) {
  const xi = Math.floor(x) & 255, yi = Math.floor(y) & 255, xf = x - Math.floor(x), yf = y - Math.floor(y);
  const h = (a, b) => P[P[a] + b] / 255;
  const u = fade(xf), v = fade(yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 5) { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= .5; } return s; }

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, { srgb = true, repeat = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.anisotropy = 8; return t;
}
function pixels(w, h, fn) {
  const [c, g] = canvas(w, h); const id = g.createImageData(w, h); const d = id.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, gg, b] = fn(x, y); const i = (y * w + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255; }
  g.putImageData(id, 0, 0); return c;
}

// ---------- Wood vinyl floor (planks 1.2m x 0.2m, texture covers 2.4m x 2.4m)
export function floorTextures() {
  const S = 2048, [c, g] = canvas(S, S), [bc, bg] = canvas(S, S);
  bg.fillStyle = '#808080'; bg.fillRect(0, 0, S, S);
  const rows = 12, pw = S / rows, pl = S / 2;
  for (let r = 0; r < rows; r++) {
    const off = (r % 3) * pl / 3 + rnd() * 80;
    for (let k = -1; k < 3; k++) {
      const x0 = r * pw, y0 = k * pl + off;
      const base = [rr(150, 185), rr(78, 100), rr(48, 62)];
      const grd = g.createLinearGradient(0, y0, 0, y0 + pl);
      grd.addColorStop(0, `rgb(${base[0] * .92},${base[1] * .9},${base[2] * .9})`);
      grd.addColorStop(.5, `rgb(${base[0]},${base[1]},${base[2]})`);
      grd.addColorStop(1, `rgb(${base[0] * .88},${base[1] * .86},${base[2] * .86})`);
      g.fillStyle = grd; g.fillRect(x0, y0, pw, pl);
      // grain lines and cathedral arcs
      for (let i = 0; i < 26; i++) {
        const gx = x0 + rnd() * pw, dark = rnd() < .5;
        g.strokeStyle = dark ? `rgba(70,30,15,${rr(.12, .35)})` : `rgba(220,150,100,${rr(.05, .15)})`;
        g.lineWidth = rr(.6, 2.4); g.beginPath();
        for (let y = y0; y <= y0 + pl; y += 8) { const xx = gx + Math.sin(y * .01 + i) * 6 + (fbm(gx * .02, y * .004) - .5) * 30; y === y0 ? g.moveTo(xx, y) : g.lineTo(xx, y); }
        g.stroke();
      }
      for (let a = 0; a < 3; a++) { // cathedral figure
        const cx = x0 + rr(.3, .7) * pw, cy = y0 + rr(.2, .8) * pl;
        for (let j = 0; j < 7; j++) {
          g.strokeStyle = `rgba(80,35,15,${.22 - j * .025})`; g.lineWidth = 1.5;
          g.beginPath(); g.ellipse(cx, cy, 8 + j * 9, 60 + j * 30, 0, Math.PI * .1, Math.PI * .9); g.stroke();
        }
      }
      // knots
      if (rnd() < .4) { const kx = x0 + rr(.2, .8) * pw, ky = y0 + rnd() * pl; g.fillStyle = 'rgba(60,25,10,.5)'; g.beginPath(); g.ellipse(kx, ky, 6, 12, 0, 0, 7); g.fill(); }
      // seams
      g.fillStyle = 'rgba(40,18,8,.55)'; g.fillRect(x0, y0, 2, pl); g.fillRect(x0, y0, pw, 2);
      bg.fillStyle = '#5a5a5a'; bg.fillRect(x0, y0, 3, pl); bg.fillRect(x0, y0, pw, 3);
    }
  }
  return { map: tex(c), bump: tex(bc, { srgb: false }) };
}

// ---------- vertical wooden slat panel
export function slatTextures(slatW = 0.075) {
  const W = 512, H = 1024, [c, g] = canvas(W, H), [bc, bg] = canvas(W, H);
  const n = 8, sw = W / n;
  bg.fillStyle = '#9a9a9a'; bg.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) {
    const b = rr(.9, 1.06);
    g.fillStyle = `rgb(${105 * b},${72 * b},${54 * b})`; g.fillRect(i * sw, 0, sw, H);
    for (let k = 0; k < 18; k++) {
      g.strokeStyle = `rgba(${rnd() < .5 ? '50,30,20' : '150,110,85'},${rr(.1, .3)})`; g.lineWidth = rr(.5, 1.8);
      const x = i * sw + rnd() * sw; g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y < H; y += 16) g.lineTo(x + Math.sin(y * .02 + k) * 1.5, y); g.stroke();
    }
    g.fillStyle = 'rgba(25,14,8,.85)'; g.fillRect(i * sw, 0, 4, H);
    g.fillStyle = 'rgba(190,150,120,.25)'; g.fillRect(i * sw + 4, 0, 2, H);
    bg.fillStyle = '#202020'; bg.fillRect(i * sw, 0, 5, H);
  }
  return { map: tex(c), bump: tex(bc, { srgb: false }), unit: slatW * n };
}

// ---------- tufted leather (diamond with buttons)
export function tuftTextures(color = [118, 55, 32]) {
  const S = 512, [c, g] = canvas(S, S), [bc, bg] = canvas(S, S);
  const cell = S / 4;
  const id = g.createImageData(S, S), bd = bg.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // distance to nearest button on diamond lattice
    const u = x / cell, v = y / cell;
    let best = 9;
    for (const [ox, oy] of [[0, 0], [.5, .5]]) {
      const dx = ((u - ox) % 1 + 1) % 1 - .5, dy = ((v - oy) % 1 + 1) % 1 - .5;
      best = Math.min(best, Math.abs(dx) + Math.abs(dy));
    }
    const puff = Math.min(1, best * 2.2); // 0 at button, 1 at pillow centre
    const h = Math.sin(puff * Math.PI / 2);
    const n = fbm(x * .05, y * .05, 3) * .25;
    const k = .55 + .45 * h + n * .4;
    const i = (y * S + x) * 4;
    id.data[i] = color[0] * k; id.data[i + 1] = color[1] * k; id.data[i + 2] = color[2] * k; id.data[i + 3] = 255;
    const bv = 255 * (h * .85 + n * .3);
    bd.data[i] = bd.data[i + 1] = bd.data[i + 2] = bv; bd.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0); bg.putImageData(bd, 0, 0);
  // buttons
  for (let y = 0; y <= 4; y++) for (let x = 0; x <= 4; x++) for (const o of [0, .5]) {
    g.fillStyle = 'rgb(45,20,12)'; g.beginPath(); g.arc((x + o) * cell, (y + o) * cell, 6, 0, 7); g.fill();
  }
  return { map: tex(c), bump: tex(bc, { srgb: false }) };
}

// ---------- ribbed velvet sofa cover (cream)
export function ribTextures() {
  const S = 512, [c, g] = canvas(S, S), [bc, bg] = canvas(S, S);
  for (let y = 0; y < S; y++) {
    const s = .5 + .5 * Math.sin(y / S * Math.PI * 2 * 16);
    const k = 200 + s * 30;
    g.fillStyle = `rgb(${k},${k - 6},${k - 22})`; g.fillRect(0, y, S, 1);
    bg.fillStyle = `rgb(${s * 255},${s * 255},${s * 255})`; bg.fillRect(0, y, S, 1);
  }
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,240,${rr(0, .12)})`; g.fillRect(rnd() * S, rnd() * S, rr(2, 10), 1); }
  return { map: tex(c), bump: tex(bc, { srgb: false }) };
}

// ---------- cushion tweed (grey-sage with dark flecks)
export function tweedTexture() {
  const S = 256;
  const c = pixels(S, S, (x, y) => {
    const n = fbm(x * .2, y * .9, 3), f = fbm(x * .7 + 9, y * .1, 2);
    let k = 135 + n * 40; if (f > .62) k -= 70;
    return [k * 1.0, k * .98, k * .86];
  });
  return tex(c, { repeat: [2, 2] });
}

// ---------- floral tablecloth (coffee table)
export function floralCloth() {
  const W = 1024, H = 700, [c, g] = canvas(W, H);
  g.fillStyle = '#f2ebe0'; g.fillRect(0, 0, W, H);
  // faint pink vines whole cloth
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(230,170,170,${rr(.2, .5)})`; g.beginPath(); g.ellipse(rnd() * W, rnd() * H, rr(10, 28), rr(5, 12), rnd() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(160,200,180,.5)'; g.lineWidth = 3;
  for (let i = 0; i < 30; i++) { g.beginPath(); const x = rnd() * W, y = rnd() * H; g.moveTo(x, y); g.bezierCurveTo(x + rr(-80, 80), y + rr(-80, 80), x + rr(-80, 80), y + rr(-80, 80), x + rr(-120, 120), y + rr(-120, 120)); g.stroke(); }
  // centre panel with black border
  const m = 130; g.fillStyle = '#1b1b1f'; g.fillRect(m - 22, m - 22, W - 2 * m + 44, H - 2 * m + 44);
  g.fillStyle = '#c23a3a'; for (let x = m - 18; x < W - m + 18; x += 14) { g.fillRect(x, m - 18, 7, 7); g.fillRect(x, H - m + 11, 7, 7); }
  for (let y = m - 18; y < H - m + 18; y += 14) { g.fillRect(m - 18, y, 7, 7); g.fillRect(W - m + 11, y, 7, 7); }
  g.fillStyle = '#f7f2ea'; g.fillRect(m, m, W - 2 * m, H - 2 * m);
  const cols = ['#d6303a', '#e8737e', '#1e7f6a', '#2e2e36', '#e09a3a', '#7aa7c8'];
  for (let i = 0; i < 260; i++) {
    const x = m + rnd() * (W - 2 * m), y = m + rnd() * (H - 2 * m), r = rr(5, 16), col = cols[Math.floor(rnd() * cols.length)];
    g.fillStyle = col;
    if (rnd() < .5) { for (let p = 0; p < 5; p++) { g.beginPath(); g.ellipse(x + Math.cos(p * 1.26) * r * .7, y + Math.sin(p * 1.26) * r * .7, r * .55, r * .3, p * 1.26, 0, 7); g.fill(); } }
    else { g.beginPath(); g.ellipse(x, y, r, r * .45, rnd() * 3, 0, 7); g.fill(); }
  }
  // outer black hem
  g.fillStyle = '#18181c'; g.fillRect(0, 0, W, 16); g.fillRect(0, H - 16, W, 16); g.fillRect(0, 0, 16, H); g.fillRect(W - 16, 0, 16, H);
  return tex(c);
}

// ---------- mandala round tablecloth
export function mandalaCloth() {
  const S = 1024, [c, g] = canvas(S, S);
  g.fillStyle = '#ecd2b0'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(255,240,220,${rr(0, .08)})`; g.fillRect(rnd() * S, rnd() * S, 3, 3); }
  g.translate(S / 2, S / 2);
  const rust = '#a8442a', rust2 = '#c4673f';
  for (let ring = 0; ring < 4; ring++) {
    const n = [8, 12, 16, 20][ring], r = [70, 140, 220, 400][ring];
    for (let i = 0; i < n; i++) {
      g.save(); g.rotate(i * Math.PI * 2 / n);
      g.fillStyle = ring % 2 ? rust : rust2;
      g.beginPath(); g.moveTo(0, r * .45); g.quadraticCurveTo(r * .22, r * .8, 0, r); g.quadraticCurveTo(-r * .22, r * .8, 0, r * .45); g.fill();
      if (ring === 3) { g.beginPath(); g.arc(0, r + 28, 16, 0, 7); g.fill(); g.beginPath(); g.moveTo(-30, r - 40); g.quadraticCurveTo(0, r - 100, 30, r - 40); g.lineWidth = 7; g.strokeStyle = rust; g.stroke(); }
      g.restore();
    }
  }
  g.strokeStyle = rust; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 40, 0, 7); g.stroke();
  g.beginPath(); g.arc(0, 0, 300, 0, 7); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 490, 0, 7); g.stroke();
  return tex(c);
}
export function mandalaSkirt() { // border motif for the drape
  const W = 1024, H = 128, [c, g] = canvas(W, H);
  g.fillStyle = '#ecd2b0'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#a8442a';
  for (let x = 0; x < W; x += 64) { g.beginPath(); g.moveTo(x + 32, 18); g.quadraticCurveTo(x + 60, 60, x + 32, 110); g.quadraticCurveTo(x + 4, 60, x + 32, 18); g.fill(); g.fillRect(x, 0, 64, 6); }
  g.fillStyle = '#c4673f'; g.fillRect(0, H - 10, W, 10);
  return tex(c, { repeat: [3, 1] });
}

// ---------- curtain folds (brown, crinkled)
export function curtainTexture(base = [92, 52, 28]) {
  const W = 256, H = 512;
  const c = pixels(W, H, (x, y) => {
    const n = fbm(x * .05, y * .012, 4), cr = fbm(x * .3, y * .04, 2);
    const k = .75 + n * .35 + (cr - .5) * .25;
    return [base[0] * k, base[1] * k, base[2] * k];
  });
  return tex(c);
}
export function satinTexture() {
  const W = 256, H = 256;
  const c = pixels(W, H, (x, y) => { const n = fbm(x * .04, y * .02, 3); const k = 205 + n * 40; return [k, k - 4, k - 18]; });
  return tex(c);
}
export function laceTexture() {
  const S = 256, [c, g] = canvas(S, S);
  g.clearRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, S); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(S, i * 64); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let p = 0; p < 5; p++) {
    g.beginPath(); g.ellipse(i * 64 + 32 + Math.cos(p * 1.26) * 11, j * 64 + 32 + Math.sin(p * 1.26) * 11, 9, 5, p * 1.26, 0, 7); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 0, S, S);
  const t = tex(c, { repeat: [3, 6] }); return t;
}

// ---------- marble
export function marbleTexture() {
  const S = 1024;
  const c = pixels(S, S, (x, y) => {
    const u = x / S, v = y / S;
    const w = fbm(u * 3, v * 3, 6), w2 = fbm(u * 6 + 7, v * 6 + 3, 5);
    const vein = Math.abs(Math.sin((u * 1.6 + v * 2.4 + w * 2.2) * Math.PI));
    const v2 = Math.abs(Math.sin((u * 4 - v * 3 + w2 * 3) * Math.PI));
    let r = 226, g = 225, b = 221;
    const d = Math.pow(1 - vein, 5) * (.5 + w2), d2 = Math.pow(1 - v2, 9) * .6;
    const cloud = fbm(u * 5, v * 5, 4);
    r -= d * 55 + d2 * 30 + cloud * 18; g -= d * 64 + d2 * 34 + cloud * 18; b -= d * 72 + d2 * 38 + cloud * 16;
    return [r, g, b];
  });
  return tex(c);
}
// ---------- painted plaster bump (subtle)
export function plasterBump() {
  const S = 512;
  const c = pixels(S, S, (x, y) => { const n = fbm(x * .03, y * .03, 5) * .7 + fbm(x * .2, y * .2, 2) * .3; const k = n * 255; return [k, k, k]; });
  return tex(c, { srgb: false, repeat: [3, 3] });
}

// ---------- painted white brick (lobby)
export function brickTextures() {
  const W = 1024, H = 1024, [c, g] = canvas(W, H), [bc, bg] = canvas(W, H);
  const bh = H / 14, bw = W / 4;
  g.fillStyle = '#c9c7bc'; g.fillRect(0, 0, W, H); bg.fillStyle = '#202020'; bg.fillRect(0, 0, W, H);
  for (let r = 0; r < 14; r++) for (let k = -1; k < 5; k++) {
    const x = k * bw + (r % 2) * bw / 2, y = r * bh, s = rr(.92, 1.03);
    g.fillStyle = `rgb(${236 * s},${236 * s},${228 * s})`; g.fillRect(x + 4, y + 4, bw - 8, bh - 8);
    bg.fillStyle = '#d8d8d8'; bg.fillRect(x + 5, y + 5, bw - 10, bh - 10);
    for (let i = 0; i < 25; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '170,175,180' : '255,255,255'},${rr(.05, .25)})`; g.fillRect(x + rnd() * bw, y + rnd() * bh, rr(4, 40), rr(2, 8)); }
  }
  return { map: tex(c), bump: tex(bc, { srgb: false }) };
}

// ---------- kitchen tiles (white with grey leaf strokes)
export function kitchenTile() {
  const S = 512, [c, g] = canvas(S, S);
  g.fillStyle = '#ecebe6'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(150,150,155,.55)'; g.lineWidth = 3;
  for (let i = 0; i < 60; i++) { const x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6, y - 14, x + rr(-6, 10), y - 28); g.stroke(); }
  g.fillStyle = 'rgba(120,120,120,.6)'; g.fillRect(0, 0, S, 3); g.fillRect(0, S / 2, S, 3); g.fillRect(0, 0, 3, S); g.fillRect(S / 2, 0, 3, S);
  return tex(c);
}
export function graniteTexture() {
  const S = 512;
  const c = pixels(S, S, (x, y) => { const n = fbm(x * .02, y * .05, 5), s = rnd(); let k = 175 + n * 60; if (s > .97) k -= 70; return [k, k * .99, k * .96]; });
  return tex(c);
}

// ---------- bedding
export function throwTexture() {
  const W = 1024, H = 1024, [c, g] = canvas(W, H);
  g.fillStyle = '#9a1238'; g.fillRect(0, 0, W, H);
  const cols = ['#f2d14a', '#2c7fc0', '#e8e8e8', '#e86aa6', '#3a3a3a', '#57b36a', '#f08a2c', '#ffffff'];
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W, y = rnd() * H, R = rr(10, 60);
    for (let k = 0; k < 4; k++) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.beginPath(); g.arc(x, y, R * (1 - k * .24), 0, 7); g.fill(); }
  }
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(0,0,0,${rr(0, .08)})`; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
  return tex(c);
}
export function fabricTexture(base, amp = 14, sx = .4, sy = .4) {
  const S = 256;
  const c = pixels(S, S, (x, y) => { const n = fbm(x * sx * .1, y * sy * .1, 3) - .5, w = ((x + y) % 4 < 2 ? 1 : -1) * 3; return [base[0] + n * amp + w, base[1] + n * amp + w, base[2] + n * amp + w]; });
  return tex(c, { repeat: [3, 3] });
}
export function quiltTexture(base = [24, 58, 108]) {
  const S = 512, [c, g] = canvas(S, S);
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, S, S);
  const id = g.getImageData(0, 0, S, S);
  for (let i = 0; i < id.data.length; i += 4) { const p = i / 4, x = p % S, y = Math.floor(p / S); const n = fbm(x * .02, y * .02, 4) - .5; for (let k = 0; k < 3; k++) id.data[i + k] = Math.max(0, base[k] + n * 40); }
  g.putImageData(id, 0, 0);
  g.strokeStyle = 'rgba(0,0,20,.45)'; g.lineWidth = 3;
  for (let k = -S; k < S * 2; k += S / 2) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + S, S); g.stroke(); g.beginPath(); g.moveTo(k, S); g.lineTo(k + S, 0); g.stroke(); }
  return tex(c, { repeat: [1.5, 1.5] });
}

// ---------- book spines
export function spineTexture(col, light) {
  const W = 128, Hh = 512, [c, g] = canvas(W, Hh);
  g.fillStyle = col; g.fillRect(0, 0, W, Hh);
  // cloth / leather grain
  const id = g.getImageData(0, 0, W, Hh), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - .5) * 18 + (fbm((i / 4 % W) * .15, Math.floor(i / 4 / W) * .04, 2) - .5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
  const grd = g.createLinearGradient(0, 0, W, 0); grd.addColorStop(0, 'rgba(0,0,0,.35)'); grd.addColorStop(.35, 'rgba(255,255,255,.07)'); grd.addColorStop(.6, 'rgba(255,255,255,.02)'); grd.addColorStop(1, 'rgba(0,0,0,.4)');
  g.fillStyle = grd; g.fillRect(0, 0, W, Hh);
  const gold = light ? 'rgba(214,178,104,.95)' : 'rgba(40,30,22,.85)';
  g.fillStyle = gold;
  const bands = rnd() < .6;
  if (bands) for (const y of [40, 52, 452, 464]) g.fillRect(10, y, W - 20, 3);
  // title, set vertically
  const words = ['GITANJALI', 'HISTORY OF INDIA', 'COLLECTED POEMS', 'THE GUIDE', 'MALGUDI DAYS', 'RAMAYANA', 'ATLAS', 'GODAN', 'WINGS OF FIRE', 'DISCOVERY OF INDIA', 'SHORT STORIES', 'ESSAYS', 'MAHABHARATA', 'NIRMALA'];
  const title = words[Math.floor(rnd() * words.length)];
  g.save(); g.translate(W / 2 + 6, Hh / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${rnd() < .5 ? 'bold ' : ''}${28 + Math.floor(rnd() * 8)}px Caladea, serif`; g.fillText(title, 0, 0, Hh - 140);
  g.restore();
  g.font = '18px Caladea, serif'; g.textAlign = 'center'; g.fillText(['RUPA', 'PENGUIN', 'OXFORD', 'HARPER'][Math.floor(rnd() * 4)].slice(0, 6), W / 2, Hh - 22);
  return tex(c);
}
// ---------- clock face
export function clockTexture() {
  const S = 512, [c, g] = canvas(S, S);
  g.fillStyle = '#2b2622'; g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  const grd = g.createRadialGradient(0, 0, 20, 0, 0, 240); grd.addColorStop(0, '#6b5c48'); grd.addColorStop(1, '#2a241e');
  g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 236, 0, 7); g.fill();
  g.strokeStyle = '#a8916a'; g.lineWidth = 6;
  for (let i = 0; i < 24; i++) { g.save(); g.rotate(i * Math.PI / 12); g.beginPath(); g.moveTo(0, 60); g.bezierCurveTo(40, 110, -40, 150, 0, 200); g.stroke(); g.restore(); }
  g.fillStyle = '#d9c9a0'; g.font = 'bold 40px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const R = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  R.forEach((t, i) => { const a = i * Math.PI / 6; g.fillText(t, Math.sin(a) * 200, -Math.cos(a) * 200); });
  return tex(c);
}

// ---------- cast iron scroll grill (balcony)
export function scrollGrill() {
  const W = 256, H = 512, [c, g] = canvas(W, H);
  g.clearRect(0, 0, W, H);
  g.strokeStyle = '#1b1b1d'; g.lineCap = 'round';
  g.lineWidth = 14; g.strokeRect(7, 7, W - 14, H - 14);
  g.lineWidth = 9;
  for (const sy of [1, -1]) for (const sx of [1, -1]) {
    g.save(); g.translate(W / 2, H / 2); g.scale(sx, sy);
    g.beginPath(); for (let t = 0; t < 14; t += .1) { const r = 6 + t * 7, x = 40 + Math.cos(t) * r * .55, y = 90 + Math.sin(t) * r * .55; t === 0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(60, 20, 90, 80, 100, 220); g.stroke();
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(20, 60, 10, 150, 60, 230); g.stroke();
    g.restore();
  }
  return tex(c);
}
export function netTexture() {
  const S = 256, [c, g] = canvas(S, S);
  g.clearRect(0, 0, S, S); g.strokeStyle = 'rgba(15,15,15,.95)'; g.lineWidth = 3;
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, S); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(S, i * 32); g.stroke(); }
  return tex(c, { repeat: [12, 3] });
}

// ---------- flowered bucket
export function bucketTexture() {
  const W = 1024, H = 256, [c, g] = canvas(W, H);
  g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 16; i++) {
    const x = rnd() * W, y = rr(80, 230), r = rr(20, 36);
    g.fillStyle = '#c2183c';
    for (let p = 0; p < 12; p++) { g.beginPath(); g.ellipse(x + Math.cos(p * .52) * r * .6, y + Math.sin(p * .52) * r * .6, r * .5, r * .14, p * .52, 0, 7); g.fill(); }
    g.fillStyle = '#5b0a1c'; g.beginPath(); g.arc(x, y, r * .2, 0, 7); g.fill();
  }
  return tex(c);
}

// soft radial alpha mask for decals
export function featheredDecal(img, feather = .08) {
  const [c, g] = canvas(img.width, img.height);
  g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const u = x / c.width, v = y / c.height;
    const e = Math.min(u, v, 1 - u, 1 - v) / feather;
    id.data[(y * c.width + x) * 4 + 3] = 255 * Math.min(1, e);
  }
  g.putImageData(id, 0, 0);
  return tex(c);
}

// city lights backdrop for night balcony
export function cityTexture() {
  const W = 2048, H = 512, [c, g] = canvas(W, H);
  const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#05070d'); grd.addColorStop(.55, '#0c1220'); grd.addColorStop(1, '#141018');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  // silhouettes of buildings and trees
  for (let i = 0; i < 40; i++) { const x = rnd() * W, w = rr(40, 160), h = rr(60, 230); g.fillStyle = `rgb(${rr(6, 14)},${rr(8, 14)},${rr(12, 20)})`; g.fillRect(x, H - h, w, h);
    for (let k = 0; k < 18; k++) if (rnd() < .5) { g.fillStyle = rnd() < .7 ? `rgba(255,${rr(170, 220)},${rr(100, 150)},${rr(.5, 1)})` : `rgba(200,220,255,${rr(.4, .9)})`; g.fillRect(x + rnd() * w, H - h + rnd() * h * .9, 4, 5); } }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${rr(5, 15)},${rr(14, 24)},${rr(8, 14)},1)`; g.beginPath(); g.arc(rnd() * W, H - rr(0, 120), rr(20, 70), 0, 7); g.fill(); }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,${rr(180, 230)},${rr(110, 170)},${rr(.4, 1)})`; g.beginPath(); g.arc(rnd() * W, H - rr(0, 200), rr(1, 3), 0, 7); g.fill(); }
  return tex(c);
}

// ---------- golden-hour sky (equirect on a sphere: v=0 top, v=1 bottom)
export function duskSky() {
  const [c, g] = canvas(64, 1024);
  const grd = g.createLinearGradient(0, 0, 0, 1024);
  grd.addColorStop(0, '#1f3a72'); grd.addColorStop(.28, '#4a6aa8'); grd.addColorStop(.40, '#9a8cc0');
  grd.addColorStop(.46, '#f2a27a'); grd.addColorStop(.495, '#ffd49a'); grd.addColorStop(.52, '#d99a78'); grd.addColorStop(1, '#5a4a48');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 1024);
  return tex(c);
}
// sky plane seen through a doorway (v=0 top)
export function duskPlane() {
  const [c, g] = canvas(256, 256);
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#6f86c0'); grd.addColorStop(.55, '#e8a888'); grd.addColorStop(.8, '#ffd8a0'); grd.addColorStop(1, '#c09080');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 30; i++) { const x = rnd() * 256, w = rr(10, 40), h = rr(20, 70); g.fillStyle = `rgba(${rr(110, 140)},${rr(95, 120)},${rr(130, 160)},.85)`; g.fillRect(x, 256 - h, w, h); }
  return tex(c);
}
// distant skyline silhouettes (transparent)
export function duskSkyline() {
  const W = 2048, H = 256, [c, g] = canvas(W, H);
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 110; i++) {
      const x = rnd() * W, w = rr(20, 90), h = layer ? rr(30, 140) : rr(60, 220);
      g.fillStyle = layer ? `rgb(${rr(130, 150)},${rr(110, 125)},${rr(140, 160)})` : `rgb(${rr(165, 185)},${rr(135, 150)},${rr(160, 175)})`;
      g.fillRect(x, H - h, w, h);
      if (layer) for (let k = 0; k < 10; k++) if (rnd() < .4) { g.fillStyle = `rgba(255,${rr(200, 235)},${rr(140, 180)},.9)`; g.fillRect(x + rnd() * w, H - h + rnd() * h, 2, 3); }
    }
  }
  return tex(c);
}
// road: 12 m wide (x) x 48 m (along z); two carriageways split by a median at the centre
export function roadTexture() {
  const W = 256, H = 1024, [c, g] = canvas(W, H), s = W / 12;
  const id = g.createImageData(W, H), d = id.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const n = fbm(x * .08, y * .08, 3) * 40 + rnd() * 18; const v = 58 + n; const i = (y * W + x) * 4; d[i] = v; d[i + 1] = v; d[i + 2] = v + 4; d[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  g.fillStyle = 'rgba(235,235,225,.85)';
  for (const xm of [.25, 11.75]) g.fillRect(xm * s - 1.5, 0, 3, H);
  g.fillStyle = 'rgba(240,240,230,.8)';
  for (const xm of [2.85, 9.15]) for (let y = 0; y < H; y += 64) g.fillRect(xm * s - 1.5, y, 3, 36);
  // tyre tracks
  g.fillStyle = 'rgba(30,30,32,.18)';
  for (const xm of [1.0, 2.0, 3.6, 4.6, 7.4, 8.4, 10.0, 11.0]) g.fillRect(xm * s - 4, 0, 8, H);
  return tex(c);
}
// building facade, 8 bays x 8 floors = 24 m x 24 m. returns { map, emissiveMap }
export function facadeTextures(base) {
  const S = 1024, [c, g] = canvas(S, S), [e, eg] = canvas(S, S), b = S / 8;
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  const id = g.getImageData(0, 0, S, S), d = id.data; // weathered plaster mottling
  for (let i = 0; i < d.length; i += 4) { const px = (i / 4) % S, py = Math.floor(i / 4 / S); const n = (fbm(px * .008, py * .008, 3) - .5) * 40 + (rnd() - .5) * 12; d[i] += n; d[i + 1] += n; d[i + 2] += n * .9; }
  g.putImageData(id, 0, 0);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, S, S);
  for (let fy = 0; fy < 8; fy++) {
    g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(0, fy * b + b - 12, S, 12); // floor slab band
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, fy * b + b - 15, S, 3);
    for (let fx = 0; fx < 8; fx++) {
      const x = fx * b + b * .22, y = fy * b + b * .28, w = b * .56, h = b * .44;
      for (let k = 0; k < 3; k++) { const sx = x + rnd() * w, sl = b * rr(.3, .75), sg = g.createLinearGradient(0, y + h, 0, y + h + sl); sg.addColorStop(0, 'rgba(38,34,28,.3)'); sg.addColorStop(1, 'rgba(38,34,28,0)'); g.fillStyle = sg; g.fillRect(sx, y + h + 4, rr(3, 9), sl); } // monsoon streaks
      g.fillStyle = 'rgba(0,0,0,.38)'; g.fillRect(x - 12, y - 12, w + 24, 12); // shade (chajja) shadow
      g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x - 12, y - 16, w + 24, 4);
      g.fillStyle = '#cbc5ba'; g.fillRect(x - 4, y - 4, w + 8, h + 8);
      const lit = rnd() < .14;
      if (lit) { const col = [255, rr(196, 214), rr(128, 158)]; g.fillStyle = `rgb(${col.join(',')})`; g.fillRect(x, y, w, h); eg.fillStyle = `rgb(${col.map(v => v * rr(.3, .6)).join(',')})`; eg.fillRect(x, y, w, h); }
      else {
        const gr = g.createLinearGradient(x, y, x + w * .3, y + h); gr.addColorStop(0, '#7d8ba0'); gr.addColorStop(.55, '#323a48'); gr.addColorStop(1, '#171b22'); g.fillStyle = gr; g.fillRect(x, y, w, h);
        if (rnd() < .45) { g.fillStyle = `rgba(${[[150, 60, 50], [210, 190, 150], [60, 80, 120], [120, 140, 90]][Math.floor(rnd() * 4)].join(',')},.45)`; g.fillRect(x + (rnd() < .5 ? 0 : w * .55), y, w * .45, h); } // curtains
      }
      g.fillStyle = 'rgba(30,30,30,.7)'; g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * .3, w, 3);
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x - 6, y + h + 4, w + 12, 5); // sill
      if (rnd() < .3) { g.fillStyle = 'rgba(55,55,55,.75)'; for (let k = 0; k < 7; k++) g.fillRect(x - 6, y + h * .4 + k * 7, w + 12, 2.5); } // grill
      if (rnd() < .14) { const ax = x + w + 10, ay = y + h * .45; g.fillStyle = '#e4e3dd'; g.fillRect(ax, ay, b * .17, b * .13); g.fillStyle = 'rgba(0,0,0,.35)'; for (let k = 0; k < 5; k++) g.fillRect(ax + 3, ay + 4 + k * 3.2, b * .17 - 6, 1.2); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(ax, ay + b * .13, b * .17, 3); } // AC unit
    }
  }
  return { map: tex(c), emissiveMap: tex(e) };
}
// shallow basin bowl seen from above
export function basinBowl() {
  const [c, g] = canvas(256, 256);
  const grd = g.createRadialGradient(128, 128, 4, 128, 128, 128);
  grd.addColorStop(0, '#6a6a6a'); grd.addColorStop(.05, '#9a9a98'); grd.addColorStop(.08, '#c8c8c4'); grd.addColorStop(.75, '#e6e6e2'); grd.addColorStop(.93, '#f4f4f1'); grd.addColorStop(1, '#ffffff');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  return tex(c);
}
