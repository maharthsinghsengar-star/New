// Join chunks per shot, then cross-dissolve shots into the final film.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const OUT = process.env.OUT || 'out/parts';
const { shots, FPS, jobs } = JSON.parse(fs.readFileSync(`${OUT}/jobs.json`));
const XF = 1.0, final = process.argv[2] || 'out/sukoon-stay-walkthrough.mp4';
const shotFiles = shots.map((s, i) => {
  const bl = `${OUT}/${s.name}.blender.mp4`;
  if (fs.existsSync(bl)) { const d = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', bl]).toString(); console.log('using Blender render for', s.name, d); return { f: bl, dur: d }; }
  const parts = jobs.filter(j => j.i === i).map(j => j.file);
  for (const p of parts) if (!fs.existsSync(p)) throw new Error('missing ' + p);
  const list = `${OUT}/${s.name}.txt`; fs.writeFileSync(list, parts.map(p => `file '${p.split('/').pop()}'`).join('\n'));
  const f = `${OUT}/${s.name}.shot.mp4`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', f]);
  return { f, dur: Math.round(s.dur * FPS) / FPS };
});
const args = ['-y', '-loglevel', 'error'];
shotFiles.forEach(s => args.push('-i', s.f));
let fc = '', prev = '[0:v]', acc = shotFiles[0].dur;
for (let i = 1; i < shotFiles.length; i++) {
  const off = (acc - XF).toFixed(3), lab = i === shotFiles.length - 1 ? '[vx]' : `[v${i}]`;
  fc += `${prev}[${i}:v]xfade=transition=fade:duration=${XF}:offset=${off}${lab};`;
  prev = lab; acc = acc - XF + shotFiles[i].dur;
}
fc += `[vx]format=yuv420p,setsar=1[v]`;
const music = process.env.MUSIC || 'out/music.wav';
const audio = [];
if (fs.existsSync(music)) {
  args.push('-i', music);
  fc += `;[${shotFiles.length}:a]atrim=0:${acc.toFixed(3)},afade=t=out:st=${(acc - 4).toFixed(3)}:d=4[a]`;
  audio.push('-map', '[a]', '-c:a', 'aac', '-b:a', '192k');
  console.log('adding music', music);
}
args.push('-filter_complex', fc, '-map', '[v]', ...audio, '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-movflags', '+faststart', final);
execFileSync('ffmpeg', args, { stdio: 'inherit' });
console.log('wrote', final, acc.toFixed(2) + 's');
