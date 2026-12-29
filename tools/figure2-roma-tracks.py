"""Real RoMa v2 chained tracks for the Figure 2 "Correspondence Frontend" cards.

Two steps; see tools/method-figure2.md.

  track WORK   GPU. Decode each public/fig/method-figure2/<id>-input.mp4 to lossless
               PNG frames at the playback raster and run the production feature
               frontend (RoMa v2 chained tracks) on them. Needs the RayCal package,
               S_RoMaV2 and hydra on PYTHONPATH. Writes WORK/<id>-roma.npz + WORK/<id>-roma.json.
  export WORK  CPU, NumPy only. Checks the input-clip hashes recorded by `track`,
               keeps the displayed subset and writes public/fig/method-figure2/<id>-tracks.i16
               plus the `frontend` block of provenance.json.

Display file <id>-tracks.i16: little-endian int16, shape [tracks, frames, 2], pixel
coordinates x16 at the playback raster (top-left origin, integer-centered pixels);
-32768 marks a frame where the track is not observed. The page derives each track's
colour from its first observation, as the supplementary video does.
"""
import argparse, hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
MEDIA = HERE.parent / 'public/fig/method-figure2'
CLIPS = ('fisheye', 'erp', 'c019')
FRAMES = 30
OVERRIDES = ['association.device=cuda', 'runtime.seed=0', 'association.max_frames=30',
             'association.frame_stride=1', 'association.chain_min_distance=12',
             'association.chain_max_tracks=3000', 'association.chain_max_sigma_px=1.0']
SHOWN, MIN_FRAMES, SEED, SCALE, MISSING = 320, 6, 0, 16, -32768
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()


def decode(video, out, ffmpeg):
    subprocess.run([ffmpeg, '-nostdin', '-v', 'error', '-i', str(video), '-vsync', '0',
                    '-pix_fmt', 'rgb24', str(out / '%06d.png')], check=True)
    frames = sorted(out.glob('*.png'))
    assert len(frames) == FRAMES, (video, len(frames))
    return frames


def track(work):
    from hydra.utils import instantiate
    from spherical_calibration.configuration import load_config
    from spherical_calibration.data.video import VideoSource
    work.mkdir(parents=True, exist_ok=True)
    ffmpeg = os.environ.get('FFMPEG', 'ffmpeg')
    import spherical_calibration
    git = ['git', '-C', str(Path(spherical_calibration.__file__).resolve().parents[2])]
    source = dict(commit=subprocess.run(git + ['rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip(),
                  modified=subprocess.run(git + ['status', '--porcelain', '--', 'src'], capture_output=True,
                                          text=True).stdout.split('\n')[:-1])
    pipeline = instantiate(load_config(overrides=OVERRIDES).pipeline)
    for clip in CLIPS:
        video = MEDIA / f'{clip}-input.mp4'
        with tempfile.TemporaryDirectory(dir=work) as tmp:
            frames = decode(video, Path(tmp), ffmpeg)
            frame_sha = [sha(p) for p in frames]
            pipeline.runtime.seed_all()
            result = pipeline.feature_frontend.process(VideoSource.from_path(tmp, require_exists=True),
                                                       runtime=pipeline.runtime)
        tr, meta = result.tracks, result.video_metadata
        keep = tr.visible.bool()
        _, ids = np.unique(tr.track_id[keep].long().numpy(), return_inverse=True)
        np.savez_compressed(work / f'{clip}-roma.npz', track_id=ids, frame_id=tr.frame_id[keep].long().numpy(),
                            pixel_xy=tr.pixel_xy[keep].double().numpy(), confidence=tr.confidence[keep].double().numpy(),
                            covariance=tr.covariance[keep].double().numpy())
        diag = {k: v for k, v in result.diagnostics.items() if isinstance(v, (bool, int, float, str, type(None)))}
        info = dict(input=video.name, inputSHA256=sha(video), decodedFramePngSHA256=frame_sha,
                    size=[int(meta.width), int(meta.height)], frames=int(meta.frame_count),
                    tracks=int(ids.max() + 1) if len(ids) else 0, observations=int(keep.sum()),
                    overrides=OVERRIDES, frontendSource=source, diagnostics=diag)
        (work / f'{clip}-roma.json').write_text(json.dumps(info, indent=2) + '\n')
        print(clip, info['tracks'], info['observations'], diag.get('horizontal_wrap'), flush=True)


def export(work):
    provenance = MEDIA / 'provenance.json'
    proof = json.loads(provenance.read_text())
    block = dict(frontend='RayCal production feature frontend: RoMa v2 dense matching, chained tracks',
                 overrides=OVERRIDES, display=f'{SHOWN} tracks drawn at random (seed {SEED}) among tracks observed '
                 f'in at least {MIN_FRAMES} frames; tails span the last 14 frames; colour follows the first '
                 'observation (left to right, then top to bottom)', format=' '.join(__doc__.split('Display file ')[1].split()),
                 cameras={})
    for clip in CLIPS:
        video = MEDIA / f'{clip}-input.mp4'
        info = json.loads((work / f'{clip}-roma.json').read_text())
        assert sha(video) == info['inputSHA256'] == proof['cameras'][clip]['exports'][video.name], clip
        assert info['size'] == proof['cameras'][clip]['clipSize'] and info['frames'] == FRAMES, clip
        raw = work / f'{clip}-roma.npz'
        with np.load(raw) as z:
            ids, fid, xy = z['track_id'], z['frame_id'], z['pixel_xy']
        dense = np.full((int(ids.max()) + 1, FRAMES, 2), np.nan)
        dense[ids, fid] = xy
        alive = np.isfinite(dense[..., 0]).sum(1)
        rows = np.flatnonzero(alive >= MIN_FRAMES)
        if len(rows) > SHOWN:
            rows = np.sort(np.random.default_rng(SEED).choice(rows, SHOWN, replace=False))
        packed = np.where(np.isfinite(dense[rows]), np.rint(dense[rows] * SCALE), MISSING)
        assert packed.max() < 32768
        out = MEDIA / f'{clip}-tracks.i16'
        out.write_bytes(packed.astype('<i2').tobytes())
        w, h = info['size']
        seam = [abs(a[0] - b[0]) > w / 2 for t in dense[rows] for a, b in zip(t[:-1], t[1:])
                if np.isfinite(a[0]) and np.isfinite(b[0])]
        block['cameras'][clip] = dict(
            input=video.name, inputSHA256=info['inputSHA256'], rawSHA256=sha(raw),
            frontendSource=info.get('frontendSource'), roma=info['diagnostics'].get('source_commit'),
            horizontalWrap=info['diagnostics'].get('horizontal_wrap'), tracks=info['tracks'],
            observations=info['observations'], tracksObservedInAtLeast6Frames=int((alive >= MIN_FRAMES).sum()),
            shown=len(rows), seamCrossingSteps=int(sum(seam)),
            perFrameShown=[int(v) for v in np.isfinite(dense[rows, :, 0]).sum(0)], export=out.name, exportSHA256=sha(out))
        print(clip, json.dumps({k: v for k, v in block['cameras'][clip].items() if k != 'perFrameShown'}))
    proof.pop('flow', None)
    for cam in proof['cameras'].values():
        cam.pop('tracking', None)
        for stale in [k for k in cam['exports'] if k.endswith(('-tracks.mp4', '-tracks.webp', '-observations.npz'))]:
            cam['exports'].pop(stale)
    proof['frontend'] = block
    provenance.write_text(json.dumps(proof, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('step', choices=['track', 'export'])
    parser.add_argument('work', type=Path, help='directory for raw frontend output')
    a = parser.parse_args()
    (track if a.step == 'track' else export)(a.work.resolve())
