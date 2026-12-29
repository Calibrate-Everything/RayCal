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

### Geometry Update: a recorded production solve

`src/components/InlineOptimization.astro` loads the standalone `optimization.html` only when the detail opens. It replays a real calibration of the Method figure's c019 input clip: the registered 320×320 non-radial shear fisheye (a=0.4, b=−0.3) resampled from TartanAir V2 AbandonedFactory/Data_hard/P000 frames 0–29. The frames were rebuilt from the 30 native ERP PNGs, which are byte-identical to the SHA-256 values in `public/fig/method-figure2/provenance.json`. They use the same bilinear wrap resampling of the registered c019 rays as `tools/export-figure2-fields.py`. The PNG encoder differs from the archived one, so file hashes differ; decoded frames match `c019-input.mp4` within its compression (mean absolute difference at most 2.15/255). The native Viser scene is rendered entirely offline. The page translates the two clocks into native Viser geometry, pose and visibility messages. There is no live Python viewer and no solver rerun.

Solve: the production pipeline, `spherical_calibration.api.calibrate`, with the package defaults and the per-window settings of `experiments.keyframe_calibration`: all 30 frames in one window, seed 0, 8 threads and RoMa v2 on one GPU. With the default tracking bound (`association.chain_max_sigma_px=1.0`), the solve ended with a data term of 3.77, outside the acceptance bound of 1.0, and a mean error of 7.8°. The recorded run therefore uses the final method's fallback for unaccepted windows: re-tracking with `association.chain_max_sigma_px=4.0` and `pipeline.guided_infeasible_retry=relax_topology`, plus the progressive second path (`+optimization.progressive_ray_modes=true`). The solver code was not changed for the recording.

Recording: `tools/geometry-replay/record_harness.py` wraps the solver's own `RayParameterTrace` (`optimization.trajectory_directory`). At every Schur-LM event it saves the ray map on a 4-pixel sensor grid (81×81) and the poses and landmarks. It decodes them with the solver's own state closure and only reads solver values. `tools/geometry-replay/build_scene.py` concatenates the last two solver calls into one `spherical_calibration.scene.v1` recording: the full solve (42 stages, 376 trials) and the re-solve after guided re-matching (72 stages, 270 trials). Over the two calls the active tracks grow from 571 to 6,231. The full solve starts from the ray map chosen by the cold-start search, which spends 30 screening and 60 finalist iterations from a generic start. That search is not replayed, because each search call re-seeds the poses. Of 874 saved events, 581 change the geometry. Playback keeps 96: the first and last state of each call, and the rest spaced evenly in the change of log cost. Over the replay the rays move by 6.1° on average (P90 11°), and the median reprojection residual falls from 1.59° to 0.083°.

Outcome: against the exact reference rays of the registered c019 camera, the delivered ray map has a mean error of 0.483° and a P90 of 0.718°. It is scored as in the benchmark, with one global rotation. Both recorded calls stopped on their step tolerance, without meeting the gradient tolerance. The final normalized data term is 0.988, just inside the acceptance bound of 1.0.

Other clips: the Method figure's ERP clip calibrates more accurately with the default settings (mean 0.123°). Its ray map, however, barely moves during the solve (under 1°), so it makes an uninformative replay. KITTI-360 fisheye frames 0–29 failed with the same pipeline (24° mean error).

Display: one uniform scale and translation, from the final camera path, applied to every state; rotations are unchanged. The amber path joins all 30 estimated centers. The ray map uses the in-domain samples of a 2× subsample of the recorded grid, colored by the sensor-UV chart, not RGB. The in-domain samples come from the delivered calibration's automatic image mask. The ray map is drawn at a fixed radius equal to 18% of the final path's box diagonal. To keep the download small, a fixed one-in-two subset of landmark track columns (by track identity) is drawn in every state. Half a second per solver state is illustrative.

Capture playback follows the 30 source timestamps (0–2.9 s at 10 fps). Every frame is an estimated pose, so the rig uses saved centers and rotations directly. Camera play does not advance the solver and vice versa. Observation edges are opt-in. They connect the selected camera position to exactly those drawn track columns that satisfy both observed[frame] and active[state]. No truth arrays enter the export.

The static scene template (optimization.html) contains the initial state. geometry.json describes the typed buffers in geometry.bin.gz: per-state sensor directions at fixed display radius, source-frame display poses, all 30 centers, landmark columns, and the two membership masks. The compressed arrays are loaded only with the viewer.

Rebuild (GPU for the frontend; the Spherical-Calibration checkout must include the compiled native extension):
```sh
: "${SC:?Set SC to the path of your Spherical-Calibration checkout}"
SC_DISPLAY_STEP=4 PYTHONPATH="$SC/src" python tools/geometry-replay/run.py /path/to/c019-frames runs/c019 \
  association.device=cuda runtime.seed=0 runtime.num_threads=8 association.chain_max_sigma_px=4.0 \
  pipeline.guided_infeasible_retry=relax_topology +optimization.progressive_ray_modes=true
# runs/c019/traces/run-*/harness.json names each solver call; pass the full solve and the guided re-solve.
PYTHONPATH="$SC/src" python tools/geometry-replay/build_scene.py scene.npz 96 runs/c019/artifact.npz FULL GUIDED
PYTHONPATH="$SC/src" python tools/export-optimization.py scene.npz   # needs viser 1.1.1 and node_modules
npm run build
node tools/check-optimization.mjs dist
```
The exporter enforces the scene SHA-256 (`d0403257faa54090af94f0bca832e8be70f27b1a30f7a4172b2d2cd474c9b441`) before it reads any arrays. The browser test compares Viser's uploaded geometry to source samples after seeking. It also checks native observation line counts and endpoints at two frames, independent clocks, orbit and both native viewport backgrounds, and it rejects external dependencies. Set `POSTER_PNG=/tmp/joint.png` to capture final-state light and dark previews.
