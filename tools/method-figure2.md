# Figure 2 input clips and frontend tracks (local redesign)

The paper's fig/pipeline.tex includes architecture-clear-isolated.pdf. Its HTML source selects three timelines: fisheye, ERP, c019. In the archived calibration-architecture-glass-v2-20261111 directory, prepare.py preserves the KITTI frames and render_video.py makes the TartanAir clips, records plane corners, then perspective-transforms all nine native frames for presentation. They are frames 1, 9 and 22 (zero based) of each sequence. The Figure 2 input does not include the old CarWelding or pinhole demonstrations.

- Fisheye: KITTI-360 drive 2013_05_28_drive_0000_sync, left fisheye image_02/data_rgb, frames 0–29. 1400² native pixels; 700² high-quality uncropped playback proxy, nominal 10 fps. The archived calibration-architecture-real-20261110/data contains the three original paper-frame PNGs, the official per-frame timestamps and original file hashes.
- ERP: TartanAir V2 AbandonedFactory/Data_hard/P000, virtual full-sphere equirectangular render from six synchronized faces. 1024×512, original 30-frame Figure 2 video, 10 fps.
- c019: the same ERP source after bilinear resampling through the registered 320² shear-fisheye (a=0.4, b=−0.3) ray map. Original 30-frame, 10 fps Figure 2 video.

The export checks every selected native frame against the flat source artwork, reprojects it using the archived corners, and requires byte-identical RGBA against the corresponding plane PNG in the paper repository. It also compares the decoded matching video frames against the native pixels (allowing video compression/resizing). All frame hashes, per-plane results and output checksums are in public/fig/method-figure2/provenance.json. The three input posters are lossless full-native-resolution frame 1. The frontend cards reuse the input posters.

The Correspondence Frontend cards play the same input clips and draw real tracks from RayCal's production feature frontend (RoMa v2 dense matches between consecutive frames, chained into tracks) on a canvas above them. The tracks were computed on the decoded input clips themselves, at the playback raster, so they align with the video pixel for pixel. Each `<id>-tracks.i16` holds 320 tracks drawn at random (seed 0) among the tracks observed in at least 6 frames: little-endian int16, shape [tracks, 30, 2], zero-based pixel-center coordinates ×16, −32768 where a track is not observed. The page follows the video's presented frame (requestVideoFrameCallback where available) and draws the supplementary-video style: tails over the last 14 frames growing in opacity and width toward the present, a dot with a white core at the current pixel, color from the first observation (cyan left, violet right). While only the poster is on screen it shows frame 1, matching the poster. The `frontend` block of provenance.json records the frontend settings, the input and raw-output hashes and the track counts. The ERP clip is detected as horizontally periodic; the renderer never joins two observations more than half a width apart.

## Reproduce

On the authorized KITTI data host, in the official sequence's image_02/data_rgb directory, collect these two files for the local proxy directory (the stream can be redirected to a local file over SSH):

    sha256sum $(printf '%010d.png ' {0..29}) > native.sha256
    ffmpeg -v error -nostdin -threads 2 -framerate 10 -i '%010d.png' -frames:v 30 -vf scale=700:700:flags=lanczos -c:v libx264 -threads 3 -pix_fmt yuv420p -crf 19 -movflags frag_keyframe+empty_moov -f mp4 - > source.mp4

Run tools/export-figure2-method.py with the four positional arguments described by --help. Use a new output directory; inspect the evidence before replacing any deployed assets. The exporter never edits the archive. These files were prepared for local review, not to authorize publication or change dataset licensing.

To regenerate the tracks after the input clips change, run `tools/figure2-roma-tracks.py` in two steps:

    # GPU, with the RayCal package, S_RoMaV2 and hydra importable; FFMPEG may name an ffmpeg binary
    python tools/figure2-roma-tracks.py track WORK_DIR
    # CPU, NumPy only: checks the input hashes, writes <id>-tracks.i16 and provenance.json
    python tools/figure2-roma-tracks.py export WORK_DIR

`track` decodes each `<id>-input.mp4` to lossless PNG frames and runs the frontend with `association.max_frames=30 association.frame_stride=1 association.chain_min_distance=12 association.chain_max_tracks=3000 association.chain_max_sigma_px=1.0` (seed 0). `export` refuses input clips whose hashes differ from those `track` and provenance.json recorded.
