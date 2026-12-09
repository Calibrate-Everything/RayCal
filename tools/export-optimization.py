"""Build the native Viser scene and losslessly compressed playback arrays."""
import gzip
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation
import viser
from spherical_calibration.visualization.scene import (
    DisplayPoseSpline, SceneRecording, estimated_world_arrays, source_display_defaults,
)

root = Path(__file__).resolve().parents[1]
out = root / 'public/viser-demo'
p = Path(sys.argv[1])
assert hashlib.sha256(p.read_bytes()).hexdigest() == '06dc2557b351a713a9a35bc2ab17492bd795d97773ac3bf45764b39db5656c31'
assert viser.__version__ == '1.1.1'
with np.load(p, allow_pickle=False) as z:
    a = estimated_world_arrays(SceneRecording({k:z[k] for k in z.files if not k.startswith('truth_')}))
h, w = a['pixel_shape']
ids = np.arange(h*w).reshape(h,w)[::2,::2].ravel()
scale = source_display_defaults(a)['radius'] * .30
local = a['current_rays'][:,ids] * scale
frames, times = a['frame_ids'], a['source_timestamps']
def poses(i):
    spline = DisplayPoseSpline(times[frames], a['centers'][i], a['rotations'][i])
    values = []
    for f,t in enumerate(times):
        if f in frames:  # Preserve recorded keyframes exactly.
            k = np.where(frames == f)[0][0]
            center,rot = a['centers'][i,k], a['rotations'][i,k]
        else:
            center,rot = spline.evaluate(t)
        values.append(np.r_[center,Rotation.from_matrix(rot.T).as_quat(scalar_first=True)])
    return values
rig = np.array([poses(i) for i in range(len(a['trial']))])
# Offsets are bytes; active and observed share the archive's stable track-column order.
buf = bytearray()
fields = {}
def add(name, arr, dtype):
    buf.extend(b'\0' * (-len(buf) % 4))
    arr = np.ascontiguousarray(arr, dtype=dtype)
    fields[name] = [len(buf), *arr.shape]
    buf.extend(arr.tobytes())
add('poses', rig, '<f4')
add('rays', local, '<f4')
add('centers', a['centers'], '<f4')
add('points', np.where(a['active'][:,:,None],a['points'],0), '<f4')
add('active', a['active'], 'u1')
add('observed', a['observed'], 'u1')
(out/'geometry.bin.gz').write_bytes(gzip.compress(bytes(buf),mtime=0))
(out/'geometry.json').write_text(json.dumps(dict(fields=fields, frames=frames.tolist(), times=times.tolist())))
rows = []
for i,trial in enumerate(a['trial']):
    points = a['points'][i,a['active'][i]]
    mid = local[i,len(ids)//2]
    rows.append(dict(trial=int(trial),state=int(a['source_state_indices'][i]),
                     landmarks=len(points),wallSeconds=float(a['wall_seconds'][i]),
                     probes=dict(ray=(a['centers'][i,5] + mid @ a['rotations'][i,5]).tolist(),
                                 center=a['centers'][i,4].tolist(),landmark=points[0].tolist())))
(root/'src/lib/optimization-states.json').write_text(json.dumps(rows,separators=(',',':'))+'\n')
srv = viser.ViserServer(host='127.0.0.1', port=0, label='RayCal')
sc = srv.scene
sc.world_axes.visible = False
sc.set_up_direction('+z')
srv.initial_camera.position = (.35,-1.65,.42)
srv.initial_camera.look_at = (0,0,.18)
srv.initial_camera.up_direction = (0,0,1)
cloud = dict(precision='float32',point_shape='circle',point_shading='flat')
ray = sc.add_point_cloud('/Ray map', local[0], a['pixel_colors'][ids], point_size=.008, **cloud)
ray.position, ray.wxyz = rig[0,14,:3],rig[0,14,3:]
centers = a['centers'][0]
sc.add_line_segments('/Camera trajectory',np.stack([centers[:-1],centers[1:]],axis=1),
                     (177,130,81),thickness=1,thickness_units='screen')
sc.add_point_cloud('/Camera centers',centers,(177,130,81),point_size=.009,**cloud)
sc.add_point_cloud('/3D landmarks',a['points'][0,a['active'][0]],(71,140,167),point_size=.017,**cloud)
sc.add_line_segments('/Observations',np.zeros((1,2,3),np.float32),(190,125,55),
                     thickness=.65,thickness_units='screen').visible=False
(out/'optimization.html').write_text(srv.get_scene_serializer().as_html(dark_mode=False))
srv.stop()
subprocess.run(['node', str(root / 'tools/update-viser-timer.mjs'), str(out / 'optimization.html')], check=True)
