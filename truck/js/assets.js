import { THREE } from './util.js';

export const LAYERS = ['grass', 'laterite', 'cliff', 'sand', 'dry', 'pebble', 'snow', 'gravel', 'crack', 'asphalt', 'asphalt2', 'mud'];
export const L = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
const SKIES = ['sunrise', 'noon', 'late', 'dusk', 'rain', 'night'];
const MATS = ['planks', 'rust', 'corr', 'tiles', 'brick', 'plaster', 'plaster2', 'hessian', 'fabric', 'leather', 'thatch', 'bark', 'palm', 'denim'];
const TREES = ['jaca', 'jungle', 'acacia', 'fir'], PROPS = ['rockA', 'rockB', 'rockC', 'chair', 'pot', 'bench', 'table', 'lpg', 'sack', 'crate'];
const base = new URL('../assets/', import.meta.url).href;

export async function loadAssets(renderer, texSize, onProgress) {
  let done = 0, total = 0; const tick = p => { total++; return p.then(r => { done++; onProgress(done / total); return r; }); };
  const img = u => tick(new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not load ' + u)); i.src = base + u; }));
  const json = u => tick(fetch(base + u).then(r => { if (!r.ok) throw new Error('Could not load ' + u); return r.json(); }));
  const font = (f, u, w) => tick(new FontFace(f, `url(${base}fonts/${u})`, { weight: w }).load().then(x => document.fonts.add(x)));
  const tex = (i, srgb, rep = true) => { const t = new THREE.Texture(i); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const A = { mat: {}, sky: {}, veg: {}, prop: {} };
  const jobs = [];
  const U = { deva: 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF' };
  for (const [f, n, w] of [['Yatra One', 'yatra-one', '400'], ['Baloo 2', 'baloo-2', '500'], ['Baloo 2', 'baloo-2', '700'], ['Baloo 2', 'baloo-2', '800']])
    jobs.push(font(f, `${n}-latin-${w}-normal.woff2`, w), tick(new FontFace(f, `url(${base}fonts/${n}-devanagari-${w}-normal.woff2)`, { weight: w, unicodeRange: U.deva }).load().then(x => document.fonts.add(x))));
  const layerImgs = LAYERS.map(n => Promise.all(['a', 'n', 'h'].map(k => img(`terrain/${n}_${k}.jpg`))));
  for (const n of SKIES) jobs.push(img(`sky/${n}.jpg`).then(i => { const t = tex(i, false, false); t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; A.sky[n] = t; }));
  for (const n of MATS) jobs.push(Promise.all(['diff', 'nor', 'arm'].map(k => img(`mat/${n}_${k}.jpg`))).then(([d, m, r]) => { A.mat[n] = { map: tex(d, true), normalMap: tex(m), arm: tex(r) }; }));
  for (const n of TREES) jobs.push(Promise.all([img(`veg/${n}_atlas.webp`), img(`veg/${n}_bill.webp`), img(`veg/${n}_bark.jpg`), json(`veg/${n}.json`)]).then(([a, b, c, d]) => { A.veg[n] = { atlas: tex(a, true, false), bill: tex(b, true, false), bark: tex(c, true), data: d }; }));
  jobs.push(img('veg/plants.webp').then(i => { A.veg.plants = tex(i, true, false); }));
  jobs.push(json('veg/props.json').then(p => { A.propGeo = p; }));
  for (const n of PROPS) jobs.push(Promise.all([img(`veg/${n}_d.jpg`), img(`veg/${n}_n.jpg`)]).then(([d, m]) => { A.prop[n] = { map: tex(d, true), normalMap: tex(m) }; for (const k of ['map', 'normalMap']) A.prop[n][k].flipY = false, A.prop[n][k].needsUpdate = true; }));

  // Pack the ground layers into two texture arrays on the GPU: albedo + displacement, normal + roughness + AO
  const mk = () => { const r = new THREE.WebGLArrayRenderTarget(texSize, texSize, LAYERS.length, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); r.texture.wrapS = r.texture.wrapT = THREE.RepeatWrapping; r.texture.anisotropy = 8; return r; };
  const ta = mk(), tb = mk();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene();
  const pack = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { a: { value: null }, n: { value: null }, h: { value: null }, mode: { value: 0 } }, vertexShader: 'out vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'in vec2 u;out vec4 o;uniform sampler2D a,n,h;uniform int mode;void main(){vec3 H=texture(h,u).rgb;if(mode==0)o=vec4(sqrt(texture(a,u).rgb),H.r);else o=vec4(texture(n,u).rgb,H.g);}' });
  sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pack));
  jobs.push(...layerImgs.map((p, i) => p.then(([a, n, h]) => {
    const T = [tex(a, true), tex(n), tex(h)]; pack.uniforms.a.value = T[0]; pack.uniforms.n.value = T[1]; pack.uniforms.h.value = T[2];
    for (const [m, r] of [[0, ta], [1, tb]]) { pack.uniforms.mode.value = m; renderer.setRenderTarget(r, i); renderer.render(sc, cam); }
    renderer.setRenderTarget(null); T.forEach(t => t.dispose());
  })));
  await Promise.all(jobs); A.ta = ta.texture; A.tb = tb.texture; return A;
}

export function geoFrom(d, scale = 1) { // baked {p,n,u,i} -> BufferGeometry
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d.p.map(v => v * scale), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); g.setIndex(d.i); return g;
}

// ---------- shared uniforms and materials ----------
export const U = {
  time: { value: 0 }, wet: { value: 0 }, rain: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, amb: { value: new THREE.Color(.5, .55, .6) },
  tA: { value: null }, tB: { value: null }, tRefl: { value: null }, reflMat: { value: new THREE.Matrix4() }, reflOn: { value: 1 }, wind: { value: .5 }, cloud: { value: .5 }, dirt: { value: .35 }, dirtCol: { value: new THREE.Color(.36, .25, .16) }, night: { value: 0 },
};
export const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.5+vn(p*2.03+7.1)*.25+vn(p*4.1+3.7)*.125+vn(p*8.3)*.0625;}
`;
export function patch(m, fn, key) { m.onBeforeCompile = s => fn(s); m.customProgramCacheKey = () => key; return m; }

export function makeMaterials(A) {
  const M = {}, std = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), phys = o => new THREE.MeshPhysicalMaterial({ vertexColors: true, ...o });
  const pbr = (n, o = {}) => { const t = A.mat[n]; return std({ map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0, ...o }); };
  // Road grime settles low on painted panels and dulls the clear coat; rain washes gloss back in.
  M.grimy = (m, key, low = .4, high = 2.6) => patch(m, s => {
    Object.assign(s.uniforms, { uDirt: U.dirt, uDirtCol: U.dirtCol, uWet: U.wet });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;uniform float uDirt,uWet;uniform vec3 uDirtCol;float gDirt;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float n=fbm(vLoc.zy*vec2(3.,2.)+vLoc.x*2.7)+.45*vn(vLoc.zy*vec2(38.,5.)+vLoc.x*9.); float lo=1.-smoothstep(${low.toFixed(2)},${high.toFixed(2)},vLoc.y+(n-.5)*1.1);
        gDirt=clamp((lo*1.25+n*.28-.18)*uDirt*1.5,0.,.93); diffuseColor.rgb=mix(diffuseColor.rgb,uDirtCol*(.75+.5*n),gDirt); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.92,gDirt)*(1.-.45*uWet);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-gDirt;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=1.-gDirt*.9;\n#endif');
  }, 'grimy' + key + low + high);
  M.paint = M.grimy(phys({ roughness: .42, metalness: .1, clearcoat: 1, clearcoatRoughness: .07 }), 'p');
  M.steel = M.grimy(std({ roughness: .55, metalness: .75 }), 's');
  M.chassis = M.grimy(std({ roughness: .75, metalness: .35 }), 'c', .2, 1.9);
  M.chrome = M.grimy(std({ color: 0xffffff, roughness: .1, metalness: 1 }), 'ch', .2, 2.2);
  M.rubber = M.grimy(std({ roughness: .88 }), 'r', .1, 1.4);
  M.matte = std({ roughness: .85 }); M.plastic = std({ roughness: .5 }); M.cloth = std({ roughness: .95, side: THREE.DoubleSide });
  M.carpaint = phys({ roughness: .35, metalness: .25, clearcoat: 1, clearcoatRoughness: .05 }); M.gloss = phys({ roughness: .5, clearcoat: .8, clearcoatRoughness: .15 });
  M.glass = std({ color: 0x0b1216, roughness: .06, metalness: .2, envMapIntensity: 1.6 });
  M.clear = new THREE.MeshPhysicalMaterial({ color: 0xbfd6d2, roughness: .04, transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.3 });
  M.brass = std({ color: 0xffffff, roughness: .25, metalness: 1 });
  M.lampW = std({ color: 0xffffff, emissive: 0xfff0cc, emissiveIntensity: .4, roughness: .2 }); M.lampR = std({ color: 0xffffff, emissive: 0xff1808, emissiveIntensity: .35, roughness: .25 }); M.lampY = std({ color: 0xffffff, emissive: 0xff8a10, emissiveIntensity: .35, roughness: .25 });
  M.bulb = std({ color: 0xffffff, emissive: 0xffb060, emissiveIntensity: 1, vertexColors: true }); M.led = new THREE.MeshBasicMaterial({ vertexColors: true });
  for (const n of ['planks', 'rust', 'corr', 'tiles', 'brick', 'plaster', 'plaster2', 'hessian', 'fabric', 'leather', 'thatch', 'bark', 'palm', 'denim']) M[n] = pbr(n);
  M.fabric.side = M.hessian.side = M.denim.side = M.thatch.side = M.corr.side = THREE.DoubleSide; M.corr.metalness = .5; M.leather.roughness = .9;
  M.fabric.map = null; // use the weave normals, colour from vertices
  for (const n in A.prop) M['prop_' + n] = std({ map: A.prop[n].map, normalMap: A.prop[n].normalMap, roughness: n === 'pot' ? .3 : .8, metalness: n === 'pot' ? .9 : 0 });
  return M;
}
