import * as T from 'three';

const ELEVATION = .23;
const MIN_ZOOM = .72, MAX_ZOOM = 1.65;

/** A virtual sphere blended into a hyperbolic sheet, isotropic in CSS pixels. */
export function trackballPoint(x, y, bounds) {
  const radius = Math.max(1, Math.min(bounds.width, bounds.height) * .5);
  const u = (x - bounds.cx) / radius, v = (bounds.cy - y) / radius;
  const r2 = u*u + v*v;
  return new T.Vector3(u, v, r2 <= .5 ? Math.sqrt(1 - r2) : .5 / Math.sqrt(r2)).normalize();
}

/** One orientation for the globe and its camera body; each keeps its own framing. */
export function createAtlasObserver() {
  const rotation = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.atan(ELEVATION));
  const delta = new T.Quaternion();
  const cameras = new Map();
  let zoom = 1, sensorCamera;
  function syncSensor() {
    if (sensorCamera && sensorCamera.zoom !== zoom) {sensorCamera.zoom=zoom;sensorCamera.updateProjectionMatrix();}
  }

  function frame(camera, distance) {
    camera.position.set(0, 0, distance).applyQuaternion(rotation);
    camera.quaternion.copy(rotation);
    camera.updateMatrixWorld();
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
  }

  return {
    linkSensor(camera) {sensorCamera=camera;syncSensor();},
    resize(camera, distance) {
      const radius = distance * Math.hypot(1, ELEVATION);
      cameras.set(camera, radius);
      frame(camera, radius);
    },
    zoomBy(ratio) {
      const next = T.MathUtils.clamp(zoom * ratio, MIN_ZOOM, MAX_ZOOM);
      if (next === zoom) return false;
      zoom = next;syncSensor();
      for (const [camera, radius] of cameras) frame(camera, radius);
      return true;
    },
    begin(x, y, bounds, span, zoomOnly=false) {
      const start = trackballPoint(x, y, bounds);
      const initial = rotation.clone(), initialZoom = zoom;
      return (nextX, nextY, nextSpan) => {
        // Retain the grab point: the camera orbits opposite to the ball's
        // screen-space rotation. Derive every sample from the gesture start.
        delta.setFromUnitVectors(trackballPoint(nextX, nextY, bounds), start);
        if (!zoomOnly) rotation.multiplyQuaternions(initial, delta).normalize();
        if (span !== undefined && nextSpan !== undefined) {
          zoom = T.MathUtils.clamp(initialZoom * nextSpan / span, MIN_ZOOM, MAX_ZOOM);syncSensor();
        }
        for (const [camera, radius] of cameras) frame(camera, radius);
      };
    },
  };
}
