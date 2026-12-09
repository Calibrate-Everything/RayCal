# Native Viser · RayCal
Use **viser-demo/index.html** as the self-contained interactive exhibit, or embed **capture.html** directly to get only the 3D viewport. Lazy-load the iframe on demand and give it a descriptive title. All asset references are relative; no CDN, Python server or WebSocket is needed by either exported scene. A WebGL-capable browser with JavaScript and WebAssembly is required.

From the project root, run `python3 -m http.server 18973 --bind 127.0.0.1 --directory public`, then open http://127.0.0.1:18973/viser-demo/index.html . In an Astro build use BASE_URL + viser-demo/index.html (with the normal project base: /RayCal/viser-demo/index.html). Each scene is independently loaded, ~1.2 MiB. Viser 1.1.1 provides the renderer and native playback controls; see VISER-LICENSE.txt.

- **capture.html**: historical calibrated six-degree-of-freedom recording, decoded with the repository's SceneRecording, estimated_world_arrays, DisplayPoseSpline and textured_ray_glb. Final saved optimization display state (trial 1000); 12 estimated poses and 2,048 active landmarks; camera path sampled on the repository's display spline at 30 Hz over 16 capture seconds. No ground truth or invented landmarks. Colored texture labels sensor pixels, not scene appearance. This ERP-conditioned run did not pass KKT and is not evidence of convergence.
- **scene.html**: separate Replica room1 video-calibration endpoint. Uses all 129² sampled valid directions of an original 512² native estimate, normalized after signed-16 quantization, and the repository's signed-direction sensor texture. Bearings drawn from only nine sample points to aid interpretation. Full-res endpoint mean angular error 0.06658°, solver stopped at max iterations. Input provenance: ../sphere/provenance.json, replica. The reference grid is not itself an estimate.
- **Live versus static:** The full repository Python SceneViewer supports independent optimizer and capture clocks, GT comparison, source changes, and visibility diagnostics via GUI callbacks. Those callbacks are *not* portable Viser scene messages. The capture export intentionally fixes the estimate and records only the moving camera, with ordinary offline play/pause, seek, speed, orbit and scene-tree toggles. The Replica static export has no timeline. Do not iframe localhost in a published site; it would target the visitor's machine.

Rebuild locally with the source repository's visualization environment:
```sh
: "${SC:?Set SC to the path of your Spherical-Calibration checkout}"
export PYTHONPATH="$SC/src"
"$SC/.conda/bin/python" export_recording.py /path/to/pinned/historical/scene.npz
"$SC/.conda/bin/python" export.py
# Optional standalone live Replica controls:
"$SC/.conda/bin/python" export.py --live --port 18974
# Optional full research viewer (separate process; not required by the site):
"$SC/.conda/bin/python" -m spherical_calibration.visualization.scene_viewer /path/to/pinned/historical/scene.npz --port 18976
```
The exporters check SHA-256 of the recording and quantized Replica input before packaging. The historical recording digest is 06dc2557b351a713a9a35bc2ab17492bd795d97773ac3bf45764b39db5656c31. Do not substitute the similarly named stopped-snapshot recordings.

**Browser check:** `node public/viser-demo/verify.mjs` from the site root starts an ephemeral loopback origin, rejects external requests/WebSockets, changes playback time and checks the rig's actual 3D position, resumes playback, orbits/zooms the Replica scene, hides a bearing layer, and checks actual visibility. No other service is touched.

### Geometry Update: a recorded joint optimization

`src/components/InlineOptimization.astro` loads the standalone `optimization.html` only when the detail opens. This is the historical `continuous-six-dof` synthetic ERP-conditioned experiment (numerical commit `926c4428f0a8f2fc2b08079e4e96b9b99cd79a33`), **not** the original32 fisheye run. The native Viser scene is rendered entirely offline. The page translates the two clocks into native Viser geometry, pose and visibility messages. There is no live Python viewer and no solver rerun. This experiment did not meet its convergence criterion.

Optimization playback contains 96 snapshots out of 1,104 saved source states across 1,000 trials. Two successive snapshots share trial 10; the admitted point set changes from 1,785 to 2,048. The amber path retains all 12 recorded centers with a thin screen-space stroke. The ray map uses a 33×65 endpoint-inclusive subsample of corrected sensor-UV labels, not RGB. All active landmarks are displayed. Half a second per solver state is illustrative.

Capture playback follows the archive’s 32 source timestamps (0–16 s). At a keyframe the rig uses its saved center and rotation directly; between keyframes it uses the source viewer’s DisplayPoseSpline evaluated at that source frame’s timestamp. Camera play does not advance the solver and vice versa. Observation edges are opt-in and connect the selected camera position to precisely those track columns satisfying both observed[frame] and active[state]. No truth arrays, synthetic correspondences or frustum heuristics enter the export.

The static scene template (optimization.html) contains the initial state. geometry.json describes the typed buffers in geometry.bin.gz: per-state sensor directions at fixed display radius, source-frame display poses, all twelve centers, landmark columns, and the two membership masks. The compressed arrays are loaded only with the viewer.

Rebuild with the verified camera-basis/UV overlay described in the recording handoff:
```sh
: "${SC:?Set SC to the path of your Spherical-Calibration checkout}"
PYTHONPATH="$SC/src" "$SC/.conda/bin/python" tools/export-optimization.py /path/to/verified-overlay/scene.npz
npm run build
node tools/check-optimization.mjs dist
```
The exporter enforces the scene SHA-256 (`06dc2557b351a713a9a35bc2ab17492bd795d97773ac3bf45764b39db5656c31`) before reading any arrays. It intentionally excludes truth fields. The browser test compares Viser's uploaded geometry to source samples after seeking, verifies native observation line counts and endpoints at two frames, independent clocks, orbit and both native viewport backgrounds, and rejects external dependencies. Set `POSTER_PNG=/tmp/joint.png` to capture final-state light and dark previews.
