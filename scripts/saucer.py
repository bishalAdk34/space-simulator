# Turns the downloaded "Low poly UFO" into the invaders' craft: one mesh, one material, one small texture.
#   blender -b --factory-startup -P scripts/saucer.py -- folder-with-Low_poly_UFO.usd saucer.glb
#   node scripts/ship.mjs saucer.glb public/ships/saucer.glb        (stores the texture as JPEG)
# The four 2048 pixel pictures become one. Glow is not kept apart: only what glows is green, so the shader can tell.
import sys
import bpy
import numpy as np
from mathutils import Matrix

folder, to = sys.argv[-2:]
SIZE = 1024
WIDTH = 22.0  # metres, as wide as the area that shots can hit
LOW, HIGH = 0.171875, 0.234375  # the only part of the second picture in use: the green line round the rim

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.usd_import(filepath=f'{folder}/Low_poly_UFO.usd')


def picture(name):
    """Rows from the bottom up, colours as stored in the file, halved to SIZE."""
    i = bpy.data.images.load(f'{folder}/{name}')
    i.colorspace_settings.name = 'Non-Color'
    w, h = i.size
    a = np.empty(w * h * 4, np.float32)
    i.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)
    k = w // SIZE
    return a.reshape(SIZE, k, SIZE, k, 4).mean((1, 3))[..., :3]


main = np.maximum(picture('UFO_texture/ufo_diffuse.png'), picture('UFO_texture/ufo_diffuse_glow.png'))
rim = picture('UFO_texture2/ufo_diffuse2.png')[int(LOW * SIZE):int(HIGH * SIZE)]
band = len(rim)
tall = SIZE + band
sheet = np.ones((tall, SIZE, 4), np.float32)
sheet[:band, :, :3] = rim
sheet[band:, :, :3] = main
skin = bpy.data.images.new('saucer', SIZE, tall)
skin.pixels.foreach_set(sheet.ravel())
skin.pack()

parts = [o for o in bpy.data.objects if o.type == 'MESH']
for o in parts:
    d = o.data
    uv = d.uv_layers[0]
    uv.name = 'UVMap'
    names = [m.name for m in d.materials]
    for p in d.polygons:
        second = names[p.material_index] == 'UFO_texture2'
        lift = 1 if not second and min(uv.data[i].uv.y for i in p.loop_indices) < 0 else 0  # one face lies a whole picture too low
        for i in p.loop_indices:
            c = uv.data[i].uv
            c.y = (c.y - LOW) * SIZE / tall if second else ((c.y + lift) * SIZE + band) / tall

for o in bpy.data.objects:
    o.select_set(o in parts)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
ship = bpy.context.view_layer.objects.active
ship.name = ship.data.name = 'saucer'
while ship.data.color_attributes:
    ship.data.color_attributes.remove(ship.data.color_attributes[0])
at = np.array([v.co for v in ship.data.vertices])
low, high = at.min(0), at.max(0)
ship.data.transform(Matrix.Scale(WIDTH / (high - low)[0], 4) @ Matrix.Translation([-x for x in (low + high) / 2]))

m = bpy.data.materials.new('saucer')
m.use_nodes = True
tree = m.node_tree
t = tree.nodes.new('ShaderNodeTexImage')
t.image = skin
tree.links.new(t.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
ship.data.materials.clear()
ship.data.materials.append(m)
for p in ship.data.polygons:
    p.material_index = 0

for o in bpy.data.objects:
    o.select_set(o is ship)
bpy.ops.export_scene.gltf(filepath=to, export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_image_format='AUTO')
