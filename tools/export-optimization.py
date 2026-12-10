"""Build the native Viser scene and losslessly compressed playback arrays.

Input: the pinned scene.v1 recording of the production solve of the Method
section's c019 shear-fisheye clip (see public/viser-demo/README.md, "Geometry Update").
"""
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
    DisplayPoseSpline, SceneRecording, estimated_world_arrays,
)

root = Path(__file__).resolve().parents[1]
out = root / 'public/viser-demo'
p = Path(sys.argv[1])
assert hashlib.sha256(p.read_bytes()).hexdigest() == 'd0403257faa54090af94f0bca832e8be70f27b1a30f7a4172b2d2cd474c9b441'
assert viser.__version__ == '1.1.1'
with np.load(p, allow_pickle=False) as z:
    a = estimated_world_arrays(SceneRecording({k:z[k] for k in z.files if not k.startswith('truth_')}))
# One fixed display similarity (uniform scale and translation, no rotation) for
# every state: the solver's gauge has no metric scale. Rotations are unchanged.
final = a['centers'][-1]
offset = final.mean(0)
unit = 1.5 / np.linalg.norm(np.ptp(final, axis=0))
for name in ('centers', 'points'):
    a[name] = (a[name] - offset) * unit
# Keep the download small: display a fixed 1-in-k subset of landmark track
# columns (ordered by track identity), the same columns in every state.
stride = int(np.ceil(a['track_ids'].size / 4096))
for name in ('points', 'active', 'observed', 'track_ids'):
    a[name] = a[name][..., ::stride] if name != 'points' else a[name][:, ::stride]
h, w = a['pixel_shape']
# Only grid samples inside the calibrated image domain carry a ray.
grid = np.arange(h*w).reshape(h,w)
ids = grid[::2,::2].ravel()
ids = ids[a['pixel_valid'][ids]]
# Display radius of the ray map: 18% of the final camera path's box diagonal.
scale = .18 * 1.5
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
# The page opens on capture frame 14, an estimated keyframe.
k14 = int(np.where(frames == 14)[0][0])
rows = []
for i,trial in enumerate(a['trial']):
    points = a['points'][i,a['active'][i]]
    mid = local[i,len(ids)//2]
    rows.append(dict(trial=int(trial),state=int(a['source_state_indices'][i]),
                     landmarks=len(points),wallSeconds=float(a['wall_seconds'][i]),
                     probes=dict(ray=(a['centers'][i,k14] + mid @ a['rotations'][i,k14]).tolist(),
                                 center=a['centers'][i,4].tolist(),landmark=points[0].tolist())))
(root/'src/lib/optimization-states.json').write_text(json.dumps(rows,separators=(',',':'))+'\n')
srv = viser.ViserServer(host='127.0.0.1', port=0, label='RayCal')
sc = srv.scene
sc.world_axes.visible = False
sc.set_up_direction('+z')
# Initial view, from the final state: look at the midpoint between the camera
# path and the median of the nearer 80% of landmarks, from beside and behind
# the mean viewing direction, above the path.
last = a['points'][-1, a['active'][-1]]
dist = np.linalg.norm(last, axis=1)
target = .5 * np.median(last[dist < np.percentile(dist, 80)], axis=0)
forward = np.mean([r.T @ (1, 0, 0) for r in a['rotations'][-1]], axis=0)
forward[2] = 0
forward /= np.linalg.norm(forward)
view = -.3 * forward - .9 * np.cross((0, 0, 1), forward)
srv.initial_camera.look_at = tuple(target)
srv.initial_camera.position = tuple(target + 2.7 * view / np.linalg.norm(view) + (0, 0, 1.8))
srv.initial_camera.up_direction = (0,0,1)
cloud = dict(precision='float32',point_shape='circle',point_shading='flat')
ray = sc.add_point_cloud('/Ray map', local[0], a['pixel_colors'][ids], point_size=.015, **cloud)
ray.position, ray.wxyz = rig[0,14,:3],rig[0,14,3:]
centers = a['centers'][0]
sc.add_line_segments('/Camera trajectory',np.stack([centers[:-1],centers[1:]],axis=1),
                     (177,130,81),thickness=1,thickness_units='screen')
sc.add_point_cloud('/Camera centers',centers,(177,130,81),point_size=.014,**cloud)
sc.add_point_cloud('/3D landmarks',a['points'][0,a['active'][0]],(71,140,167),point_size=.022,**cloud)
sc.add_line_segments('/Observations',np.zeros((1,2,3),np.float32),(190,125,55),
                     thickness=.65,thickness_units='screen').visible=False
(out/'optimization.html').write_text(srv.get_scene_serializer().as_html(dark_mode=False))
srv.stop()
subprocess.run(['node', str(root / 'tools/update-viser-timer.mjs'), str(out / 'optimization.html')], check=True)
print(json.dumps(dict(states=len(rows), rays=len(ids), landmarks=int(a['active'].shape[1]), stride=stride,
                      final_active=rows[-1]['landmarks'], unit=float(unit), radius=float(scale))))
