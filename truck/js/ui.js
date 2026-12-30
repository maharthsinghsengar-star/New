// Title screen, HUD, dhaba menu and touch controls.
import { BIOMES, nextDhaba, dhabaNear } from './road.js';
import { TIMES, ORDER } from './sky.js';
const $ = id => document.getElementById(id), inr = n => '₹' + Math.round(n).toLocaleString('en-IN'), el = (t, x, a = {}) => { const e = document.createElement(t); if (x != null) e.textContent = x; for (const k in a) e.setAttribute(k, a[k]); return e; };
const MENU = [['chai', 'कड़क चाय', 'Strong chai, wakes you up'], ['thali', 'दाल मक्खनी थाली', 'Dal makhani thali, a full meal'], ['sleep', 'चारपाई पर नींद', 'Sleep on a charpai till sunrise'], ['fuel', 'डीज़ल', 'Fill the tank'], ['fix', 'राजू भैया', 'Raju Bhaiya repairs the truck'], ['wash', 'गाड़ी धुलाई', 'Wash off the dust and mud']];
const KEYS = [['W / Up', 'Accelerate'], ['S / Down', 'Brake, hold to reverse'], ['A D / Left Right', 'Steer, tap for small corrections'], ['Space', 'Handbrake'], ['H', 'Pressure horn'], ['E', 'Stop at a dhaba'], ['C or 1 to 8', 'Change camera'], ['Z', 'Look behind'], ['R', 'Radio station'], ['L', 'Headlights'], ['Q / X', 'Indicators'], ['T', 'Time of day'], ['M', 'Monsoon rain'], ['Backspace', 'Reset to the road'], ['G', 'Steering help on or off'], ['F', 'Full screen'], ['U', 'Hide the display'], ['N', 'Sound on or off'], ['P / Esc', 'Pause']];
export class UI {
  constructor(q) {
    this.touch = { turn: 0, held: false, gas: 0, brake: 0, horn: false }; $('quality').value = q; this.cache = {}; this.coarse = matchMedia('(pointer:coarse)').matches; this.layout(); addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
    BIOMES.forEach((b, i) => this.pick('regions', 'region', i, b.hi, b.name, i === 0)); ORDER.concat('monsoon').forEach(k => this.pick('times', 'time', k, TIMES[k].hi, TIMES[k].name, k === 'golden'));
    for (const [k, v] of KEYS) { const d = el('div'); d.append(el('dt', k), el('dd', v)); $('keys').append(d); }
    const help = v => () => { $('help').hidden = !v; if (v) $('closeh').focus(); }; $('helpb').onclick = $('helpb2').onclick = help(true); $('closeh').onclick = help(false);
  }
  pick(box, name, v, hi, en, on) { const l = el('label'), i = el('input', null, { type: 'radio', name, value: v, id: name + '-' + v }), s = el('span'); i.checked = on; s.append(el('b', hi, { lang: 'hi' }), el('small', en)); l.append(i, s); $(box).append(l); }
  layout() { // js/fit.js sizes the page; upright phones get it turned on its side
    const f = window.fitGame(); this.up = f.up; this.vw = f.w; this.vh = f.h; if (['load', 'menu'].includes(document.body.dataset.mode)) { const m = $('menu').getBoundingClientRect(), s = $('stage').getBoundingClientRect(); this.cover = Math.max(0, f.up ? m.bottom - s.top : m.right - s.left); }
  }
  async full() { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); await screen.orientation?.lock?.('landscape'); } } catch { } }
  progress(p) { const n = Math.round(p * 100); $('go').style.setProperty('--p', p); $('gotext').textContent = this.want ? `Starting, ${n}%` : `Loading ${n}%`; }
  fail(e) { document.body.classList.add('failed'); $('go').hidden = true; $('ltext').hidden = false; $('ltext').textContent = /webgl/i.test(e?.message || '') ? 'This browser could not start 3D graphics. Turn on hardware acceleration or try another browser.' : 'The game could not load. Check the connection and reload the page.'; }
  ready(sv) { document.body.dataset.mode = 'menu'; $('go').classList.remove('wait'); $('gotext').textContent = 'Start driving'; if (this.want) { this.want = false; this.go(); } $('best').textContent = sv.best ? `Longest haul ${(sv.best / 1000).toFixed(1)} km, wallet ${inr(sv.money || 0)}` : ''; }
  bind(g) {
    this.g = g; this.go = () => { const f = new FormData($('setup')); g.start(+f.get('region'), f.get('time')); }; $('setup').onsubmit = e => { e.preventDefault(); $('go').blur(); if (g.mode === 'load') { this.want = !this.want; g.sound.start(); return; } this.go(); };
    $('regions').onchange = $('times').onchange = () => { if (g.mode === 'load') return; const f = new FormData($('setup')); g.setTime(f.get('time')); }; $('assist').checked = g.assist; $('assist').onchange = e => g.setAssist(e.target.checked); $('quality').onchange = e => g.quality(e.target.value);
    for (const b of $('tools').children) b.onclick = () => { g.key(b.dataset.a); b.blur(); }; $('prompt').onclick = () => g.enterDhaba(); $('leave').onclick = () => g.leaveDhaba(); $('resume').onclick = () => g.pause(false); $('recover').onclick = () => { g.pause(false); g.recover(); }; $('quit').onclick = () => { g.save(); g.mode = 'menu'; g.snapCam = true; g.P.v = 0; g.last = performance.now(); this.show('menu'); this.ready({ best: g.S.best, money: g.S.money }); };
    const hold = (id, k, a, b) => { const e = $(id), up = () => { this.touch[k] = b; }; e.addEventListener('pointerdown', v => { v.preventDefault(); this.touch[k] = a; try { e.setPointerCapture(v.pointerId); } catch { } }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(t, up); e.addEventListener('contextmenu', v => v.preventDefault()); }; hold('gasb', 'gas', 1, 0); hold('brakeb', 'brake', 1, 0); hold('hornb', 'horn', true, false);
    // The wheel follows the finger one to one and keeps counting past a full circle: two whole turns each way to full lock.
    const w = $('wheel'), T = this.touch; let id = null, a0 = 0; const ang = e => { const b = w.getBoundingClientRect(); return Math.atan2(e.clientX - b.x - b.width / 2, -(e.clientY - b.y - b.height / 2)); };
    w.addEventListener('pointerdown', e => { e.preventDefault(); const b = w.getBoundingClientRect(), r = Math.hypot(e.clientX - b.x - b.width / 2, e.clientY - b.y - b.height / 2) / b.width; if (r < .15) { T.horn = true; T.hub = e.pointerId; } else { id = e.pointerId; a0 = ang(e); T.held = true; } try { w.setPointerCapture(e.pointerId); } catch { } });
    w.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const a = ang(e), d = a - a0; a0 = a; T.turn += Math.atan2(Math.sin(d), Math.cos(d)); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) w.addEventListener(t, e => { if (e.pointerId === id) { id = null; T.held = false; } if (e.pointerId === T.hub) { T.hub = null; T.horn = false; } }); w.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('pointermove', () => { $('hud').classList.add('show'); clearTimeout(this.ht); this.ht = setTimeout(() => $('hud').classList.remove('show'), 2200); });
  }
  show(m) { document.body.dataset.mode = m; if (m === 'menu') this.layout(); $('hud').hidden = m !== 'drive'; $('pausebox').hidden = m !== 'pause'; $('dhaba').hidden = m !== 'dhaba'; if (m === 'pause') { const S = this.g.S; $('stats').textContent = `This trip ${(S.dist / 1000).toFixed(1)} km, wallet ${inr(S.money)}`; $('resume').focus(); } }
  hide() { $('hud').classList.toggle('off'); }
  toast(hi, en) { const t = $('toast'); t.children[0].textContent = hi; t.children[1].textContent = en; t.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('on'), 2600); }
  pop(x) { const s = el('span', x); $('pops').append(s); setTimeout(() => s.remove(), 1600); }
  cam(n) { this.pop(n); }
  note(x) { $('dnote').textContent = x; }
  set(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } }
  working(hi, en) { $('dhaba').hidden = true; document.body.classList.add('fixing'); this.toast(hi, en); clearTimeout(this.tt); }
  dhaba(g, msg) { if (msg !== undefined) { $('dmsg').textContent = msg || (g.S.health < .6 ? 'Raju Bhaiya has already spotted the smoke. What will it be?' : 'Kaka already has the tawa hot. What will it be?'); this.note(''); } document.body.classList.remove('fixing'); this.show('dhaba'); $('toast').classList.remove('on'); const o = $('orders'); o.replaceChildren(...MENU.map(([id, hi, en]) => { const p = g.price(id), b = el('button', null, { id: 'order-' + id }), full = (id === 'fuel' || id === 'fix') && p < 10; b.append(el('b', hi, { lang: 'hi' }), el('em', full ? 'OK' : p ? inr(p) : 'Free'), el('span', en)); b.disabled = full; b.onclick = () => g.order(id); return b; })); $('dcash').textContent = inr(g.S.money); }
  wheel(a) { if (Math.abs(a - (this.wa ?? 9)) > .002) { this.wa = a; $('wheelimg').style.transform = `rotate(${a.toFixed(3)}rad)`; } }
  hud(g) {
    this.wheel(g.P.wa || 0); const P = g.P, S = g.S, D = nextDhaba(P.s - 40), km = Math.max(0, D.s - P.s) / 1000, b = BIOMES[g.lastB ?? 0]; this.set('speed', String(Math.round(Math.abs(P.v) * 3.6))); this.set('gear', P.rev ? 'R' : Math.abs(P.v) < .3 && P.thr < .1 ? 'N' : String(P.gear + 1)); this.set('km', km < .1 ? '0' : km.toFixed(1)); this.set('money', inr(S.money)); this.set('region', b.hi); this.set('region2', `${b.name}, ${(S.dist / 1000).toFixed(1)} km`);
    const j = S.job; if (j) { this.set('cargo', `${j.en}, ${Math.max(0, (j.s - P.s) / 1000).toFixed(1)} km`); this.set('cond', `${inr(j.pay)} at ${Math.round(j.cond * 100)}% condition`); } $('rev').firstElementChild.style.transform = `scaleX(${Math.min(1, P.rpm / 2700)})`;
    for (const m of $('gauges').children) { const v = S[m.dataset.k]; m.querySelector('i').style.transform = `scaleX(${v})`; m.classList.toggle('low', v < (m.dataset.k === 'health' ? .4 : .25)); } if ($('prompt').hidden === g.nearDhaba) $('prompt').hidden = !g.nearDhaba;
  }
}
