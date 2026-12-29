"""Calibrate one clip with the production pipeline while recording every LM event.

Usage: python run.py IMAGES_DIR OUT_DIR [hydra overrides ...]
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import record_harness  # noqa: F401,E402  (installs the read-only observer)

from spherical_calibration.api import calibrate  # noqa: E402

images, out = Path(sys.argv[1]), Path(sys.argv[2])
extra = sys.argv[3:]
out.mkdir(parents=True, exist_ok=True)
count = len(sorted(p for p in images.iterdir() if p.suffix.lower() in {".png", ".jpg"}))
overrides = [
    *extra,
    f"+optimization.trajectory_directory={out / 'traces'}",
    "association.start_frame=0",
    "association.frame_stride=1",
    f"association.max_frames={count}",
    f"optimization.window_size={count}",
]
start = time.time()
artifact = calibrate(images, overrides=overrides)
artifact.save(out / "artifact.npz")
stages = artifact.diagnostics.get("stages", {})
opt = stages.get("optimization", {}) if isinstance(stages, dict) else {}
(out / "run.json").write_text(json.dumps(dict(
    images=str(images), frames=count, overrides=overrides, seconds=time.time() - start,
    final_data=opt.get("final_data"),
    solver={k: v for k, v in (opt.get("continuous_solver") or {}).items()
            if isinstance(v, (int, float, str, bool)) or v is None},
), indent=1, default=str))
print("done", out, time.time() - start)
