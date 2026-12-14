# Shared Cycles scene setup for scenes exported from three.js
import json, math, time, os
import bpy
from mathutils import Matrix

C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # three (y-up) -> blender (z-up)
def m3(el):
    return Matrix([[el[c * 4 + r] for c in range(4)] for r in range(4)])

def setup(d, W, H, SAMPLES, exposure=-0.6):
    info = json.load(open(f'{d}/scene.json'))
    sc = bpy.context.scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    t0 = time.time()
    bpy.ops.import_scene.gltf(filepath=f'{d}/scene.glb')
    print('import', round(time.time() - t0, 1), 's')

    C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # three (y-up) -> blender (z-up)
    def m3(el):  # column-major 16 -> Matrix
        return Matrix([[el[c * 4 + r] for c in range(4)] for r in range(4)])

    # camera
    cam_data = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', cam_data); sc.collection.objects.link(cam)
    cam.matrix_world = C @ m3(info['camera']['m'])
    cam_data.sensor_fit = 'VERTICAL'; cam_data.angle_y = math.radians(info['camera']['fov'])
    cam_data.clip_start = 0.02; cam_data.clip_end = 2000
    sc.camera = cam

    # lights (three units are arbitrary: scale to plausible watts)
    AREA_K, POINT_K = 0.8, 22.0
    for i, L in enumerate(info['lights']):
        col = L['color']
        if L['type'] == 'hemi':
            continue  # sky light comes from the emissive sky dome
        if L['type'] == 'sun':
            from mathutils import Vector
            ld = bpy.data.lights.new(f'sun{i}', 'SUN'); ld.energy = L['intensity'] * 0.9; ld.angle = math.radians(1.2); ld.color = col
            ob = bpy.data.objects.new(ld.name, ld); sc.collection.objects.link(ob)
            d = (C.to_3x3() @ Vector(L['dir'])).normalized()
            ob.rotation_euler = (-d).to_track_quat('Z', 'Y').to_euler(); continue
        if L['type'] == 'area':
            ld = bpy.data.lights.new(f'area{i}', 'AREA'); ld.shape = 'RECTANGLE'
            ld.size, ld.size_y = L['w'], L['h']
            ld.energy = L['intensity'] * L['w'] * L['h'] * AREA_K * 100
            ld.spread = math.radians(150)
        else:
            ld = bpy.data.lights.new(f'pt{i}', 'POINT'); ld.energy = L['intensity'] * POINT_K; ld.shadow_soft_size = 0.05
        ld.color = col
        ob = bpy.data.objects.new(ld.name, ld); sc.collection.objects.link(ob)
        ob.matrix_world = C @ m3(L['m'])

    # materials
    def principled(mat):
        return next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
    for mat in bpy.data.materials:
        if not mat.use_nodes: continue
        nt = mat.node_tree; nodes, links = nt.nodes, nt.links
        name = mat.name
        if name.startswith('GLOW_'):
            _, mx, r, g, b = name.split('_')[:5]
            for n in list(nodes): nodes.remove(n)
            o = nodes.new('ShaderNodeOutputMaterial'); e = nodes.new('ShaderNodeEmission')
            e.inputs['Color'].default_value = (float(r), float(g), float(b), 1)
            e.inputs['Strength'].default_value = float(mx) * 6.0
            links.new(e.outputs[0], o.inputs[0]); continue
        if name.startswith('UNLITTEX'):  # unlit textured surfaces (sky dome, skyline, signs): emissive
            p = principled(mat)
            if p and p.inputs['Base Color'].is_linked:
                src = p.inputs['Base Color'].links[0].from_socket
                alpha = p.inputs['Alpha'].links[0].from_socket if p.inputs['Alpha'].is_linked else None
                out = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
                e = nodes.new('ShaderNodeEmission'); links.new(src, e.inputs['Color']); e.inputs['Strength'].default_value = 1.0
                if alpha is not None:
                    tr = nodes.new('ShaderNodeBsdfTransparent'); mx = nodes.new('ShaderNodeMixShader')
                    links.new(alpha, mx.inputs[0]); links.new(tr.outputs[0], mx.inputs[1]); links.new(e.outputs[0], mx.inputs[2]); links.new(mx.outputs[0], out.inputs['Surface'])
                else:
                    links.new(e.outputs[0], out.inputs['Surface'])
            continue
        if name.startswith('MIRROR'):
            p = principled(mat)
            if p: p.inputs['Metallic'].default_value = 1; p.inputs['Roughness'].default_value = 0.0; p.inputs['Base Color'].default_value = (.92, .92, .92, 1)
            continue
        p = principled(mat)
        if not p: continue
        # bump from the colour texture for surfaces that had bump maps in three.js
        img = None
        if p.inputs['Base Color'].is_linked:
            src = p.inputs['Base Color'].links[0].from_node
            if src.type == 'TEX_IMAGE': img = src
        strengths = {'floor': .12, 'slat': .25, 'brick': .3, 'tuft': .4, 'rib': .25, 'curtain': .15}
        key = next((k for k in strengths if name.startswith(k)), None)
        if img is not None and key:
            bump = nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = strengths[key]; bump.inputs['Distance'].default_value = .004
            links.new(img.outputs['Color'], bump.inputs['Height']); links.new(bump.outputs['Normal'], p.inputs['Normal'])
        if name.startswith('wall') or name.startswith('ceiling'):  # plaster
            tc = nodes.new('ShaderNodeTexCoord'); nz = nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 60; nz.inputs['Detail'].default_value = 8
            bump = nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .08; bump.inputs['Distance'].default_value = .002
            links.new(tc.outputs['Object'], nz.inputs['Vector']); links.new(nz.outputs['Fac'], bump.inputs['Height']); links.new(bump.outputs['Normal'], p.inputs['Normal'])
        if name.startswith('leaf'):
            p.inputs['Subsurface Weight'].default_value = .15

    if os.environ.get('PBR', '1') == '1':
        import pbr; pbr.materials(); pbr.plants(); pbr.trees()
    # world: faint warm fill (the flat is enclosed; most light comes from lamps/windows)
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True
    wd.node_tree.nodes['Background'].inputs['Color'].default_value = (.02, .02, .025, 1)

    sc.render.engine = 'CYCLES'
    cy = sc.cycles
    cy.device = 'CPU'; cy.samples = SAMPLES; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .03
    cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    try: cy.denoising_prefilter = 'ACCURATE'; cy.denoising_quality = 'HIGH'
    except Exception: pass
    cy.max_bounces = 6; cy.diffuse_bounces = 3; cy.glossy_bounces = 3; cy.transmission_bounces = 6; cy.transparent_max_bounces = 12
    cy.sample_clamp_indirect = 6; cy.use_light_tree = True; cy.caustics_reflective = False; cy.caustics_refractive = False
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = exposure
    sc.render.image_settings.file_format = 'PNG'
    return sc, cam, cam_data
