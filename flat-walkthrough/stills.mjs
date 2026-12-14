// Render preview stills: node stills.mjs <outdir> [w] [h] [shotIdx,...] [fractions]
import { serve } from './serve.mjs'; import { chromium } from 'playwright'; import fs from 'node:fs';
const [out = 'stills', w = 960, h = 540, which = '', fr = '0,0.5,1'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const srv = await serve(Number(process.env.PORT||8125));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text().slice(0, 300)); });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto(`http://localhost:${process.env.PORT||8125}/index.html?w=${w}&h=${h}&${process.env.Q||''}`);
await p.waitForFunction('window.ready', null, { timeout: 180000 });
const shots = await p.evaluate(() => flat.shots);
const idx = which ? which.split(',').map(Number) : shots.map((_, i) => i);
for (const i of idx) {
  const { frames } = await p.evaluate(i => flat.setupShot(i), i);
  for (const f of fr.split(',').map(Number)) {
    const fi = Math.min(frames - 1, Math.round(f * (frames - 1)));
    const t0 = Date.now();
    const data = await p.evaluate(fi => flat.renderFrame(fi), fi);
    fs.writeFileSync(`${out}/${shots[i].name}_${String(fi).padStart(3, '0')}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
    console.log(shots[i].name, fi, Date.now() - t0, 'ms');
  }
}
await b.close(); srv.close();
