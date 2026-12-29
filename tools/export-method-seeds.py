"""Run with Spherical-Calibration's Python, passing its checkout as argv[1].
Regenerate bounded candidates on the original mask and periodic candidates on a 2:1 domain.
The returned map and video are already exported by src/lib/ray-sphere-export.py.
"""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import torch
import yaml

repo = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(repo / "src"))
from spherical_calibration.domain import ImageDomain
from spherical_calibration.initialization.search import ReferenceSearchInitializer

out = Path(__file__).resolve().parents[1] / "public/sphere/method"
out.mkdir(exist_ok=True)
provenance = json.loads((out.parent / "provenance.json").read_text())["archviz"]
endpoint = repo / ".artifacts/s4-production-video/recovery/known-positive/archviz-raw/native.npz"
assert hashlib.sha256(endpoint.read_bytes()).hexdigest() == provenance["nativeEndpointSHA256"]
with np.load(endpoint) as src:
    mask = src["valid_mask"]
domain = ImageDomain.rectangular(*mask.shape, mask=torch.tensor(mask))
config = yaml.safe_load((repo / "src/spherical_calibration/config/initialization/search.yaml").read_text())
search = ReferenceSearchInitializer(rectilinear_spreads_deg=config["rectilinear_spreads_deg"])
sample = np.r_[np.arange(0, 512, 4), 511]
idx = np.ix_(sample, sample)
valid = mask[idx]
records = []
for seed in search.candidates:
    field = seed.initialize(None, domain, None).reference_rays.reshape(512,512,3).numpy()[idx]
    assert np.allclose(np.linalg.norm(field[valid],axis=1),1)
    buf = np.zeros((129,129,3),dtype="<i2")
    buf[valid] = np.round(field[valid]*32767)
    file = f"{seed.projection}-{seed.half_angle_deg:g}.i16"
    buf.tofile(out/file)
    records.append(dict(projection=seed.projection,halfAngleDeg=seed.half_angle_deg,file=file,sha256=hashlib.sha256(buf.tobytes()).hexdigest()))
# The solver selects a separate bank for domains which wrap horizontally.
wrap = ImageDomain.rectangular(256,512,periodic_x=True)
xx=np.r_[np.arange(0,512,4),511]
yy=np.r_[np.arange(0,256,4),255]
for seed in search.periodic_candidates:
    field=seed.initialize(None,wrap,None).reference_rays.reshape(256,512,3).numpy()[np.ix_(yy,xx)]
    assert np.allclose(np.linalg.norm(field,axis=-1),1)
    buf=np.rint(field*32767).astype("<i2")
    file=f"cylindrical-{seed.half_angle_deg:g}.i16"
    buf.tofile(out/file)
    records.append(dict(projection=seed.projection,halfAngleDeg=seed.half_angle_deg,file=file,
                        grid=dict(pixels=[512,256],x=xx.tolist(),y=yy.tolist()),sha256=hashlib.sha256(buf.tobytes()).hexdigest()))
(out / "provenance.json").write_text(json.dumps(dict(
    initializerCommit=subprocess.check_output(["git","-C",repo,"rev-parse","HEAD"],text=True).strip(),
    initializer="src/spherical_calibration/initialization/generic.py",
    caption="Bounded candidates on the exported sensor mask; periodic candidates on a 2:1 horizontally wrapping grid. Not recorded screening iterations.",
    nativeEndpointSHA256=provenance["nativeEndpointSHA256"], seeds=records),indent=2)+"\n")
