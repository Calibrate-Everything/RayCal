"""Regenerate the static Viser document; --live serves the same scene on loopback."""
from pathlib import Path
import argparse, hashlib, json, time
import numpy as np
import viser
from spherical_calibration.visualization.scene_surface import textured_ray_glb

HERE = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--live', action='store_true')
parser.add_argument('--port', type=int, default=18974)
args = parser.parse_args()

# The page exporter archived the native FLU rays, rather than parameters of an ideal camera.
src = HERE.parent / 'sphere'
p = src / 'replica.i16'
assert hashlib.sha256(p.read_bytes()).hexdigest() == '2c5fe0ab2b57c0ac797a683efc6b1e763308e87f973d3108e26a5af0ae925d2d'
meta = json.loads((src / 'provenance.json').read_text())['replica']
assert meta['nativeEndpointSHA256'] == '55f5d7a2c1b4c5db7e14aab5c0d0682826d9ae77a25409c4508b864f5eb346ed'
rays = np.fromfile(p, dtype='<i2').reshape(*meta['grid'], 3) / 32767.
norm = np.linalg.norm(rays, axis=-1, keepdims=True)
assert np.max(abs(norm-1)) < 0.00004
rays /= norm
idx = np.r_[np.arange(0,512,4),511]
uv = np.stack(np.meshgrid(idx/511, 1-idx/511), axis=-1).reshape(-1,2)
asset = textured_ray_glb(rays.reshape(-1,3), (129,129), uv, (255,255,255), .94)
server = viser.ViserServer(host='127.0.0.1', port=args.port, label='RayCal / Replica')
server.gui.configure_theme(dark_mode=True, show_share_button=False)
scene = server.scene
scene.set_up_direction('+z')
scene.world_axes.visible = False
server.initial_camera.position = (2.45,-2.2,1.4)
server.initial_camera.look_at = (.16,0,0)
server.initial_camera.up_direction = (0,0,1)
surface = scene.add_glb('/Recovered sensor surface', asset, cast_shadow=False)
# Graticule is a reference only. Construction samples are never fed to the surface.
a = np.linspace(0,2*np.pi,129)
circles = []
for lat in np.deg2rad([-60,-30,0,30,60]):
    circles.append(np.array([np.cos(a)*np.cos(lat),np.sin(a)*np.cos(lat),np.full_like(a,np.sin(lat))]).T)
for lon in np.arange(6)*np.pi/6:
    circles.append(np.array([np.cos(a)*np.cos(lon), np.cos(a)*np.sin(lon), np.sin(a)]).T)
graticule = scene.add_line_segments('/Unit sphere reference', np.concatenate([np.stack([c[:-1],c[1:]],1) for c in circles])*.995, (90,110,130), thickness=.002)
ends = rays[[0,0,0,64,64,64,128,128,128],[0,64,128,0,64,128,0,64,128]]
spokes = scene.add_line_segments('/Sample bearings', np.stack([ends*0,ends],1), (242,184,90), thickness=.006)
origin = scene.add_icosphere('/Camera center', radius=.035, color=(246,192,97))
if args.live:
    server.gui.add_markdown('## Replica · room1\nRecovered ray directions in camera coordinates. Colors label sensor pixels, not depth or camera RGB.')
    for node in (surface, graticule, spokes, origin):
        toggle = server.gui.add_checkbox(node.name.rsplit('/',1)[-1], True)
        toggle.on_update(lambda e, node=node: setattr(node,'visible',e.target.value))
    try:
        while True: time.sleep(1)
    except KeyboardInterrupt: pass
else:
    html = scene.as_html(dark_mode=True)
    (HERE / 'scene.html').write_text(html.replace('<title>Viser</title>', '<title>Recovered Replica camera · RayCal</title>'))
server.stop()
