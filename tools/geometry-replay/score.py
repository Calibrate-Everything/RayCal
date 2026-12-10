"""Score a calibration artifact against reference rays with the benchmark scorer.

The artifact's forward/left/up rays are converted to OpenCV axes and scored by
``score_rays`` (one global rotation fitted over the reference support).

Usage: PYTHONPATH=<checkout with experiments.baselines.scoring>/src python score.py ARTIFACT.npz REFERENCE_RAYS.npz OUT.json
"""
import json
import sys
from pathlib import Path

import numpy as np
from spherical_calibration.experiments.baselines.scoring import score_rays

artifact, reference, out = map(Path, sys.argv[1:4])
ref = np.load(reference)
H, W = ref["rays"].shape[:2]
art = np.load(artifact, allow_pickle=False)
assert str(art['coordinate_convention']) == 'x-forward_y-left_z-up'
r = art['rays'].reshape(H, W, 3).astype(np.float64)
p = np.stack((-r[..., 1], -r[..., 2], r[..., 0]), -1)
n = np.linalg.norm(p, axis=-1, keepdims=True)
ok = np.isfinite(p).all(-1) & (n[..., 0] > 0)
p = np.where(ok[..., None], p / np.where(n > 0, n, 1), 0.0)
s = score_rays(p, ok, ref["rays"].astype(np.float64), ref["support"].astype(bool))
out.write_text(json.dumps(s, indent=1, default=str))
print({k: s[k] for k in ("mean_angular_error_deg", "p90_angular_error_deg") if k in s})
