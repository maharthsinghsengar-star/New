# Grade + title overlay for Blender frames, then encode.
# python3 post.py <framesdir> <anim.json> <out.mp4> [render_fps]
import sys, json, glob, os, math, random, subprocess
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
fdir, ajson, out = sys.argv[1:4]
anim = json.load(open(ajson)); FPS = anim['fps']
rfps = int(sys.argv[4]) if len(sys.argv) > 4 else FPS
W, H = 1920, 1080
serif = ImageFont.truetype(os.popen("fc-match -f '%{file}' Caladea").read(), 48)
sans = ImageFont.truetype(os.popen("fc-match -f '%{file}' 'Inter:light'").read(), 20)
yy, xx = np.mgrid[0:H, 0:W]; r2 = ((xx / W - .5) ** 2 + (yy / H - .5) ** 2) * 1.5
vign = 1 - .32 * np.clip((r2 - .12) / .5, 0, 1) ** 2 * (3 - 2 * np.clip((r2 - .12) / .5, 0, 1))
clamp = lambda v: max(0., min(1., v))
ease = lambda t: (lambda x: x * x * x * (x * (x * 6 - 15) + 10))(clamp(t))
frames = sorted(glob.glob(f'{fdir}/f*.png'))
ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(rfps), '-c:v', 'png', '-i', '-'] +
                      (['-vf', f'minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1'] if rfps != FPS else []) +
                      ['-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p', '-r', str(FPS), out], stdin=subprocess.PIPE)
rng = np.random.default_rng(7)
for path in frames:
    f = int(os.path.basename(path)[1:5]); t = f / FPS
    im = Image.open(path).convert('RGB')
    if im.size != (W, H): im = im.resize((W, H), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    a *= vign[..., None]
    l = a @ np.array([.2126, .7152, .0722], np.float32)
    a += ((rng.random((H, W), np.float32) - .5) * .028 * (1 - .5 * l))[..., None]
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    if anim.get('label'):
        al = clamp((t - 1.4) / 1.0) * (1 - clamp((t - (anim['dur'] - 2.4)) / 1.0))
        if al > 0:
            ov = Image.new('RGBA', (W, H), (0, 0, 0, 0)); dr = ImageDraw.Draw(ov)
            x, y = 110, H - 120
            kick = ' '.join(list(anim.get('kicker') or 'SUKOON STAY'))
            sh = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ds = ImageDraw.Draw(sh)
            for d_, col in ((ds, (0, 0, 0, int(150 * al))), (dr, (251, 246, 234, int(242 * al)))):
                d_.text((x, y - 60 - 20), kick, font=sans, fill=col)
                d_.rectangle((x, y - 44, x + 40 * ease(al), y - 42.5), fill=col)
                d_.text((x, y - 48), anim['label'], font=serif, fill=col)
            sh = sh.filter(ImageFilter.GaussianBlur(9))
            im = Image.alpha_composite(Image.alpha_composite(im.convert('RGBA'), sh), ov).convert('RGB')
    if anim.get('title'):
        al = clamp((t - .8) / 1.2) * (1 - clamp((t - 5.2) / 1.2))
        if al > 0:
            big = ImageFont.truetype(os.popen("fc-match -f '%{file}' Caladea").read(), 86)
            mid = ImageFont.truetype(os.popen("fc-match -f '%{file}' 'Inter:light'").read(), 30)
            small = ImageFont.truetype(os.popen("fc-match -f '%{file}' 'Inter:light'").read(), 22)
            ov = Image.new('RGBA', (W, H), (0, 0, 0, 0)); dr = ImageDraw.Draw(ov)
            sh = Image.new('RGBA', (W, H), (0, 0, 0, 0)); ds = ImageDraw.Draw(sh)
            cy = H * .44
            for d_, col in ((ds, (0, 0, 0, int(140 * al))), (dr, (251, 246, 234, int(250 * al)))):
                d_.text((W / 2, cy), ' '.join('SUKOON') + '   ' + ' '.join('STAY'), font=big, fill=col, anchor='ms')
                d_.text((W / 2, cy + 62), '  '.join('FEEL AT HOME'.split(' ')).replace('', ' ').strip(), font=mid, fill=col, anchor='ms')
                d_.rectangle((W / 2 - 60, cy + 92, W / 2 + 60, cy + 93.5), fill=col)
                d_.text((W / 2, cy + 136), 'Flat 303 \u00b7 Regency Palace \u00b7 Vijay Nagar, Indore', font=small, fill=col, anchor='ms')
            sh = sh.filter(ImageFilter.GaussianBlur(14))
            im = Image.alpha_composite(Image.alpha_composite(im.convert('RGBA'), sh), ov).convert('RGB')
    fi = ease(t / anim['fadeIn']) if anim.get('fadeIn') else 1.0
    fo = ease((anim['dur'] - t) / anim['fadeOut']) if anim.get('fadeOut') else 1.0
    if fi * fo < 1: im = Image.fromarray((np.asarray(im).astype(np.float32) * fi * fo).astype(np.uint8))
    buf = __import__('io').BytesIO(); im.save(buf, 'PNG', compress_level=1); ff.stdin.write(buf.getvalue())
ff.stdin.close(); ff.wait(); print('wrote', out, len(frames), 'frames')
