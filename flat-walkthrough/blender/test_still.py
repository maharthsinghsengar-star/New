# python test_still.py <dir> <out.png> W H samples [outdoor]
import sys, os, time, math
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from mathutils import Vector
from setup_scene import setup
d, out, W, H, S = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])
outdoor = len(sys.argv) > 6
sc, cam, cd = setup(d, W, H, S, float(os.environ.get('EXPOSURE', '-0.6')))
if outdoor:
    cd.clip_end = 1200
    # golden-hour sun from three's (+x, +y, +z) = (60, 7, 52) -> blender (60, -52, 7)
    sd = bpy.data.lights.new('sun', 'SUN'); sd.energy = 4.0; sd.color = (1.0, .72, .48); sd.angle = math.radians(1.5)
    so = bpy.data.objects.new('sun', sd); sc.collection.objects.link(so)
    so.rotation_euler = Vector((60, -52, 7)).to_track_quat('Z', 'Y').to_euler()
    wn = sc.world.node_tree.nodes; wn['Background'].inputs['Color'].default_value = (.55, .62, .85, 1); wn['Background'].inputs['Strength'].default_value = 0.9
t0 = time.time(); sc.render.filepath = out; bpy.ops.render.render(write_still=True)
print('RENDER', round(time.time() - t0, 1), 's')
