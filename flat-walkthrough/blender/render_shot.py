# Render an animated shot exported by export_anim.mjs with Cycles.
# python render_shot.py <dir> <shot name> <outdir> <W> <H> <samples> [first last step]
import sys, os, math, json, time
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from mathutils import Matrix
from setup_scene import setup, C, m3

d, name, out, W, H, S = sys.argv[1], sys.argv[2], sys.argv[3], *map(int, sys.argv[4:7])
anim = json.load(open(f'{d}/anim_{name}.json'))
first = int(sys.argv[7]) if len(sys.argv) > 7 else 0
last = int(sys.argv[8]) if len(sys.argv) > 8 else anim['frames'] - 1
step = int(sys.argv[9]) if len(sys.argv) > 9 else 1
os.makedirs(out, exist_ok=True)

sc, cam, cam_data = setup(d, W, H, S, float(os.environ.get('EXPOSURE', {'11_bathroom': '-1.3'}.get(name, '-0.6'))))
fps = anim['fps']
# fan rotors: three rotates about its local Y, which the glTF import maps to local Z
rotors = []
for ob in bpy.data.objects:
    if ob.name.startswith('FANROTOR_'):
        k = int(ob.name.split('_')[1].split('.')[0])
        rotors.append((ob, k, ob.matrix_basis.copy()))
print('rotors', len(rotors))
beads = []
for ob in bpy.data.objects:
    if ob.name.startswith('BEAD_'):
        j, k = map(int, ob.name.split('.')[0].split('_')[1:3])
        beads.append((ob, j, k, ob.matrix_basis.copy()))
print('bead strands', len(beads))
tracked = {}
for ob in bpy.data.objects:
    if ob.name.startswith('ANIM_'):
        tracked[int(ob.name.split('.')[0].split('_')[1])] = ob
Ci = C.inverted()
print('tracked objects', len(tracked))

for f in range(first, last + 1, step):
    path = f'{out}/f{f:04d}.png'
    if os.path.exists(path): continue
    c = anim['cams'][f]
    cam.matrix_world = C @ m3(c['m']); cam_data.angle_y = math.radians(c['fov'])
    if 'focus' in c: cam_data.dof.use_dof = True; cam_data.dof.focus_distance = c['focus']; cam_data.dof.aperture_fstop = 2.0
    t = f / fps
    for ob, k, base in rotors:
        # rotation in three: -(t)*speed - k*1.3 ; base was exported at t=0 of the first exported shot
        delta = -t * anim['fanSpeed']
        ob.matrix_basis = base @ Matrix.Rotation(delta, 4, 'Z')
    if tracked and anim.get('objs'):
        for k, el in enumerate(anim['objs'][f]):
            ob = tracked.get(k)
            if ob is not None: ob.matrix_basis = C @ m3(el) @ Ci
    if beads and anim.get('beads'):
        bf = anim['beads'][f]
        for ob, j, k, base in beads:
            az, ax = bf[j][k]
            # three: Euler XYZ (az, 0, ax); glTF import maps three X->X, Z->-Y
            ob.matrix_basis = base @ Matrix.Rotation(az, 4, 'X') @ Matrix.Rotation(-ax, 4, 'Y')
    sc.render.filepath = path + '.tmp.png'
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    os.replace(path + '.tmp.png', path)
    print(f'FRAME {f} {time.time() - t0:.1f}s', flush=True)
