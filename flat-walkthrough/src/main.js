import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { buildWorld } from './scene.js';
import { SHOTS, FPS } from './shots.js';

const params = new URLSearchParams(location.search);
const W = Number(params.get('w') || 1920), Hh = Number(params.get('h') || 1080);
RectAreaLightUniformsLib.init();

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, Hh);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = .35;

const camera = new THREE.PerspectiveCamera(50, W / Hh, .03, 120);
const world = await buildWorld(scene, renderer);

// ---------- post
const rt = new THREE.WebGLRenderTarget(W, Hh, { type: THREE.HalfFloatType, samples: Number(params.get('msaa') ?? 4) });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(1); composer.setSize(W, Hh);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, W, Hh);
gtao.updateGtaoMaterial({ radius: .4, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 16, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
gtao.blendIntensity = .9;
if (params.get('ao') !== '0') composer.addPass(gtao);
const bokeh = new BokehPass(scene, camera, { focus: 1.0, aperture: .004, maxblur: .006 });
bokeh.enabled = false; composer.addPass(bokeh);
const bloom = new UnrealBloomPass(new THREE.Vector2(W, Hh), .32, .65, .95);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fade: { value: 1 }, res: { value: new THREE.Vector2(W, Hh) }, warmth: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, fade, warmth; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ p=fract(p*vec2(443.897,441.423)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
    void main(){
      vec2 d=vUv-.5; float r2=dot(d,d);
      vec2 off=d*0.0018;
      vec3 c=vec3(texture2D(tDiffuse,vUv-off).r, texture2D(tDiffuse,vUv).g, texture2D(tDiffuse,vUv+off).b);
      // gentle filmic grade: warm highlights, slightly cool shadows, soft S-curve
      float l=dot(c,vec3(.2126,.7152,.0722));
      vec3 warm=vec3(1.035,1.0,.94), cool=vec3(.97,1.0,1.04);
      c*=mix(mix(cool,vec3(1.),.5+.5*warmth), mix(vec3(1.),warm,warmth), smoothstep(.1,.8,l));
      c=mix(c, c*c*(3.-2.*c), .12);
      c=mix(vec3(l), c, 1.04);
      c+= .012*(1.-l); // lifted blacks
      c*=1.-.32*smoothstep(.12,.62,r2*1.5);
      float g=hash(vUv*res+fract(time*13.17)*vec2(91.7,37.3))-.5;
      c+=g*.028*(1.-.5*l);
      gl_FragColor=vec4(c*fade,1.);
    }`
});
composer.addPass(grade);

// ---------- output canvas with overlay text
const out = document.createElement('canvas'); out.width = W; out.height = Hh;
const og = out.getContext('2d');
const signImg = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'assets/sign.jpg'; });
// keep only the ink of the photographed sign (drop the wall texture)
const ink = document.createElement('canvas'); ink.width = signImg.width; ink.height = signImg.height;
{ const g = ink.getContext('2d'); g.drawImage(signImg, 0, 0); const d = g.getImageData(0, 0, ink.width, ink.height);
  for (let i = 0; i < d.data.length; i += 4) { const r = d.data[i], gg = d.data[i + 1], b = d.data[i + 2]; const l = (r * .3 + gg * .59 + b * .11) / 255; const sat = (Math.max(r, gg, b) - Math.min(r, gg, b)) / 255;
    const a = Math.min(1, Math.max(0, (.5 - l) / .16) + Math.max(0, (sat - .22) * 3));
    d.data[i + 3] = a * 255; }
  g.putImageData(d, 0, 0); }
await document.fonts.load('300 40px Inter'); await document.fonts.load('40px Caladea');

const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10);
const mixEase = (t, k = .65) => (1 - k) * t + k * ease(t);
const clamp01 = x => Math.max(0, Math.min(1, x));

function drawOverlay(shot, t) {
  const s = Hh / 1080;
  if (shot.title) {
    const a = clamp01((t - .8) / 1.2) * (1 - clamp01((t - 5.2) / 1.2));
    if (a > 0) {
      og.save(); og.globalAlpha = a; og.textAlign = 'center'; og.fillStyle = '#fbf6ea';
      og.shadowColor = 'rgba(0,0,0,.55)'; og.shadowBlur = 24 * s;
      og.font = `${86 * s}px Caladea`; og.letterSpacing = `${10 * s}px`; og.fillText('SUKOON STAY', W / 2, Hh * .44);
      og.font = `300 ${30 * s}px Inter`; og.letterSpacing = `${6 * s}px`; og.fillText('FEEL AT HOME', W / 2, Hh * .44 + 62 * s);
      og.fillRect(W / 2 - 60 * s, Hh * .44 + 92 * s, 120 * s, 1.5 * s);
      og.font = `300 ${22 * s}px Inter`; og.letterSpacing = `${3 * s}px`; og.fillText('Flat 303 · Regency Palace · Vijay Nagar, Indore', W / 2, Hh * .44 + 136 * s);
      og.restore();
    }
  }
  if (shot.label) {
    const a = clamp01((t - 1.4) / 1.0) * (1 - clamp01((t - (shot.dur - 2.4)) / 1.0));
    if (a > 0) {
      og.save(); og.globalAlpha = a * .95; og.fillStyle = '#fbf6ea'; og.shadowColor = 'rgba(0,0,0,.6)'; og.shadowBlur = 18 * s;
      const x = 110 * s, y = Hh - 120 * s;
      og.fillRect(x, y - 44 * s, 40 * s * ease(a), 1.5 * s);
      og.font = `300 ${20 * s}px Inter`; og.letterSpacing = `${5 * s}px`; og.fillText(shot.kicker || 'SUKOON STAY', x, y - 60 * s);
      og.font = `${48 * s}px Caladea`; og.letterSpacing = `${2 * s}px`; og.fillText(shot.label, x, y);
      og.restore();
    }
  }
}

function drawEndCard(t, dur) {
  const s = Hh / 1080;
  og.fillStyle = '#f4efe4'; og.fillRect(0, 0, W, Hh);
  const grd = og.createRadialGradient(W / 2, Hh / 2, 100 * s, W / 2, Hh / 2, W * .7); grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(1, 'rgba(120,100,70,.28)');
  const a = clamp01(t / 1.6), sc = 1 + .04 * mixEase(t / dur);
  const size = 760 * s * sc;
  og.save(); og.globalAlpha = a; og.beginPath(); og.arc(W / 2, Hh / 2, size * .485, 0, 7); og.clip();
  og.drawImage(ink, W / 2 - size / 2, Hh / 2 - size / 2, size, size);
  og.restore();
  og.fillStyle = grd; og.fillRect(0, 0, W, Hh);
  const f = clamp01((dur - t) / 1.2); og.fillStyle = `rgba(0,0,0,${1 - f})`; og.fillRect(0, 0, W, Hh);
  return out.toDataURL('image/jpeg', .95);
}

// ---------- shot director
let cur = null, simT = 0;
const tmpP = new THREE.Vector3(), tmpT = new THREE.Vector3();
function setupShot(i) {
  cur = SHOTS[i]; simT = 0;
  for (const [k, g] of Object.entries(world.sets)) g.visible = cur.sets.includes(k);
  scene.environmentIntensity = cur.env ?? .35;
  world.mats.floor.envMapIntensity = cur.floorEnv ?? 1; world.mats.floor.clearcoat = cur.floorEnv != null ? .12 : .35;
  renderer.toneMappingExposure = cur.exposure ?? 1.0;
  camera.near = cur.near ?? .03; camera.far = cur.far ?? 120; camera.updateProjectionMatrix();
  bokeh.enabled = !!cur.dof;
  grade.uniforms.warmth.value = cur.warmth ?? 1;
  cur._pos = new THREE.CatmullRomCurve3(cur.keys.map(k => new THREE.Vector3(...k.p)), false, 'centripetal');
  cur._tgt = new THREE.CatmullRomCurve3(cur.keys.map(k => new THREE.Vector3(...k.t)), false, 'centripetal');
  // reset bead sims by running settle frames
  return { frames: Math.round(cur.dur * FPS) };
}
function applyTime(t) {
  const u = cur.linear ? t / cur.dur : mixEase(t / cur.dur, cur.easeK ?? .7);
  cur._pos.getPoint(u, tmpP); cur._tgt.getPoint(u, tmpT);
  // steadicam float: tiny, low-frequency
  const h = cur.float ?? 1;
  tmpP.x += (Math.sin(t * .9) * .004 + Math.sin(t * 2.3 + 1) * .0015) * h;
  tmpP.y += (Math.sin(t * 1.3 + 2) * .003 + Math.sin(t * 3.1) * .001) * h;
  tmpT.x += Math.sin(t * .7 + 4) * .006 * h; tmpT.y += Math.sin(t * 1.1 + 3) * .004 * h;
  camera.position.copy(tmpP); camera.lookAt(tmpT);
  const f0 = cur.keys[0].fov ?? 50, f1 = cur.keys[cur.keys.length - 1].fov ?? f0;
  camera.fov = f0 + (f1 - f0) * u; camera.updateProjectionMatrix();
  if (cur.dof) { bokeh.uniforms.focus.value = camera.position.distanceTo(tmpT) * (cur.dof.focusMul ?? 1); bokeh.uniforms.aperture.value = cur.dof.aperture; bokeh.uniforms.maxblur.value = cur.dof.maxblur ?? .008; }
  // animation
  world.animated.fans.forEach((f, i) => { f.userData.rotor.rotation.y = -(t + (cur.timeOffset || 0)) * 2.4 - i * 1.3; });
  for (const f of world.animated.updaters) f(t);
  const [hl, hr] = world.animated.doors.entry;
  const open = cur.doorOpen ? ease((t - cur.doorOpen[0]) / (cur.doorOpen[1] - cur.doorOpen[0])) * 1.95 : (cur.doorsOpen ? 1.95 : 0);
  hl.rotation.y = -Math.PI / 2 - open; hr.rotation.y = -Math.PI / 2 + open;
  const fadeIn = cur.fadeIn ? clamp01(t / cur.fadeIn) : 1, fadeOut = cur.fadeOut ? clamp01((cur.dur - t) / cur.fadeOut) : 1;
  grade.uniforms.fade.value = ease(fadeIn) * ease(fadeOut);
  grade.uniforms.time.value = t;
}
function renderFrame(f) {
  const t = f / FPS;
  if (cur.endCard) return drawEndCard(t, cur.dur);
  applyTime(t);
  // beads: integrate physics in small steps up to t
  const dt = 1 / 120;
  while (simT < t) { simT += dt; for (const b of world.animated.beads) b.update(camera, simT, dt); }
  composer.render();
  og.drawImage(renderer.domElement, 0, 0);
  drawOverlay(cur, t);
  return out.toDataURL('image/jpeg', .95);
}
window.flat = { scene, world, setupShot, renderFrame, shots: SHOTS.map(s => ({ name: s.name, dur: s.dur })), FPS };
window.ready = true;

// ---------- export to Blender: set geometry (glTF) + camera + lights as JSON
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
const trackedList = () => [...world.animated.tracked, ...world.animated.doors.entry];
window.flat.exportShot = async (i, f) => {
  world.animated.fans.forEach((fa, k) => { fa.userData.rotor.name = `FANROTOR_${k}`; });
  world.animated.beads.forEach((b, j) => b.strands.forEach((st, k) => { st.m.name = `BEAD_${j}_${k}`; }));
  trackedList().forEach((o, k) => { o.name = `ANIM_${k}`; });
  setupShot(i); applyTime(f / FPS); camera.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const exp = new THREE.Scene();
  const lights = [], m = new THREE.Matrix4();
  for (const name of SHOTS[i].sets) {
    const g = world.sets[name];
    g.traverse(o => {
      if (o.isRectAreaLight) lights.push({ type: 'area', m: o.matrixWorld.elements.slice(), w: o.width, h: o.height, color: o.color.toArray(), intensity: o.intensity });
      else if (o.isPointLight && o.castShadow) lights.push({ type: 'point', m: o.matrixWorld.elements.slice(), color: o.color.toArray(), intensity: o.intensity });
      else if (o.isDirectionalLight) { const d = new THREE.Vector3().subVectors(o.target.getWorldPosition(new THREE.Vector3()), o.getWorldPosition(new THREE.Vector3())).normalize(); lights.push({ type: 'sun', dir: d.toArray(), color: o.color.toArray(), intensity: o.intensity }); }
      else if (o.isHemisphereLight) lights.push({ type: 'hemi', color: o.color.toArray(), ground: o.groundColor.toArray(), intensity: o.intensity });
      if (o.isReflector) o.userData.mirror = true;
    });
    exp.add(g.clone());
  }
  // strip lights from the export (handled via JSON) and tag mirror
  const kill = []; exp.traverse(o => { if (o.isLight) kill.push(o); });
  kill.forEach(o => o.parent.remove(o));
  // name materials so Blender can recognise them
  const named = new Map(Object.entries(world.mats).filter(([, v]) => v && v.isMaterial).map(([k, v]) => [v, k]));
  exp.traverse(o => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach(mt => { if (named.has(mt)) mt.name = named.get(mt);
      else if (mt.isMeshBasicMaterial) { const c = mt.color; const mx = Math.max(c.r, c.g, c.b); if (!mt.name.startsWith('GLOW')) mt.name = mt.map ? 'UNLITTEX' : `GLOW_${mx.toFixed(3)}_${(c.r / mx).toFixed(3)}_${(c.g / mx).toFixed(3)}_${(c.b / mx).toFixed(3)}`; } }); });
  exp.traverse(o => { if (o.isReflector) { o.name = 'MIRROR'; o.material = new THREE.MeshStandardMaterial({ name: 'MIRROR', color: 0xffffff, metalness: 1, roughness: 0 }); } });
  const glb = await new GLTFExporter().parseAsync(exp, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  const bytes = new Uint8Array(glb); let s = ''; for (let k = 0; k < bytes.length; k += 32768) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 32768));
  return { glb: btoa(s), lights, camera: { m: camera.matrixWorld.elements.slice(), fov: camera.fov, aspect: camera.aspect } };
};

// per-frame camera + fan data for Blender animation
window.flat.exportAnim = (i) => {
  const { frames } = setupShot(i); const cams = [];
  world.animated.fans.forEach((f, k) => { f.userData.rotor.name = `FANROTOR_${k}`; });
  const beads = [], objs = [];
  for (const b of world.animated.beads) for (const st of b.strands) { st.ax = st.az = st.vx = st.vz = 0; st.m.rotation.set(0, 0, 0); }
  simT = 0;
  for (let f = 0; f < frames; f++) {
    const t = f / FPS; applyTime(t); camera.updateMatrixWorld(true); cams.push(Object.assign({ m: camera.matrixWorld.elements.slice(), fov: camera.fov }, cur.dof ? { focus: camera.position.distanceTo(tmpT) } : {}));
    while (simT < t) { simT += 1 / 120; for (const b of world.animated.beads) b.update(camera, simT, 1 / 120); }
    beads.push(world.animated.beads.map(b => b.strands.map(st => [+st.az.toFixed(4), +st.ax.toFixed(4)])));
    if (SHOTS[i].sets.some(n => n === 'balcony' || n === 'lobby')) objs.push(trackedList().map(o => { o.updateMatrix(); return o.matrix.elements.map(v => +v.toFixed(4)); }));
  }
  return { name: SHOTS[i].name, frames, fps: FPS, cams, beads, objs, title: !!SHOTS[i].title, fadeIn: SHOTS[i].fadeIn || 0, fadeOut: SHOTS[i].fadeOut || 0, fanSpeed: 2.4, label: SHOTS[i].label || null, kicker: SHOTS[i].kicker || null, dur: SHOTS[i].dur };
};
