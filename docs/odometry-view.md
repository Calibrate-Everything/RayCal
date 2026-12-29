# VO views and data contract

The visualizer and the CDF share a method key, not a denominator. Each row
has completion / total and the median over successful clips for the whole
camera group. Only its last cell depends on the clip. The CDF counts clips
at or below each threshold over **all** clips. Do not recompute ATE from
the projected or decimated preview points. GT path = recorded reference;
GT camera / official calibration = an input to VO, not that reference path.

- The export under `public/vo/groups` is in millimetres in the plane of the
  GT path. `gt` and `methods[key].xy` contain pairs. The Three.js viewer
  uses a movable orthographic camera and projects lines into transparent SVG.
  An orbit does not recover elevation. The scale bar is in the view plane.
- For spatial data add `clip.gt_xyz` and `clip.methods[key].xyz`, arrays of
  [x,y,z] **millimetres**, in the same aligned GT coordinate system per clip.
  Keep the same group, case, clip order, sample times and null tracking-loss
  suffixes as the 2D export. Include sample frame IDs in the handoff.
  Use the actual aligned positions, not the 2D projection padded with zeros.
  Retain existing XY as a fallback. No mixing 2D and 3D within one clip.
- Inspect by dragging. Shift-drag pans. Use the wheel or pinch to zoom.
  Home restores the fitted view. Manual inspection turns off cycling. Keyboard
  arrows and +/- work on the focused viewer. Reduced motion starts static.
- The default distortion group is a presentation choice in Odometry.astro.
  It does not change the method order, success criteria or data.
