"""Invoked inside Blender by build_archive_media.py; never saves into the manuscript."""
import json
from pathlib import Path
import sys
import bpy

jobs, work = sys.argv[sys.argv.index('--')+1:]
work = Path(work)
for template, group in json.loads(Path(jobs).read_text()).items():
    # Use the actual packed publication scene. Camera, meshes, timeline order,
    # shaders, shadows, opacity, rendering samples and transform are unchanged.
    scene = bpy.data.scenes[template]
    assert scene.camera.data.type == 'ORTHO' and scene.render.engine == 'BLENDER_EEVEE_NEXT'
    cards = sorted((o for o in scene.objects if 'source_box_xyxy' in o),
                   key=lambda o: o['source_box_xyxy'][0])
    assert len(cards)==4 and all(cards[k].location.z<cards[k+1].location.z for k in range(3))
    scene.render.resolution_x=scene.render.resolution_y=256
    for job in group:
        texture=bpy.data.images.load(str(work/(job['id']+'.png')))
        W,H=texture.size
        for i,case in enumerate(job['cases']):
            for k,o in enumerate(cards):
                # Atlas rows hold four genuine input frames; sample only their
                # texel centers, as in the original publication scene builder.
                mat=o.data.materials[0]
                tex=next(v for v in mat.node_tree.nodes if v.type=='TEX_IMAGE')
                tex.image=texture
                u0=(W*k/4+.5)/W; u1=(W*(k+1)/4-.5)/W
                v1=1-(H*i/16+.5)/H; v0=1-(H*(i+1)/16-.5)/H
                for loop,uv in zip(o.data.uv_layers.active.data,[(u0,v0),(u1,v0),(u1,v1),(u0,v1)]):
                    loop.uv=uv
            scene.render.filepath=str(work/(case+'.png'))
            bpy.ops.render.render(scene=scene.name,write_still=True)
        bpy.data.images.remove(texture)
