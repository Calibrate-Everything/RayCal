# Conversion only. The NeoVision HS3 mesh itself is by Kai and licensed GPL-2.0.
# Unzip Hyperbolic_stainless_steel_mirror_14116.zip next to this script, then run:
# blender -b --python export-hs3.py
from pathlib import Path
import bpy

source = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.stl_import(
    filepath=str(source / "Hyperbolic_stainless_steel_mirror" / "NeoVisionHS3_HyperbolicMirrorOnly.STL")
)
mirror = bpy.context.object
mirror.name = "NeoVision HS3 hyperbolic mirror"
for v in mirror.data.vertices:
    v.co *= .001
for polygon in mirror.data.polygons:
    polygon.use_smooth = True
metal = bpy.data.materials.new("Polished stainless steel")
metal.use_nodes = True
bsdf = metal.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (.64, .71, .76, 1)
bsdf.inputs["Metallic"].default_value = .94
bsdf.inputs["Roughness"].default_value = .20
mirror.data.materials.append(metal)
bpy.ops.export_scene.gltf(filepath=str(source.parent / "catadioptric-hs3.glb"), export_format="GLB")
