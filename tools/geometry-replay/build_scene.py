"""Turn recorded production solves into a spherical_calibration.scene.v1 recording.

Usage: python build_scene.py OUT.npz MAX_STATES ARTIFACT.npz RUN_DIR [RUN_DIR ...]

ARTIFACT.npz is the delivered calibration; only its valid_mask is read, to mark
which display-grid pixels lie in the calibrated image domain (pixel_valid).

Each RUN_DIR is a RayParameterTrace directory written by run.py (with the
record_harness display files). Runs are concatenated in the given order on one
optimization clock. Only states that differ from the previous kept state are
eligible (initial states, accepted trials, admissions). At most MAX_STATES are
kept: the first and last state of every solver call, the rest spaced evenly in
the accumulated change of the logarithm of the solver cost. No GT is read.
"""
import io
import json
import sys
from pathlib import Path

import numpy as np
from spherical_calibration.visualization._render.sphere import pixel_colors
from spherical_calibration.visualization.scene import SceneRecording
from spherical_calibration.visualization.scene import observation_membership

out, limit, artifact = Path(sys.argv[1]), int(sys.argv[2]), Path(sys.argv[3])
runs = [Path(p) for p in sys.argv[4:]]

states = []  # (run, event index, event json, display arrays)
trial_offset = 0
time_offset = 0.0
context = None
observed_rows = []
global_index = 0
for r, run in enumerate(runs):
    ctx = np.load(run / "display-context.npz")
    if context is None:
        context = {k: ctx[k] for k in ctx.files}
    else:
        for k in ("selected_frames", "grid_y", "grid_x", "height", "width"):
            assert np.array_equal(context[k], ctx[k]), k
    observed_rows.append((ctx["track_id"], ctx["frame_id"], ctx["visible"]))
    events = sorted(run.glob("event-*.json"))
    last_time = 0.0
    trials = 0
    for i, path in enumerate(events):
        event = json.loads(path.read_text())
        assert event["event_index"] == i
        trials = event["cumulative_emitted_trials"]
        last_time = event["cumulative_elapsed_seconds"]
        z = np.load(run / f"display-{i:06d}.npz")
        states.append(dict(
            run=r, run_dir=str(run), event=i, source_index=global_index,
            kind=event["kind"], outcome=event.get("outcome"),
            trial=trial_offset + trials, wall=time_offset + last_time,
            cost=event["current_cost"],
            rays=z["rays"].astype(np.float64), rotations=z["rotations"], centers=z["centers"],
            points=z["points"], track_ids=z["track_ids"],
            residual=float(z["residual_deg_median"]) if "residual_deg_median" in z.files else None,
        ))
        global_index += 1
    trial_offset += trials
    time_offset += last_time

# Keep only states whose geometry differs from the previously kept one.
kept = [states[0]]
for s in states[1:]:
    p = kept[-1]
    same = (np.array_equal(s["track_ids"], p["track_ids"]) and np.array_equal(s["rays"], p["rays"])
            and np.array_equal(s["centers"], p["centers"]) and np.array_equal(s["points"], p["points"])
            and np.array_equal(s["rotations"], p["rotations"]))
    if not same:
        kept.append(s)
if kept[-1] is not states[-1]:
    # The delivered final state is identical to the last kept one; label it as such.
    kept[-1] = dict(kept[-1], trial=states[-1]["trial"], wall=states[-1]["wall"],
                    source_index=states[-1]["source_index"], kind=states[-1]["kind"])

# Progress = accumulated |change of log solver cost| within each solver call;
# states are spaced evenly in it, and every call's first and last state is kept.
progress = np.r_[0.0, np.cumsum([
    abs(np.log(b["cost"]) - np.log(a["cost"])) if a["run"] == b["run"] else 0.0
    for a, b in zip(kept[:-1], kept[1:])])]
boundaries = {k for k in range(len(kept))
              if k == 0 or k == len(kept) - 1 or kept[k]["run"] != kept[k - 1]["run"]
              or kept[k]["run"] != kept[k + 1]["run"]}
if len(kept) > limit:
    targets = np.linspace(0, progress[-1], limit)
    chosen = sorted({int(np.argmin(np.abs(progress - t))) for t in targets} | boundaries)
    while len(chosen) > limit:  # drop interior states with the smallest progress gap
        gaps = [(progress[chosen[k + 1]] - progress[chosen[k - 1]], k) for k in range(1, len(chosen) - 1) if chosen[k] not in boundaries]
        chosen.pop(min(gaps)[1])
    # Fill duplicates (several targets on one state) where the progress gap is largest.
    while len(chosen) < limit:
        gaps = [(progress[chosen[k + 1]] - progress[chosen[k]], chosen[k + 1] - chosen[k], k)
                for k in range(len(chosen) - 1) if chosen[k + 1] - chosen[k] > 1]
        if not gaps:
            break
        _, _, k = max(gaps)
        chosen.insert(k + 1, (chosen[k] + chosen[k + 1]) // 2)
    selected = [kept[k] for k in chosen]
else:
    selected = kept

track_ids = np.unique(np.concatenate([s["track_ids"] for s in selected]))
S, N = len(selected), len(track_ids)
points = np.full((S, N, 3), np.nan)
active = np.zeros((S, N), bool)
for k, s in enumerate(selected):
    cols = np.searchsorted(track_ids, s["track_ids"])
    points[k, cols] = s["points"]
    active[k, cols] = True
frames = context["selected_frames"]
frame_count = int(context["frame_count"])
observed = np.zeros((frame_count, N), bool)
for tid, fid, vis in observed_rows:
    observed |= observation_membership(track_ids, frame_count, tid, fid, vis)
ys, xs = context["grid_y"], context["grid_x"]
H, W = int(context["height"]), int(context["width"])
rays = np.stack([s["rays"] for s in selected]).astype(np.float32)
rays /= np.linalg.norm(rays, axis=-1, keepdims=True)
arrays = dict(
    schema=np.array("spherical_calibration.scene.v1"),
    current_rays=rays,
    rotations=np.stack([s["rotations"] for s in selected]),
    centers=np.stack([s["centers"] for s in selected]),
    points=points, active=active, track_ids=track_ids,
    frame_ids=frames, source_frame_count=np.array(frame_count), observed=observed,
    estimated_camera_to_display=np.eye(3),
    pixel_colors=pixel_colors(H, W)[ys][:, xs].reshape(-1, 3),
    pixel_shape=np.array([len(ys), len(xs)]),
    pixel_valid=np.load(artifact, allow_pickle=False)["valid_mask"].astype(bool)[ys][:, xs].reshape(-1),
    texture_uv=np.stack(np.meshgrid(xs / (W - 1), 1 - ys / (H - 1)), axis=-1).reshape(-1, 2),
    trial=np.array([s["trial"] for s in selected]),
    wall_seconds=np.array([s["wall"] for s in selected]),
    source_state_indices=np.array([s["source_index"] for s in selected]),
    source_run=np.array([s["run"] for s in selected]),
    source_event=np.array([s["event"] for s in selected]),
    cost=np.array([s["cost"] for s in selected]),
    source_timestamps=np.arange(frame_count) / float(context["fps"]),
    status=np.array("Recorded production solve; see manifest"),
)
SceneRecording(arrays)
buffer = io.BytesIO()
np.savez_compressed(buffer, **arrays)
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(buffer.getvalue())
import hashlib
manifest = dict(
    runs=[str(r) for r in runs], saved_states=len(states), distinct_states=len(kept),
    selected_states=S, total_trials=int(states[-1]["trial"]), landmarks=int(N),
    final_active=int(active[-1].sum()), first_active=int(active[0].sum()),
    final_residual_deg_median=next((s["residual"] for s in reversed(states) if s["residual"] is not None), None),
    first_residual_deg_median=states[0]["residual"],
    final_cost=states[-1]["cost"], first_cost=states[0]["cost"],
    wall_seconds=float(states[-1]["wall"]),
    scene_sha256=hashlib.sha256(out.read_bytes()).hexdigest(),
)
out.with_suffix(".json").write_text(json.dumps(manifest, indent=1))
print(json.dumps(manifest, indent=1))
