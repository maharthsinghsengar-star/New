// Title screen, HUD, dhaba menu and touch controls.
import { BIOMES, nextDhaba, dhabaNear } from './road.js';
import { TIMES, ORDER } from './sky.js';
const $ = id => document.getElementById(id), inr = n => '₹' + Math.round(n).toLocaleString('en-IN'), el = (t, x, a = {}) => { const e = document.createElement(t); if (x != null) e.textContent = x; for (const k in a) e.setAttribute(k, a[k]); return e; };
const MENU = [['chai', 'कड़क चाय', 'Strong chai, wakes you up'], ['thali', 'दाल मक्खनी थाली', 'Dal makhani thali, a full meal'], ['sleep', 'चारपाई पर नींद', 'Sleep on a charpai till sunrise'], ['fuel', 'डीज़ल', 'Fill the tank'], ['fix', 'मिस्त्री', 'Repair the truck'], ['wash', 'गाड़ी धुलाई', 'Wash off the dust and mud']];
const KEYS = [['W / Up', 'Accelerate'], ['S / Down', 'Brake, hold to reverse'], ['A D / Left Right', 'Steer, tap for small corrections'], ['Space', 'Handbrake'], ['H', 'Pressure horn'], ['E', 'Stop at a dhaba'], ['C or 1 to 8', 'Change camera'], ['Z', 'Look behind'], ['R', 'Radio station'], ['L', 'Headlights'], ['Q / X', 'Indicators'], ['T', 'Time of day'], ['M', 'Monsoon rain'], ['Backspace', 'Reset to the road'], ['G', 'Steering help on or off'], ['F', 'Full screen'], ['U', 'Hide the display'], ['N', 'Sound on or off'], ['P / Esc', 'Pause']];
export class UI {
  constructor(q) {
    this.touch = { steer: 0, gas: 0, brake: 0, horn: false }; $('quality').value = q; this.cache = {}; this.layout(); if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch'); addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
    BIOMES.forEach((b, i) => this.pick('regions', 'region', i, b.hi, b.name, i === 0)); ORDER.concat('monsoon').forEach(k => this.pick('times', 'time', k, TIMES[k].hi, TIMES[k].name, k === 'golden'));
    for (const [k, v] of KEYS) { const d = el('div'); d.append(el('dt', k), el('dd', v)); $('keys').append(d); }
    const help = v => () => { $('help').hidden = !v; if (v) $('closeh').focus(); }; $('helpb').onclick = $('helpb2').onclick = help(true); $('closeh').onclick = help(false);
  }
  pick(box, name, v, hi, en, on) { const l = el('label'), i = el('input', null, { type: 'radio', name, value: v, id: name + '-' + v }), s = el('span'); i.checked = on; s.append(el('b', hi, { lang: 'hi' }), el('small', en)); l.append(i, s); $(box).append(l); }
  layout() { // one 16:9 picture, as large as the window allows; on an upright phone the controls sit below it
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight, tall = this.tall = W / H < 1, w = Math.floor(Math.min(W, H * 16 / 9)); this.vw = w; this.vh = Math.round(w * 9 / 16); const st = $('stage').style; st.width = this.vw + 'px'; st.height = this.vh + 'px'; document.body.classList.toggle('tall', tall); document.body.style.setProperty('--st', this.vh + 'px'); document.body.style.setProperty('--k', Math.max(.8, Math.min(1.5, w / 1180)).toFixed(3)); document.body.classList.toggle('small', w < 760 && !tall);
  }
  async full() { try { if (document.fullscreenElement) await document.exitFullscreen(); else { await document.documentElement.requestFullscreen(); await screen.orientation?.lock?.('landscape'); } } catch { } }
  progress(p, t) { $('lbar').style.width = (p * 100).toFixed(1) + '%'; $('ltext').textContent = `${t}, ${Math.round(p * 100)}%`; }
  fail(e) { $('ltext').textContent = /webgl/i.test(e?.message || '') ? 'This browser could not start 3D graphics. Turn on hardware acceleration or try another browser.' : 'The game could not load. Check the connection and reload the page.'; }
  ready(sv) { $('loading').hidden = true; $('setup').hidden = false; document.body.dataset.mode = 'menu'; $('best').textContent = sv.best ? `Longest haul ${(sv.best / 1000).toFixed(1)} km, wallet ${inr(sv.money || 0)}` : ''; }
  bind(g) {
    this.g = g; $('setup').onsubmit = e => { e.preventDefault(); const f = new FormData($('setup')); $('go').blur(); g.start(+f.get('region'), f.get('time')); };
    $('regions').onchange = $('times').onchange = () => { const f = new FormData($('setup')); g.setTime(f.get('time')); }; $('assist').checked = g.assist; $('assist').onchange = e => g.setAssist(e.target.checked); $('quality').onchange = e => g.quality(e.target.value);
    for (const b of $('tools').children) b.onclick = () => { g.key(b.dataset.a); b.blur(); }; $('prompt').onclick = () => g.enterDhaba(); $('leave').onclick = () => g.leaveDhaba(); $('resume').onclick = () => g.pause(false); $('recover').onclick = () => { g.pause(false); g.recover(); }; $('quit').onclick = () => { g.save(); g.mode = 'menu'; g.snapCam = true; g.P.v = 0; g.last = performance.now(); this.show('menu'); this.ready({ best: g.S.best, money: g.S.money }); };
    const hold = (id, k, a, b) => { const e = $(id), up = () => { this.touch[k] = b; }; e.addEventListener('pointerdown', v => { v.preventDefault(); this.touch[k] = a; try { e.setPointerCapture(v.pointerId); } catch { } }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(t, up); e.addEventListener('contextmenu', v => v.preventDefault()); }; hold('gasb', 'gas', 1, 0); hold('brakeb', 'brake', 1, 0); hold('hornb', 'horn', true, false);
    const w = $('wheel'); let id = null, a0 = 0, r = 0; const ang = e => { const b = w.getBoundingClientRect(); return Math.atan2(e.clientX - b.x - b.width / 2, -(e.clientY - b.y - b.height / 2)); }, set = v => { r = Math.max(-1.5, Math.min(1.5, v)); this.touch.steer = r / 1.5; w.firstElementChild.style.transform = `rotate(${r}rad)`; };
    w.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; a0 = ang(e); try { w.setPointerCapture(id); } catch { } }); w.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const a = ang(e); let d = a - a0; d = Math.atan2(Math.sin(d), Math.cos(d)); a0 = a; set(r + d * 1.1); }); for (const t of ['pointerup', 'pointercancel']) w.addEventListener(t, () => { id = null; const back = () => { if (id !== null) return; set(r * .7); if (Math.abs(r) > .01) requestAnimationFrame(back); else set(0); }; back(); });
    addEventListener('pointermove', () => { $('hud').classList.add('show'); clearTimeout(this.ht); this.ht = setTimeout(() => $('hud').classList.remove('show'), 2200); });
  }
  show(m) { document.body.dataset.mode = m; $('hud').hidden = m !== 'drive'; $('pausebox').hidden = m !== 'pause'; $('dhaba').hidden = m !== 'dhaba'; if (m === 'pause') { const S = this.g.S; $('stats').textContent = `This trip ${(S.dist / 1000).toFixed(1)} km, wallet ${inr(S.money)}`; $('resume').focus(); } }
  hide() { $('hud').classList.toggle('off'); }
  toast(hi, en) { const t = $('toast'); t.children[0].textContent = hi; t.children[1].textContent = en; t.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('on'), 2600); }
  pop(x) { const s = el('span', x); $('pops').append(s); setTimeout(() => s.remove(), 1600); }
  cam(n) { this.pop(n); }
  note(x) { $('dnote').textContent = x; }
  set(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } }
  dhaba(g, msg) { if (msg !== undefined) { $('dmsg').textContent = msg || 'Kaka already has the tawa hot. What will it be?'; this.note(''); } this.show('dhaba'); $('toast').classList.remove('on'); const o = $('orders'); o.replaceChildren(...MENU.map(([id, hi, en]) => { const p = g.price(id), b = el('button', null, { id: 'order-' + id }), full = (id === 'fuel' || id === 'fix') && p < 10; b.append(el('b', hi, { lang: 'hi' }), el('em', full ? 'OK' : p ? inr(p) : 'Free'), el('span', en)); b.disabled = full; b.onclick = () => g.order(id); return b; })); $('dcash').textContent = inr(g.S.money); }
  hud(g) {
    const P = g.P, S = g.S, D = nextDhaba(P.s - 40), km = Math.max(0, D.s - P.s) / 1000, b = BIOMES[g.lastB ?? 0]; this.set('speed', String(Math.round(Math.abs(P.v) * 3.6))); this.set('gear', P.rev ? 'R' : Math.abs(P.v) < .3 && P.thr < .1 ? 'N' : String(P.gear + 1)); this.set('km', km < .1 ? '0' : km.toFixed(1)); this.set('money', inr(S.money)); this.set('region', b.hi); this.set('region2', `${b.name}, ${(S.dist / 1000).toFixed(1)} km`);
    const j = S.job; if (j) { this.set('cargo', `${j.en}, ${Math.max(0, (j.s - P.s) / 1000).toFixed(1)} km`); this.set('cond', `${inr(j.pay)} at ${Math.round(j.cond * 100)}% condition`); } $('rev').firstElementChild.style.transform = `scaleX(${Math.min(1, P.rpm / 2700)})`;
    for (const m of $('gauges').children) { const v = S[m.dataset.k]; m.querySelector('i').style.transform = `scaleX(${v})`; m.classList.toggle('low', v < .25); } if ($('prompt').hidden === g.nearDhaba) $('prompt').hidden = !g.nearDhaba;
  }
}
