// Render all shots in parallel chunks: node render.mjs [workers] [w] [h]
import { serve } from './serve.mjs'; import { chromium } from 'playwright';
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [N = 4, w = 1920, h = 1080] = process.argv.slice(2).map(Number);
const OUT = process.env.OUT || 'out/parts'; fs.mkdirSync(OUT, { recursive: true });
const CHUNK = 90;
const srv = await serve(8140);
const url = `http://localhost:8140/index.html?w=${w}&h=${h}`;
const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function openPage(b) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('pageerror', e => console.log('[pageerror]', e.message));
  await p.goto(url); await p.waitForFunction('window.ready', null, { timeout: 300000 }); return p;
}
// build jobs
const b0 = await launch(); const p0 = await openPage(b0);
const shots = await p0.evaluate(() => flat.shots), FPS = await p0.evaluate(() => flat.FPS);
await b0.close();
const jobs = [];
shots.forEach((s, i) => {
  const frames = Math.round(s.dur * FPS);
  const single = s.name.includes('beads') || s.name.includes('end');
  for (let f0 = 0, k = 0; f0 < frames; f0 += single ? frames : CHUNK, k++) jobs.push({ i, f0, f1: Math.min(frames, f0 + (single ? frames : CHUNK)), file: `${OUT}/${s.name}_${String(k).padStart(2, '0')}.mp4` });
});
const todo = jobs.filter(j => !fs.existsSync(j.file));
console.log(`${jobs.length} chunks, ${todo.length} to render, ${todo.reduce((a, j) => a + j.f1 - j.f0, 0)} frames`);
fs.writeFileSync(`${OUT}/jobs.json`, JSON.stringify({ shots, FPS, jobs }, null, 1));
const t0 = Date.now(); let done = 0; const total = todo.reduce((a, j) => a + j.f1 - j.f0, 0);
async function worker(id) {
  const b = await launch(); const p = await openPage(b);
  while (todo.length) {
    const j = todo.shift();
    await p.evaluate(i => flat.setupShot(i), j.i);
    const tmp = j.file + '.tmp.mp4';
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p', '-r', String(FPS), tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = new Promise(r => ff.on('close', r));
    for (let f = j.f0; f < j.f1; f++) {
      const data = await p.evaluate(f => flat.renderFrame(f), f);
      const buf = Buffer.from(data.split(',')[1], 'base64');
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      done++;
      if (done % 30 === 0) { const el = (Date.now() - t0) / 1000; console.log(`[w${id}] ${done}/${total} frames, ${el.toFixed(0)}s elapsed, eta ${((total - done) * el / done / 60).toFixed(1)} min`); }
    }
    ff.stdin.end(); const code = await closed;
    if (code === 0) fs.renameSync(tmp, j.file); else console.log('ffmpeg failed', j.file);
    console.log(`[w${id}] done ${j.file}`);
  }
  await b.close();
}
await Promise.all(Array.from({ length: N }, (_, k) => worker(k)));
srv.close(); console.log('ALL DONE', ((Date.now() - t0) / 60000).toFixed(1), 'min');
