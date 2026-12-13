// node blender/export_anim.mjs <outdir> <shotIdx> [shotIdx...]  -> scene.glb (geometry at frame 0 of first shot) + anim_<name>.json
import { serve } from '../serve.mjs'; import { chromium } from 'playwright'; import fs from 'node:fs';
const [out, ...idx] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const srv = await serve(8161);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto('http://localhost:8161/index.html?w=320&h=180'); await p.waitForFunction('window.ready', null, { timeout: 300000 });
const r = await p.evaluate(s => flat.exportShot(+s, 0), idx[0]);
fs.writeFileSync(`${out}/scene.glb`, Buffer.from(r.glb, 'base64')); delete r.glb;
fs.writeFileSync(`${out}/scene.json`, JSON.stringify(r));
for (const i of idx) { const a = await p.evaluate(i => flat.exportAnim(+i), i); fs.writeFileSync(`${out}/anim_${a.name}.json`, JSON.stringify(a)); console.log('anim', a.name, a.frames); }
await b.close(); srv.close();
