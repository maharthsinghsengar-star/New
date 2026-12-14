# Replace procedural three.js materials with CC0 photo-scanned PBR sets (Poly Haven) and
# swap procedural plants for scanned plant models.
import os, math, bpy
from mathutils import Vector, Matrix
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets')
PBR, MODELS = os.path.join(ROOT, 'pbr'), os.path.join(ROOT, 'models')
_imgs = {}
def img(set_, kind):
    k = (set_, kind)
    if k not in _imgs:
        im = bpy.data.images.load(os.path.join(PBR, set_, f'{kind}.jpg'), check_existing=True)
        if kind != 'diff': im.colorspace_settings.name = 'Non-Color'
        _imgs[k] = im
    return _imgs[k]

def bsdf(mat):
    return next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)

def apply(mat, set_, size, color=True, tint=None, rough=True, rough_range=None, nstr=1.0):
    nt = mat.node_tree; N, Lk = nt.nodes, nt.links; p = bsdf(mat)
    if p is None: return
    tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size,) * 3
    Lk.new(tc.outputs['Object'], mp.inputs['Vector'])
    def tex(kind):
        t = N.new('ShaderNodeTexImage'); t.image = img(set_, kind); t.projection = 'BOX'; t.projection_blend = .3
        Lk.new(mp.outputs['Vector'], t.inputs['Vector']); return t
    if color:
        d = tex('diff'); out = d.outputs['Color']
        if tint is not None:
            m = N.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs['Factor'].default_value = 1.0
            Lk.new(out, m.inputs[6]); m.inputs[7].default_value = (*tint, 1); out = m.outputs[2]
        Lk.new(out, p.inputs['Base Color'])
    if rough and os.path.exists(os.path.join(PBR, set_, 'rough.jpg')):
        r = tex('rough'); out = r.outputs['Color']
        if rough_range:
            mr = N.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = rough_range
            Lk.new(out, mr.inputs['Value']); out = mr.outputs['Result']
        Lk.new(out, p.inputs['Roughness'])
    nm = N.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nstr
    Lk.new(tex('nor').outputs['Color'], nm.inputs['Color']); Lk.new(nm.outputs['Normal'], p.inputs['Normal'])

RULES = [  # material-name prefix -> (set, size m, options)
    ('bathFloor', 'interior_tiles', 1.3, dict(tint=(.78, .6, .5), rough_range=(.3, .55))),
    ('floor', 'wood_floor', 1.7, dict(tint=(1.0, .58, .42), rough_range=(.25, .5))),
    ('wallWhite', 'plastered_wall_04', 3.2, dict(color=False, rough_range=(.75, .95), nstr=.35)),
    ('wall', 'plastered_wall_04', 3.2, dict(color=False, rough_range=(.75, .95), nstr=.35)),
    ('ceiling', 'plastered_wall_04', 3.2, dict(color=False, rough_range=(.8, .95), nstr=.2)),
    ('doorGloss', 'lacquered_cherry_wood', 1.0, dict(tint=(.45, .3, .25), rough_range=(.12, .3))),
    ('doorWood', 'lacquered_cherry_wood', 1.0, dict(tint=(.5, .35, .28), rough_range=(.3, .5))),
    ('kitchenTile', 'long_white_tiles', 1.27, dict(rough_range=(.05, .2))),
    ('granite', 'granite_tile', 1.2, dict(rough_range=(.15, .35))),
    ('brick', 'red_brick', 1.4, dict()),
    ('curtain', 'crepe_satin', .27, dict(color=False, nstr=.4)),
    ('tweed', 'rough_linen', .27, dict(color=False, nstr=.6)),
    ('floral', 'rough_linen', .27, dict(color=False, nstr=.5)),
    ('fabric', 'rough_linen', .27, dict(color=False, nstr=.5)),
    ('tuftLeather', 'brown_leather', .4, dict(color=False, rough=False, nstr=.35)),
    ('tuftBase', 'brown_leather', .4, dict(color=False, rough=False, nstr=.5)),
]
def materials():
    done = 0
    for mat in bpy.data.materials:
        if not mat.use_nodes: continue
        for pre, set_, size, opt in RULES:
            if mat.name.startswith(pre):
                # drop the bump added from the procedural colour map
                for n in list(mat.node_tree.nodes):
                    if n.type == 'BUMP': mat.node_tree.nodes.remove(n)
                apply(mat, set_, size, **opt); done += 1; break
    print('pbr materials', done)

PLANT_MODEL = {'banana': ('potted_plant_02', .95), 'monstera': ('potted_plant_04', .78)}  # model, target height (m)
MODEL_H = {'potted_plant_02': .84, 'potted_plant_04': .27, 'potted_plant_01': 1.35}
def plants():
    sc = bpy.context.scene
    for nm in [o.name for o in bpy.data.objects if o.name.startswith('PLANT_') and (o.parent is None or not o.parent.name.startswith('PLANT_'))]:
        ob = bpy.data.objects.get(nm)
        if ob is None: continue
        parts = ob.name.split('.')[0].split('_'); typ, h = parts[1], float(parts[2])
        loc = ob.matrix_world.translation.copy()
        kill = list(ob.children_recursive) + [ob]
        for c in kill: bpy.data.objects.remove(c, do_unlink=True)
        name, mul = PLANT_MODEL.get(typ, ('potted_plant_02', 1.0))
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name, f'{name}_1k.gltf'))
        new = [o for o in bpy.data.objects if o not in before]
        roots = [o for o in new if o.parent is None]
        piv = bpy.data.objects.new(f'model_{name}', None); sc.collection.objects.link(piv)
        for r in roots: r.parent = piv
        bpy.context.view_layer.update()
        zs = [(o.matrix_world @ Vector(c)).z for o in new if o.type == 'MESH' for c in o.bound_box]
        height = max(zs) - min(zs) if zs else 1
        s = mul / MODEL_H.get(name, height)
        piv.matrix_world = Matrix.Translation(loc) @ Matrix.Rotation(sum(map(ord, nm)) % 6, 4, 'Z') @ Matrix.Scale(s, 4)
        bpy.context.view_layer.update()
        zmin = min((o.matrix_world @ Vector(c)).z for o in new if o.type == 'MESH' for c in o.bound_box)
        piv.matrix_world = Matrix.Translation((0, 0, loc.z - zmin)) @ piv.matrix_world  # stand the pot on the floor
        print('plant', typ, '->', name, 'scale', round(s, 2))

TREE_MODEL = {'0': 'island_tree_02', '1': 'searsia_lucida'}
def trees():
    """Replace procedural street trees (TREE_<flowering>_<height>) with instanced scanned trees."""
    items = [o for o in bpy.data.objects if o.name.startswith('TREE_') and (o.parent is None or not o.parent.name.startswith('TREE_'))]
    if not items: return
    sc = bpy.context.scene
    protos = {}
    for kind, name in TREE_MODEL.items():
        path = os.path.join(MODELS, name, f'{name}_1k.gltf')
        if not os.path.exists(path): continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in new if o.type == 'MESH']
        bpy.context.view_layer.update()
        zs = [(o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box]
        # keep world-space mesh matrices relative to the model's base, then hide the prototype
        base = Matrix.Translation((0, 0, -min(zs)))
        protos[kind] = ([(o.data, base @ o.matrix_world.copy()) for o in meshes], max(zs) - min(zs))
        for o in new: o.hide_render = True; o.hide_viewport = True
    n = 0
    for ob in items:
        kind, h = ob.name.split('.')[0].split('_')[1:3]
        if kind not in protos: continue
        loc = ob.matrix_world.translation.copy()
        for c in list(ob.children_recursive) + [ob]: bpy.data.objects.remove(c, do_unlink=True)
        parts, height = protos[kind]
        s = float(h) * 1.15 / height
        M = Matrix.Translation(loc) @ Matrix.Rotation(n * 2.3, 4, 'Z') @ Matrix.Scale(s, 4)
        for data, mw in parts:
            inst = bpy.data.objects.new(f'tree{n}', data); sc.collection.objects.link(inst)
            inst.matrix_world = M @ mw
        n += 1
    print('trees replaced', n)
