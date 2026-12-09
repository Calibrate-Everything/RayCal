# Figure 2 input and track clips (local redesign)

The paper's fig/pipeline.tex includes architecture-clear-isolated.pdf. Its HTML source selects three timelines: fisheye, ERP, c019. In the archived calibration-architecture-glass-v2-20261111 directory, prepare.py preserves the KITTI frames and render_video.py makes the TartanAir clips, records plane corners, then perspective-transforms all nine native frames for presentation. They are frames 1, 9 and 22 (zero based) of each sequence. The Figure 2 input does not include the old CarWelding or pinhole demonstrations.

- Fisheye: KITTI-360 drive 2013_05_28_drive_0000_sync, left fisheye image_02/data_rgb, frames 0–29. 1400² native pixels; 700² high-quality uncropped playback proxy, nominal 10 fps. The archived calibration-architecture-real-20261110/data contains the three original paper-frame PNGs, the official per-frame timestamps and original file hashes.
- ERP: TartanAir V2 AbandonedFactory/Data_hard/P000, virtual full-sphere equirectangular render from six synchronized faces. 1024×512, original 30-frame Figure 2 video, 10 fps.
- c019: the same ERP source after bilinear resampling through the registered 320² shear-fisheye (a=0.4, b=−0.3) ray map. Original 30-frame, 10 fps Figure 2 video.

The export checks every selected native frame against the flat source artwork, reprojects it using the archived corners, and requires byte-identical RGBA against the corresponding plane PNG in the paper repository. It also compares the decoded matching video frames against the native pixels (allowing video compression/resizing). All frame hashes, per-plane results and output checksums are in public/fig/method-figure2/provenance.json. The three input posters are lossless full-native-resolution frame 1. The tracks posters show frame 9.

Tracking is recomputed from each actual input clip. XYs are saved in per-camera NPZ files with frame and track IDs at the playback raster size, top-left origin. This is forward/backward-filtered pyramidal Lucas–Kanade, not an archived RoMa or BA result. Do not combine these input textures with old CarWelding calibration fields.

## Reproduce

On the authorized KITTI data host, in the official sequence's image_02/data_rgb directory, collect these two files for the local proxy directory (the stream can be redirected to a local file over SSH):

    sha256sum $(printf '%010d.png ' {0..29}) > native.sha256
    ffmpeg -v error -nostdin -threads 2 -framerate 10 -i '%010d.png' -frames:v 30 -vf scale=700:700:flags=lanczos -c:v libx264 -threads 3 -pix_fmt yuv420p -crf 19 -movflags frag_keyframe+empty_moov -f mp4 - > source.mp4

Run tools/export-figure2-method.py with the four positional arguments described by --help. Use a new output directory; inspect the evidence before replacing any deployed assets. The exporter never edits the archive. These files were prepared for local review, not to authorize publication or change dataset licensing.

To redraw the current blue trails without re-estimating the tracks, run `python tools/restyle-figure2-tracks.py`. It checks the hashes of the source clips and measured XY arrays before rendering. Every live measured ID is shown. A white ring leaves the feature at its center visible; the pale-blue path connects up to 16 consecutive same-ID observations at 10 fps. Opacity falls with sample age, not distance. A lost track disappears; there is no extrapolation or bridging across gaps.
