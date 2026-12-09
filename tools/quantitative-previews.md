# Quantitative row previews

The distorted-camera and feedback panels share the exact gallery ground-truth sphere
asset for the corresponding camera condition. For the six Brown distortion groups,
the preview is the published high-strength example, not an averaged or estimated
camera. The gallery exporter reads the native 05_gt_sphere panel and its own
sphere-domain alpha mask; quantitative charts do not reconstruct rays from colors.

The motion exporter reads the closed **s6-table2-motion/production** filtered
experiment, not the earlier s6-tartan-20261120 diagnostic. Its source design is
CarWelding/Data_easy/P000; each chart row aggregates nine attempted runs
(three camera models × three landmark seeds). One representative matched scene
(seed 7, pinhole; 32 poses) supplies each miniature.

For each production plan row, the exporter checks the scene bytes against the
SHA-256 stored by the scorer. It re-reduces Mean and P90 over every returned
map, and recovery over every attempt, and checks all three printed numbers.
The original source archive's scripts/motion_s6_data.py::motion_scenes defines
the six controls; the projection generator uses solver coordinates forward,
left, up and world-to-camera rotations. The two miniatures show an oblique
orthographic projection of the camera center and azimuth/elevation of the
world-space optical axis Rᵀ[1,0,0]. Straight segments join consecutive frames;
no inter-frame poses are estimated. Translation and aim are on fixed scales
across the controls. Only the recorded position panel zooms out by 10×.
The motion insets illustrate ground truth, not the solver’s estimated trajectory.

With NumPy and the sibling experiment archive available:

    python tools/build_quantitative_previews.py --check
    SITE_URL=http://127.0.0.1:4517/RayCal/ node tools/check-quantitative-results.mjs

Without --check the exporter regenerates the static SVGs and per-scene
provenance.json in public/fig/quantitative. The website does not load the
archives, scorer, or extra rendering contexts.
