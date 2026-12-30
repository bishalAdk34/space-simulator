# Turns the downloaded "Alien-Animal" into the beasts that come with the invaders: one light mesh, one texture, and a table of poses that the graphics card reads.
#   blender -b --factory-startup -P scripts/beast.py -- folder-with-Alien-Animal_1_5_Baked.gltf-and-.bin public/crew/beast.glb
# With `Alien-Animal-Base-Color.jpg` and `Alien-Animal_eye.jpg` beside them its colours are used. Without them a skin is made up to go with the other invaders.
import json
import os
import shutil
import struct
import sys
import tempfile
import bpy
import numpy as np
from mathutils import Matrix

folder, to = sys.argv[-2:]
NAME = 'Alien-Animal_1_5_Baked'
SCALE, TRIANGLES, SIZE = 0.085, 5000, 1024  # metres to a unit of the file: about 1.7 m tall and 3.3 m long
# Name in the game: name in the file, seconds from and to, rows a second. A loop ends on the moment it starts with.
CLIPS = {'run': ('01_Run-Cycle', 0, None, 30), 'aim': ('01_Idle_Aggressive', 0, None, 3), 'bite': ('01_Attack_Bite_B', 0, 1.35, 15), 'air': ('01_Run-Cycle', 0.1, 0.14, 30), 'death': ('01_Die_2', 0, 0.8, 15)}  # it gets up again later in the file
ROUND, AIMS = 5.8, 0.06  # metres the ground passes in one round of the run, as printed below, and rounds of the angry waiting a second

# Blender gets the shape and the movements only: pictures may be missing, and are put on by hand.
desk = tempfile.mkdtemp()
file = json.load(open(f'{folder}/{NAME}.gltf', encoding='utf-8'))
for k in ('images', 'textures', 'samplers', 'extensionsUsed'):
    file.pop(k, None)
file['materials'] = [{'name': n} for n in ('hide', 'eye', 'spit')]
json.dump(file, open(f'{desk}/{NAME}.gltf', 'w', encoding='utf-8'))
shutil.copy(f'{folder}/{NAME}.bin', desk)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'{desk}/{NAME}.gltf')
scene = bpy.context.scene
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups)
print('READ', [(o.name, o.type) for o in bpy.data.objects], [a.name for a in bpy.data.actions], scene.render.fps)
rig.data.pose_position = 'REST'
bpy.context.view_layer.objects.active = body
for o in bpy.data.objects:
    o.select_set(o is body)
# The threads of spit are see-through, which nothing on the ground can be.
spit = next(i for i, m in enumerate(body.data.materials) if m.name.startswith('spit'))
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='DESELECT')
body.active_material_index = spit
bpy.ops.object.material_slot_select()
bpy.ops.mesh.delete(type='FACE')
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.update()

# Eyes get a corner of the picture of their own, so that they do not lie on top of the hide.
CORNER = 0.06
eye = next(i for i, m in enumerate(body.data.materials) if m.name.startswith('eye'))
sheet = body.data.uv_layers.new(name='sheet')
first = body.data.uv_layers[0]
for p in body.data.polygons:
    for li in p.loop_indices:
        u, v = first.data[li].uv
        u, v = u % 1.0 if not 0 <= u <= 1 else u, v % 1.0 if not 0 <= v <= 1 else v
        sheet.data[li].uv = (u * CORNER, 1 - CORNER + v * CORNER) if p.material_index == eye else (CORNER + u * (1 - CORNER), v * (1 - CORNER))
body.data.uv_layers.active = sheet
sheet.active_render = True

skin = bpy.data.images.new('skin', SIZE, SIZE)
pictures = {'hide': 'Alien-Animal-Base-Color.jpg', 'eye': 'Alien-Animal_eye.jpg'}
own = all(os.path.exists(f'{folder}/{p}') for p in pictures.values())
for m in body.data.materials:
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    link = t.links.new

    def new(kind, **set_):
        n = t.nodes.new(kind)
        for a, v in set_.items():
            n.inputs[a].default_value = v
        return n

    def ramp(v, low, high, a=0, b=1):
        n = new('ShaderNodeMapRange')
        for key, x in {'From Min': low, 'From Max': high, 'To Min': a, 'To Max': b}.items():
            n.inputs[key].default_value = x
        link(v, n.inputs['Value'])
        return n.outputs['Result']

    def mix(k, a, b):
        n = new('ShaderNodeMix')
        n.data_type = 'RGBA'
        link(k, n.inputs['Factor'])
        for i, v in ((6, a), (7, b)):
            if isinstance(v, tuple):
                n.inputs[i].default_value = (*v, 1)
            else:
                link(v, n.inputs[i])
        return n.outputs[2]
    glow, out, target = new('ShaderNodeEmission'), new('ShaderNodeOutputMaterial'), new('ShaderNodeTexImage')
    link(glow.outputs[0], out.inputs[0])
    kind = m.name.split('.')[0]
    if kind == 'spit':
        pass
    elif own:
        i, u = new('ShaderNodeTexImage'), new('ShaderNodeUVMap')
        u.uv_map = first.name
        i.image = bpy.data.images.load(f'{folder}/{pictures[kind]}')
        link(u.outputs[0], i.inputs[0])
        link(i.outputs[0], glow.inputs[0])
    elif kind == 'eye':
        glow.inputs[0].default_value = (1.0, 0.05, 0.01, 1)
    else:
        at = new('ShaderNodeNewGeometry')

        def noise(scale):
            n = new('ShaderNodeTexNoise', Scale=scale, Detail=7)
            link(at.outputs['Position'], n.inputs['Vector'])
            return n.outputs[0]
        ao = new('ShaderNodeAmbientOcclusion', Distance=1.6)
        where, up = new('ShaderNodeSeparateXYZ'), new('ShaderNodeSeparateXYZ')
        link(at.outputs['Position'], where.inputs[0])
        link(at.outputs['Normal'], up.inputs[0])
        hide = mix(ramp(noise(0.35), 0.38, 0.62), (0.016, 0.012, 0.016), (0.060, 0.026, 0.026))
        hide = mix(ramp(up.outputs[2], 0.2, -0.8, 0, 0.7), hide, (0.13, 0.060, 0.050))  # paler underneath
        hide = mix(ramp(noise(2.6), 0.55, 0.72, 0, 0.6), hide, (0.008, 0.007, 0.010))
        hide = mix(ramp(at.outputs['Pointiness'], 0.52, 0.62, 0, 0.6), hide, (0.27, 0.22, 0.17))  # worn to the bone along the ridges
        hide = mix(ramp(ao.outputs['AO'], 0.15, 0.9), (0.012, 0.007, 0.008), hide)
        link(hide, glow.inputs[0])
    target.image = skin
    t.nodes.active = target
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
bpy.ops.object.bake(type='EMIT', margin=6)
shot = os.path.join(desk, 'skin.jpg')
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 88
scene.view_settings.view_transform = 'Standard'
skin.save_render(shot)

# Fewer triangles, then one vertex for each place and each point of the picture. Seams double the vertices in the file, and would tear open.
body.data.uv_layers.remove(body.data.uv_layers[0])
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0005)
bpy.ops.object.mode_set(mode='OBJECT')
cut = body.modifiers.new('cut', 'DECIMATE')
cut.ratio = TRIANGLES / sum(len(p.vertices) - 2 for p in body.data.polygons)
bpy.ops.object.modifier_move_to_index(modifier='cut', index=0)
bpy.ops.object.modifier_apply(modifier='cut')
d = body.data
d.shade_smooth()
d.calc_loop_triangles()
world = np.array(body.matrix_world)
place = np.array([v.co for v in d.vertices]) @ world[:3, :3].T + world[:3, 3]
# From z up, facing -y, to y up, facing -z like everyone else on the ground.
turn = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) @ Matrix.Scale(SCALE, 4)
T = np.array(turn)
used = {g.group for v in d.vertices for g in v.groups if g.weight > 0.001}
bones = [b.name for b in rig.data.bones if b.name in body.vertex_groups and body.vertex_groups[b.name].index in used]
number = {body.vertex_groups[b].index: i for i, b in enumerate(bones)}
uv, seen, index = d.uv_layers[0].data, {}, []
for t in d.loop_triangles:
    for li in t.loops:
        key = (d.loops[li].vertex_index, round(uv[li].uv.x, 5), round(uv[li].uv.y, 5))
        index.append(seen.setdefault(key, len(seen)))
which = np.array([k[0] for k in seen])
position = (place @ T[:3, :3].T)[which]
normal = np.array([v.normal for v in d.vertices]) @ np.linalg.inv(world[:3, :3]) @ T[:3, :3].T
normal = (normal / np.linalg.norm(normal, axis=1, keepdims=True))[which]
coord = np.array([(k[1], 1 - k[2]) for k in seen])
joint, weight = np.zeros((len(seen), 4), np.uint8), np.zeros((len(seen), 4), np.float32)
for i, vi in enumerate(which):
    best = sorted(((g.weight, number[g.group]) for g in d.vertices[vi].groups if g.group in number), reverse=True)[:4]
    for k, (w, j) in enumerate(best):
        joint[i, k], weight[i, k] = j, w
weight /= weight.sum(1, keepdims=True)

# The poses: for each moment a row, for each bone three texels, which are the rows of its matrix.
rig.data.pose_position = 'POSE'
for track in rig.animation_data.nla_tracks:
    track.mute = True
poses, clips, fps = [], {}, scene.render.fps
back = {b: (rig.matrix_world @ rig.data.bones[b].matrix_local).inverted() for b in bones}
for name, (action, start, end, rate) in CLIPS.items():
    a = next(a for a in bpy.data.actions if a.name.startswith(action))
    rig.animation_data.action = a
    rig.animation_data.action_slot = a.slots[0]
    low, high = a.frame_range
    begin, stop = low + start * fps, high if end is None else low + end * fps
    n = max(2, round((stop - begin) / fps * rate) + 1)
    clips[name] = [len(poses), n]
    for f in np.linspace(begin, stop, n):
        scene.frame_set(int(f), subframe=float(f % 1))
        poses.append([np.array(turn @ rig.matrix_world @ rig.pose.bones[b].matrix @ back[b] @ turn.inverted())[:3] for b in bones])
poses = np.array(poses, np.float32)

# What the game has to know about the movements: where the body is in each clip, and how far one round of the run carries it.
whole = np.concatenate([position, np.ones((len(position), 1))], 1)
shape = lambda row: np.einsum('vk,vkij,vj->vi', weight, poses[row][joint], whole)
for name, (at, n) in clips.items():
    for row in (at, at + n // 2, at + n - 1):
        s = shape(row)
        print('CLIP', name, row, s.min(0).round(2), s.max(0).round(2))
at, n = clips['run']
run = np.array([shape(at + i) for i in range(n)])
low = run[..., 1] < run[..., 1].min() + 0.05
speed = np.diff(run[..., 2], axis=0)[low[:-1] & low[1:]]
print('GROUND PASSES', round(float(np.median(speed)) * (n - 1), 2), 'm a round')

views, accessors, blob = [], [], b''


def store(a, kind, part, code, **more):
    global blob
    data = a.tobytes()
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)})
    accessors.append({'bufferView': len(views) - 1, 'componentType': code, 'count': a.size // part, 'type': kind, **more})
    blob += data + b'\0' * (-len(data) % 4)
    return len(accessors) - 1


p32 = position.astype(np.float32)
prim = {'attributes': {
    'POSITION': store(p32, 'VEC3', 3, 5126, min=p32.min(0).tolist(), max=p32.max(0).tolist()),
    'NORMAL': store(normal.astype(np.float32), 'VEC3', 3, 5126), 'TEXCOORD_0': store(coord.astype(np.float32), 'VEC2', 2, 5126),
    'JOINTS_0': store(joint, 'VEC4', 4, 5121), 'WEIGHTS_0': store(weight, 'VEC4', 4, 5126)},
    'indices': store(np.array(index, np.uint16), 'SCALAR', 1, 5123), 'material': 0}
table = store(poses, 'VEC4', 4, 5126)
picture = open(shot, 'rb').read()
views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(picture)})
blob += picture + b'\0' * (-len(picture) % 4)
head = json.dumps({'asset': {'version': '2.0', 'copyright': file['asset'].get('copyright', '')}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': 'beast'}],
                   'meshes': [{'primitives': [prim], 'extras': {'poses': table, 'bones': len(bones), 'clips': clips, 'round': ROUND, 'aims': AIMS}}],
                   'materials': [{'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}], 'textures': [{'source': 0}],
                   'images': [{'bufferView': len(views) - 1, 'mimeType': 'image/jpeg'}], 'bufferViews': views, 'accessors': accessors, 'buffers': [{'byteLength': len(blob)}]}).encode()
head += b' ' * (-len(head) % 4)
with open(to, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack('<II', len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)
shutil.rmtree(desk)
print('MADE', len(index) // 3, 'triangles', len(seen), 'vertices', len(bones), 'bones', clips, len(blob) // 1024, 'KB', 'own colours' if own else 'made-up skin')
