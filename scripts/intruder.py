# Turns the downloaded "Demon" into the invaders on foot: one light mesh, one texture, and a table of poses that the graphics card reads.
#   blender -b --factory-startup -P scripts/intruder.py -- folder-with-Demon.fbx public/crew/intruder.glb
# With the model's own `tex` folder beside the FBX its colours are used. Without it a skin is made up to go with the saucers.
import glob
import json
import os
import struct
import sys
import tempfile
from math import atan2 as math_atan2
import bpy
import numpy as np
from mathutils import Matrix

folder, to = sys.argv[-2:]
TALL, TRIANGLES, SIZE = 2.35, 5000, 1024
# Name in the game: name in the file, first and last frame, step. A loop ends on the frame it starts with.
CLIPS = {'run': ('Run1', 1, 21, 1), 'aim': ('Shoot2', 1, 121, 4), 'air': ('Jump-long', 40, 42, 2), 'death': ('Death', 1, 57, 2)}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=f'{folder}/Demon.fbx')
rig, body = bpy.data.objects['Demon'], bpy.data.objects['Demon-mesh']
bpy.data.objects.remove(bpy.data.objects['Ball-mesh'])
scene = bpy.context.scene
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()

# The skin, painted on the full model.
m = body.data.materials[0]
tree = m.node_tree
new, link = tree.nodes.new, tree.links.new
out = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
glow = new('ShaderNodeEmission')
link(glow.outputs[0], out.inputs[0])
own = glob.glob(f'{folder}/tex/*Retop_BaseColor.png')


def math(op, a, b, c=None):
    n = new('ShaderNodeMath')
    n.operation = op
    n.use_clamp = True
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            link(v, n.inputs[i])
    return n.outputs[0]


def ramp(v, low, high):
    n = new('ShaderNodeMapRange')
    n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = low, high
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


at = new('ShaderNodeNewGeometry')
if own:
    t = new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(own[0])
    link(t.outputs[0], glow.inputs[0])
else:
    def noise(scale, detail=6):
        n = new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = scale, detail
        link(at.outputs['Position'], n.inputs['Vector'])
        return n.outputs[0]
    ao = new('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value = 0.6
    ridge, blotch = ramp(at.outputs['Pointiness'], 0.53, 0.66), ramp(noise(1.6), 0.35, 0.65)
    hide = mix(blotch, (0.030, 0.029, 0.036), (0.085, 0.070, 0.066))
    hide = mix(math('MULTIPLY', ridge, 0.75), hide, (0.26, 0.225, 0.18))
    hide = mix(math('MULTIPLY', ramp(noise(14), 0.45, 0.75), 0.4), hide, (0.03, 0.03, 0.035))
    hide = mix(ramp(ao.outputs['AO'], 0.15, 0.95), (0.012, 0.012, 0.014), hide)
    # Veins of light under the skin, in patches, and two eyes.
    v = new('ShaderNodeTexVoronoi')
    v.feature = 'DISTANCE_TO_EDGE'
    v.inputs['Scale'].default_value = 2.6
    link(at.outputs['Position'], v.inputs['Vector'])
    vein = math('MULTIPLY', ramp(v.outputs['Distance'], 0.032, 0.008), ramp(noise(0.9, 2), 0.55, 0.62))
    where = new('ShaderNodeSeparateXYZ')
    link(at.outputs['Position'], where.inputs[0])
    vein = math('MULTIPLY', vein, ramp(where.outputs[2], 4.9, 4.7))  # none on the head, which has the eyes
    side = math('ABSOLUTE', where.outputs[0], 0)
    n = [new('ShaderNodeMath') for _ in range(2)]
    for k, (a, c, r) in enumerate(((side, 0.13, 0.075), (where.outputs[2], 5.28, 0.04))):
        n[k].operation = 'SUBTRACT'
        link(a, n[k].inputs[0])
        n[k].inputs[1].default_value = c
        d = new('ShaderNodeMath')
        d.operation = 'DIVIDE'
        link(n[k].outputs[0], d.inputs[0])
        d.inputs[1].default_value = r
        p = new('ShaderNodeMath')
        p.operation = 'MULTIPLY'
        link(d.outputs[0], p.inputs[0])
        link(d.outputs[0], p.inputs[1])
        n[k] = p.outputs[0]
    s = new('ShaderNodeMath')
    link(n[0], s.inputs[0])
    link(n[1], s.inputs[1])
    eye = math('MULTIPLY', ramp(s.outputs[0], 1.1, 0.8), ramp(where.outputs[1], -0.32, -0.40))
    link(mix(math('MAXIMUM', vein, eye), hide, (0.08, 1.0, 0.22)), glow.inputs[0])
skin = bpy.data.images.new('skin', SIZE, SIZE)
target = new('ShaderNodeTexImage')
target.image = skin
tree.nodes.active = target
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
for o in bpy.data.objects:
    o.select_set(o is body)
bpy.context.view_layer.objects.active = body
bpy.ops.object.bake(type='EMIT', margin=8)
shot = os.path.join(tempfile.mkdtemp(), 'skin.jpg')
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 88
scene.view_settings.view_transform = 'Standard'
skin.save_render(shot)

# Fewer triangles, then one vertex for each place and each point of the picture.
cut = body.modifiers.new('cut', 'DECIMATE')
cut.ratio = TRIANGLES / sum(len(p.vertices) - 2 for p in body.data.polygons)
bpy.ops.object.modifier_move_to_index(modifier='cut', index=0)
bpy.ops.object.modifier_apply(modifier='cut')
d = body.data
d.shade_smooth()
d.calc_loop_triangles()
world = np.array(body.matrix_world)
place = np.array([v.co for v in d.vertices]) @ world[:3, :3].T + world[:3, 3]
size = TALL / np.ptp(place[:, 2])
# From z up, facing -y, to y up, facing -z like everyone else on the ground.
turn = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) @ Matrix.Scale(size, 4)
T = np.array(turn)
bones = [b.name for b in rig.data.bones if b.name in body.vertex_groups]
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

# The poses: for each frame a row, for each bone three texels, which are the rows of its matrix.
rig.data.pose_position = 'POSE'
poses, clips = [], {}
back = {b: (rig.matrix_world @ rig.data.bones[b].matrix_local).inverted() for b in bones}
for name, (action, first, last, step) in CLIPS.items():
    a = bpy.data.actions[f'Demon|Demon|{action}']
    rig.animation_data.action = a
    rig.animation_data.action_slot = a.slots[0]
    frames = range(first, last + 1, step)
    scene.frame_set(first)
    square = Matrix()
    if name == 'aim':  # it points off to one side in the file: turn it so that the arm points straight ahead
        elbow, tip = (turn @ rig.matrix_world @ rig.pose.bones[b].tail for b in ('Shoulder.R', 'FingerB2.R'))
        other, end = (turn @ rig.matrix_world @ rig.pose.bones[b].tail for b in ('Shoulder.L', 'FingerB2.L'))
        way = max((tip - elbow, end - other), key=lambda w: w.x ** 2 + w.z ** 2)
        square = Matrix.Rotation(math_atan2(way.x, -way.z), 4, 'Y')
        print('AIM', [round(x, 2) for x in tip], [round(x, 2) for x in end], [round(x, 2) for x in square @ tip], [round(x, 2) for x in square @ end])
    clips[name] = [len(poses), len(frames)]
    for f in frames:
        scene.frame_set(f)
        poses.append([np.array(square @ turn @ rig.matrix_world @ rig.pose.bones[b].matrix @ back[b] @ turn.inverted())[:3] for b in bones])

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
table = store(np.array(poses, np.float32), 'VEC4', 4, 5126)
picture = open(shot, 'rb').read()
views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(picture)})
blob += picture + b'\0' * (-len(picture) % 4)
head = json.dumps({'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': 'intruder'}],
                   'meshes': [{'primitives': [prim], 'extras': {'poses': table, 'bones': len(bones), 'clips': clips}}],
                   'materials': [{'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}], 'textures': [{'source': 0}],
                   'images': [{'bufferView': len(views) - 1, 'mimeType': 'image/jpeg'}], 'bufferViews': views, 'accessors': accessors, 'buffers': [{'byteLength': len(blob)}]}).encode()
head += b' ' * (-len(head) % 4)
with open(to, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(blob)) + struct.pack('<II', len(head), 0x4E4F534A) + head + struct.pack('<II', len(blob), 0x004E4942) + blob)
print('MADE', len(index) // 3, 'triangles', len(seen), 'vertices', len(bones), 'bones', clips, len(blob) // 1024, 'KB', 'own colours' if own else 'made-up skin')
