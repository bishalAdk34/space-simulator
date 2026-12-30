# Turns the downloaded "SpaceShip (HighDetail, NoUV)" into a ship for the game: 540,000 triangles and 70 materials become one light hull with one texture, the glass and the lights.
#   blender -b --factory-startup -P scripts/heron.py -- SpaceShip.fbx heron.glb
#   node scripts/ship.mjs heron.glb public/ships/heron.glb        (stores the texture as JPEG)
# The file names textures that did not come with it, so every material is given a plain colour here, with dirt, worn edges and shade baked in.
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

source, to = sys.argv[-2:]
ROUGH, FINAL, SIZE = 170000, 70000, 2048
WHITE, DARK = (0.60, 0.59, 0.56), (0.055, 0.058, 0.065)
COLOURS = {'Rough white metal': WHITE, 'Rough Blackmetal': DARK, 'Material': (0.10, 0.10, 0.11), 'Big alum': (0.16, 0.16, 0.17), 'Material.001': (0.42, 0.42, 0.42), 'Material.004': (0.60, 0.21, 0.02), 'Material.009': (0.30, 0.30, 0.31), 'Procedural Sci-fi Metal Drone': (0.22, 0.23, 0.25), 'Material.001.Example Sheet': (0.30, 0.30, 0.30)}
LIGHT, GLASS = 'Material.002', 'Glass'

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=source)
scene = bpy.context.scene
# Decals are flat pictures laid over the hull; without the pictures they are only white squares.
decal = lambda n: n.startswith(('.Aircraft', '.Example'))
for o in list(bpy.data.objects):
    if o.type != 'MESH' or (o.data.materials and all(m and decal(m.name) for m in o.data.materials)):
        bpy.data.objects.remove(o)
parts = list(bpy.data.objects)
for o in parts:
    o.data = o.data.copy()
    while len(o.data.uv_layers):
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.convert(target='MESH')
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
ship = bpy.context.view_layer.objects.active
ship.name = 'heron'


def count():
    return sum(len(p.vertices) - 2 for p in ship.data.polygons)


def cut(most):
    if count() > most:
        m = ship.modifiers.new('cut', 'DECIMATE')
        m.ratio = most / count()
        bpy.ops.object.modifier_apply(modifier='cut')


print('JOINED', count())
b = bmesh.new()
b.from_mesh(ship.data)
bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.0008)
b.to_mesh(ship.data)
cut(ROUGH)
# What nobody can see from outside goes: a face stays if a ray from it gets away.
b.clear()
b.from_mesh(ship.data)
tree = BVHTree.FromBMesh(b)
rays = []
for i in range(18):  # evenly over a sphere
    y = 1 - 2 * (i + 0.5) / 18
    r, a = (1 - y * y) ** 0.5, i * 2.39996
    rays.append(Vector((np.cos(a) * r, y, np.sin(a) * r)))
hidden = []
for f in b.faces:
    c = f.calc_center_median()
    if not any(tree.ray_cast(c + d * 0.004, d, 40)[0] is None for d in rays):
        hidden.append(f)
bmesh.ops.delete(b, geom=hidden, context='FACES')
b.to_mesh(ship.data)
b.free()
print('HIDDEN', len(hidden), 'LEFT', count())
cut(FINAL)
bpy.ops.object.shade_smooth_by_angle(angle=0.6)

bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0012)
bpy.ops.object.mode_set(mode='OBJECT')

# One look for each material, all painted into one picture.
sheet = bpy.data.images.new('heron', SIZE, SIZE)
kinds = []
for k, m in enumerate(ship.data.materials):
    if not m:
        m = ship.data.materials[k] = bpy.data.materials.new('Material')
    name = m.name
    kinds.append(1 if name == LIGHT else 2 if name == GLASS else 0)
    tone = 0.20 + 0.32 * ((k * 0.618) % 1)
    colour = COLOURS.get(name, (tone, tone, tone * 1.03))
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()

    def new(kind, **set_):
        n = t.nodes.new(kind)
        for a, v in set_.items():
            n.inputs[a].default_value = v
        return n

    def span(v, low, high, a, c):
        n = new('ShaderNodeMapRange')
        for key, x in {'From Min': low, 'From Max': high, 'To Min': a, 'To Max': c}.items():
            n.inputs[key].default_value = x
        t.links.new(v, n.inputs['Value'])
        return n.outputs[0]

    def times(a, c):
        n = new('ShaderNodeMath')
        n.operation = 'MULTIPLY'
        t.links.new(a, n.inputs[0])
        t.links.new(c, n.inputs[1])
        return n.outputs[0]
    place, ao, big, fine = new('ShaderNodeNewGeometry'), new('ShaderNodeAmbientOcclusion', Distance=0.5), new('ShaderNodeTexNoise', Scale=1.3, Detail=8), new('ShaderNodeTexNoise', Scale=9, Detail=6)
    for n in (big, fine):
        t.links.new(place.outputs['Position'], n.inputs['Vector'])
    shade = times(times(span(ao.outputs['AO'], 0.1, 0.95, 0.22, 1), span(big.outputs[0], 0.35, 0.65, 0.78, 1.1)), span(fine.outputs[0], 0.3, 0.6, 0.8, 1.05))
    mul = new('ShaderNodeVectorMath')
    mul.operation = 'SCALE'
    mul.inputs[0].default_value = colour
    t.links.new(shade, mul.inputs['Scale'])
    e, o, at = new('ShaderNodeEmission'), new('ShaderNodeOutputMaterial'), new('ShaderNodeTexImage')
    t.links.new(mul.outputs[0], e.inputs[0])
    t.links.new(e.outputs[0], o.inputs[0])
    at.image = sheet
    t.nodes.active = at
scene.render.engine = 'CYCLES'
scene.cycles.samples = 8
bpy.ops.object.bake(type='EMIT', margin=3)

which = np.empty(len(ship.data.polygons), np.int32)
ship.data.polygons.foreach_get('material_index', which)
which = np.array(kinds, np.int32)[which]
ship.data.materials.clear()
for name, colour, metal, rough in (('hull', None, 0.55, 0.5), ('lights', (0.1, 0.45, 1, 1), 0, 0.5), ('glass', (0.30, 0.085, 0.008, 1), 0.3, 0.12)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Metallic'].default_value, p.inputs['Roughness'].default_value = metal, rough
    if colour:
        p.inputs['Base Color'].default_value = colour
    else:
        i = m.node_tree.nodes.new('ShaderNodeTexImage')
        i.image = sheet
        m.node_tree.links.new(i.outputs[0], p.inputs['Base Color'])
    if name == 'lights':
        p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = (0.25, 0.6, 1, 1), 1
    ship.data.materials.append(m)
ship.data.polygons.foreach_set('material_index', which)
ship.data.update()

# Where the engines are: lights at the very back, sorted into rings.
at = np.array([v.co for v in ship.data.vertices])
low, high = at.min(0), at.max(0)
print('BOX', low.round(2), high.round(2))
back = np.array([p.center for p in ship.data.polygons if which[p.index] == 1 and p.center.y > 3])
for sx in (1, -1):
    s = back[back[:, 0] * sx > 0]
    mid = (s[:, 2].min() + s[:, 2].max()) / 2
    for r in (s[s[:, 2] > mid], s[s[:, 2] <= mid]):
        print('NOZZLE', [round(float(x), 3) for x in ((r[:, 0].min() + r[:, 0].max()) / 2, (r[:, 2].min() + r[:, 2].max()) / 2, -r[:, 1].max(), np.ptp(r[:, 0]) / 2)])
for o in bpy.data.objects:
    o.select_set(o is ship)
bpy.ops.export_scene.gltf(filepath=to, export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_vertex_color='NONE')
print('MADE', count())
