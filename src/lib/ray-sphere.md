# Recovered videos on the sphere

The TartanAir ArchVizTinyHouseNight/P001 fisheye and Replica room_1/P000 pinhole are independent raw-video RayCal runs. Displayed video is frames 0–119 at the source raster (512×512) and cadence (10 Hz); the optimizer used source IDs 0,2,…,22. Neither endpoint declared convergence. The full-resolution fixed-support mean angular errors after global rigid alignment were 0.1877° and 0.0666° respectively. The standalone adapter uses the native estimates without evaluation alignment. Its translucent shell is a unit-sphere reference, not a lens model or world geometry. The Method and Explorer sections use the same renderer and separate, explicitly identified data sources.

Following the USF spherical viewer, native forward/left/up is mapped to Three right/up/back as (−left, up, −forward). Texture coordinates follow original pixel centers. No crop, resize, image warp, target lens law or scene-depth estimate enters the display. Grid sampling and triangulation approximate the continuous surface between stored vertices and do not fill the unobserved hemisphere. Masked samples are omitted.

With the archived Spherical-Calibration data available, set SRC to its `.artifacts/s4-production-video/recovery/known-positive` directory:

    python3 src/lib/ray-sphere-export.py "$SRC"
    npm run build && npm run preview
    node src/lib/ray-sphere-check.mjs http://localhost:4321/RayCal/ /tmp/camera-check
    python3 src/lib/ray-sphere-alignment.py "$SRC" /tmp/camera-check

Exporter verifies the source and native endpoint hashes in the raw-video receipts, and writes source metadata in public/sphere/provenance.json. The browser test independently captures each decoded video frame and rendered camera. The alignment test projects visible native pixel rays at the reset pose and compares rendered RGB against the corresponding input pixels and horizontally/vertically flipped controls. This checks actual texture-to-ray registration, not just metadata. Surface JPEG placeholders are screenshots of these same renders. The optimizer recordings in the separate disclosure are controlled synthetic experiments; do not attribute them to the source videos.

The full Python Viser scene is server-driven (controls and state updates in spherical_calibration/visualization/scene_viewer.py). A live embed requires a running service on a separately provisioned host with HTTPS/WebSocket routing; a static GitHub Pages deployment does not execute that service. All media and controls shipped here work without that backend.

## Current shared viewer

`sphere-viewer.js` implements the USF camera, freely rotating trackball and translucent shell once. Directions use native FLU-to-RGB colors, while videos use the originating pixel's UV on the supplied grid. Explorer cloud packets, bounded/periodic Method seeds, and matched output videos differ only by data and coloring. The visible references are the same in both themes; only neutral shell and backdrop swatches change. Rotation and looping stop offscreen; the motion preference disables automatic movement.

The Explorer archive is joined by case ID in `public/explorer/archive-media.json`. Its sphere entries distinguish sampled raw directions from approximate directions decoded from the archived GT map; neither is an error estimate. Each video-free row points to its publication stack or a render of its own four frames with the original Blender scene. No other run's footage substitutes for a missing input.

Validation: `node tools/check-method-ray-map.mjs` builds an isolated page and exercises all thirteen seeds (including the solver's three periodic latitude spreads), inline input and spherical video, fullscreen, browsing, square layout, both themes, and case disposal. `node tools/check-explorer-spheres.mjs` checks the featured packets.
