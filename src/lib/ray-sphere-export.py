"""Rebuild the two browser-sized camera examples; pass the known-positive input directory.
Requires Python + NumPy, ffmpeg, ffprobe. Reject unbound source footage or endpoints.
"""
import hashlib, json, subprocess, sys
from pathlib import Path
import numpy as np

root = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2] / "public/sphere"
out.mkdir(parents=True, exist_ok=True)
manifest = {}
for key, movie, take in [
    ("archviz", "archviz-exact.mp4", 120),
    ("replica", "replica-archive/replica-room1-pinhole-lossless.mp4", 120),
]:
    report = json.loads((root/f"{key}-raw/score.json").read_text())
    video, endpoint = root/movie, root/f"{key}-raw/native.npz"
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    assert sha(video) == report["source_video_sha256"]
    assert sha(endpoint) == report["endpoint_sha256"]
    with np.load(endpoint) as z:
        assert str(z["coordinate_convention"]) == "x-forward_y-left_z-up"
        valid, rays = z["valid_mask"].copy(), z["rays"].copy()
    assert valid.shape == (512, 512) and rays.shape == (512, 512, 3)
    assert valid.sum() == report["score"]["evaluated_prediction_pixels"]
    sample = np.r_[np.arange(0,512,4),511]
    idx = np.ix_(sample, sample)
    m = valid[idx]; d = rays[idx][m]
    assert np.max(np.abs(np.linalg.norm(d,axis=1)-1)) < 1e-6
    # A zero triple means outside the estimated sensor domain. Valid positions in
    # FLU are snorm16, row-major y then x, UVs reconstructed from these exact pixels.
    buf = np.zeros((len(sample),len(sample),3),dtype="<i2")
    buf[m] = np.round(d*32767)
    rec = buf[m].astype(float)
    rec /= np.linalg.norm(rec,axis=1)[:,None]
    qerr = np.rad2deg(np.arccos(np.clip((rec*d).sum(-1),-1,1))).max()
    assert qerr < 0.002
    buf.tofile(out/f"{key}.i16")
    cmd = ["ffmpeg","-y","-loglevel","error","-i",str(video)]
    subprocess.run(cmd+["-an","-frames:v",str(take),"-c:v","libx264","-crf","20","-pix_fmt","yuv420p","-movflags","+faststart",str(out/f"{key}.mp4")],check=True)
    subprocess.run(cmd+["-frames:v","1","-q:v","3",str(out/f"{key}.jpg")],check=True)
    info = json.loads(subprocess.check_output(["ffprobe","-loglevel","error","-select_streams","v:0","-show_entries","stream=width,height,nb_frames,r_frame_rate","-of","json",str(out/f"{key}.mp4")]))["streams"][0]
    assert info == {"width":512,"height":512,"r_frame_rate":"10/1","nb_frames":str(take)}
    manifest[key] = dict(sourceVideoSHA256=sha(video), nativeEndpointSHA256=sha(endpoint),
        displayFrames=[0,take-1], inputPixels=[512,512], decodedFrameRate="10/1",
        grid=[129,129], pixelSample="0,4,...,508,511 on both axes; top-left origin",
        coordinateConvention="forward/left/up; little-endian int16 / 32767; zero triple is masked",
        quantizationMaxDeg=qerr, calibratedPixels=int(valid.sum()), sourceCalibrationFrames=list(range(0,23,2)),
        returnedStatus=report["status"], fullResolutionMeanAngularErrorDeg=report["score"]["mean_angular_error_deg"],
        fullResolutionP90AngularErrorDeg=report["score"]["p90_angular_error_deg"])
(out/"provenance.json").write_text(json.dumps(manifest,indent=2)+"\n")
