"""Observe the production Schur-LM solve and save decoded display geometry.

Importing this module wraps RayParameterTrace so that, besides the solver's own
per-event state files, every event of a non-screening solve also writes
``display-NNNNNN.npz`` next to it: world-to-camera rotations, camera centers and
landmark positions decoded with the solver's own ``state`` closure, the ray map
on a fixed display grid, and (for initial/final events) the median angular
residual of the current support. Nothing is written back to the solver; the
decode only reads the live closure variables of ``_optimize_selection``.
"""
from __future__ import annotations

import inspect
import json
import os
import threading
from pathlib import Path

import numpy as np
import torch

from spherical_calibration.solvers.ray_parameter_trace import RayParameterTrace

# Display grid spacing in sensor pixels (endpoint-inclusive).
STEP_PX = int(os.environ.get("SC_DISPLAY_STEP", "8"))
_orig_init = RayParameterTrace.__init__
_orig_record = RayParameterTrace.record


def _ba_locals() -> dict:
    frame = inspect.currentframe()
    while frame is not None:
        if frame.f_code.co_name == "_optimize_selection":
            values = frame.f_locals
            if "state" in values and "anchor_uv" in values:
                return values
        frame = frame.f_back
    raise RuntimeError("no enclosing _optimize_selection frame")


def _grid(height: int, width: int) -> tuple[np.ndarray, np.ndarray]:
    ys = np.unique(np.r_[np.arange(0, height, STEP_PX), height - 1])
    xs = np.unique(np.r_[np.arange(0, width, STEP_PX), width - 1])
    return ys, xs


def _init(self, parent, field, observation_pixels):
    _orig_init(self, parent, field, observation_pixels)
    stack = [record.function for record in inspect.stack(0)]
    self._display = "_select_start" not in stack
    self._context_saved = False
    (self.directory / "harness.json").write_text(
        json.dumps(
            dict(display=self._display, thread=threading.current_thread().name,
                 stack=stack[:40]),
            indent=1,
        )
    )


def _record(self, event, coefficients, global_values, landmarks, observation_rows,
            active_track_ids):
    _orig_record(self, event, coefficients, global_values, landmarks,
                 observation_rows, active_track_ids)
    if not getattr(self, "_display", False):
        return
    index = self.events - 1
    L = _ba_locals()
    if L.get("intrinsic_current") is not None:
        raise RuntimeError("intrinsic current camera decode is not implemented")
    problem = L["problem"]
    metadata = problem.associations.video_metadata
    field = problem.ray_field
    with torch.no_grad():
        frames = int(L["frame_count"])
        pose = 3 * (frames - 1)
        g = global_values.detach()
        rotation_raw = g[g.numel() - 2 * pose : g.numel() - pose].reshape(-1, 3)
        center_raw = g[g.numel() - pose :].reshape(-1, 3)
        depth_raw = L["raw_from_packed"](landmarks.detach())
        rotations, centers, inverse_depth = L["state"](rotation_raw, center_raw, depth_raw)
        call = lambda uv: torch.func.functional_call(
            field, {"coefficients": coefficients.detach()}, (uv,))
        anchor_frame = L["anchor_frame"]
        bearing = call(L["anchor_uv"])
        world = torch.einsum("nij,nj->ni", rotations[anchor_frame].transpose(-1, -2), bearing)
        points = centers[anchor_frame] + world / inverse_depth[:, None]
        if points.shape[0] != len(active_track_ids):
            raise RuntimeError(f"landmark count {points.shape[0]} != {len(active_track_ids)}")
        height, width = int(metadata.height), int(metadata.width)
        ys, xs = _grid(height, width)
        yy, xx = np.meshgrid(ys, xs, indexing="ij")
        pixels = torch.from_numpy(np.stack((xx, yy), -1).reshape(-1, 2).astype(np.float64))
        uv = metadata.pixel_to_normalized(pixels.to(coefficients))
        rays = call(uv)
        rays = rays / torch.linalg.vector_norm(rays, dim=-1, keepdim=True)
        out = dict(
            kind=np.array(event.kind), iteration=np.array(event.iteration),
            accepted_steps=np.array(event.accepted_steps),
            current_cost=np.array(event.current_cost),
            outcome=np.array(event.outcome or ""),
            elapsed_seconds=np.array(event.elapsed_seconds),
            stage_index=np.array(self.stage),
            rotations=rotations.cpu().numpy(), centers=centers.cpu().numpy(),
            points=points.cpu().numpy(), track_ids=np.asarray(active_track_ids, np.int64),
            rays=rays.cpu().numpy().astype(np.float32),
        )
        if event.kind in ("initial", "final"):
            observed = call(L["uv"])
            camera = torch.einsum(
                "nij,nj->ni", rotations[L["frame_index"]],
                points[L["landmark_index"]] - centers[L["frame_index"]])
            cosine = (torch.nn.functional.normalize(camera, dim=-1)
                      * torch.nn.functional.normalize(observed, dim=-1)).sum(-1)
            angle = torch.rad2deg(torch.arccos(cosine.clamp(-1, 1)))
            non_anchor = L["non_anchor"]
            angle = angle[non_anchor]
            out["residual_deg_median"] = np.array(float(angle.median()))
            out["residual_deg_p90"] = np.array(float(torch.quantile(angle, 0.9)))
            out["residual_count"] = np.array(int(angle.numel()))
        np.savez_compressed(self.directory / f"display-{index:06d}.npz", **out)
        if not self._context_saved:
            tracks = problem.associations.tracks
            np.savez_compressed(
                self.directory / "display-context.npz",
                selected_frames=np.asarray(L["selected_frames"], np.int64),
                grid_y=ys, grid_x=xs, height=np.array(height), width=np.array(width),
                fps=np.array(float(getattr(metadata, "fps", 10.0) or 10.0)),
                frame_count=np.array(int(metadata.frame_count)),
                track_id=tracks.track_id.cpu().numpy(),
                frame_id=tracks.frame_id.cpu().numpy(),
                visible=tracks.visible.cpu().numpy(),
                pixel_xy=tracks.pixel_xy.cpu().numpy(),
            )
            self._context_saved = True


RayParameterTrace.__init__ = _init
RayParameterTrace.record = _record
