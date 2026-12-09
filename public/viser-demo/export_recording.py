"""Package the reconstructed 6-DoF capture as a native offline Viser recording."""
from pathlib import Path
import sys, hashlib
import numpy as np
import viser
from scipy.spatial.transform import Rotation
from spherical_calibration.visualization.scene import SceneRecording, estimated_world_arrays, source_display_defaults, DisplayPoseSpline
from spherical_calibration.visualization.scene_surface import textured_ray_glb
p=Path(sys.argv[1])
assert hashlib.sha256(p.read_bytes()).hexdigest() == '06dc2557b351a713a9a35bc2ab17492bd795d97773ac3bf45764b39db5656c31'
with np.load(p, allow_pickle=False) as z: a=estimated_world_arrays(SceneRecording(dict(z)))
fit=source_display_defaults(a)
times=a['source_timestamps'][a['frame_ids']]
spline=DisplayPoseSpline(times,a['centers'][-1],a['rotations'][-1])
shape=tuple(a['pixel_shape'])
glb=textured_ray_glb(a['current_rays'][-1],shape,a['texture_uv'],(255,255,255),.9)
s=viser.ViserServer(host='127.0.0.1',port=18975, label='RayCal / Reconstruction')
s.scene.world_axes.visible=False
s.scene.set_up_direction('+z')
s.initial_camera.position=(2.35,-2.95,1.85)
s.initial_camera.look_at=(0,0,0)
s.initial_camera.up_direction=(0,0,1)
s.scene.add_point_cloud('/Estimated landmarks',a['points'][-1,a['active'][-1]],(181,145,94),point_size=.018,point_shape='circle')
t=np.linspace(times[0],times[-1],481)
path=np.array([spline.evaluate(x)[0] for x in t])
s.scene.add_line_segments('/Estimated camera path',np.stack([path[:-1],path[1:]],axis=1),(252,183,62), thickness=.018)
rig=s.scene.add_frame('/Camera',axes_length=fit['radius']*1.17,axes_radius=.012)
s.scene.add_glb('/Camera/Recovered ray surface',glb,scale=fit['radius'],cast_shadow=False,receive_shadow=False)
def set_pose(x):
    center,R=spline.evaluate(x)
    rig.position=center
    rig.wxyz=Rotation.from_matrix(R.T).as_quat(scalar_first=True)
set_pose(t[0]); rec=s.get_scene_serializer()
for before,after in zip(t[:-1],t[1:]):
    rec.insert_sleep(float(after-before))
    set_pose(after)
(Path(__file__).parent/'capture.html').write_text(rec.as_html(dark_mode=True))
s.stop()
