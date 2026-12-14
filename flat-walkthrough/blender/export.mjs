// node blender/export.mjs <shotIdx> <frame> <outdir>
import { serve } from '../serve.mjs'; import { chromium } from 'playwright'; import fs from 'node:fs';
const [shot, frame, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const srv = await serve(8160);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 320, height: 180 } });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto('http://localhost:8160/index.html?w=320&h=180'); await p.waitForFunction('window.ready', null, { timeout: 300000 });
const r = await p.evaluate(([s, f]) => flat.exportShot(+s, +f), [shot, frame]);
fs.writeFileSync(`${out}/scene.glb`, Buffer.from(r.glb, 'base64'));
delete r.glb; fs.writeFileSync(`${out}/scene.json`, JSON.stringify(r));
console.log('exported', fs.statSync(`${out}/scene.glb`).size, 'bytes,', r.lights.length, 'lights');
await b.close(); srv.close();
