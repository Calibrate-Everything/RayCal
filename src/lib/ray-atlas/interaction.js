import * as T from 'three';
import {nearestAtlasHit} from './pick-cache.js';

/**
 * installAtlasInteraction({zone, left, right, getField, getCapture, getPose,
 *   setPose, onPick, onClear, canPick?, onGesture?, orbitElement?})
 *
 * left/right are the existing {el, cam} viewports. getField() returns {mesh,w,h};
 * getCapture() returns {surf} (capture.js's sensor result). getPose() returns the
 * current world-space object quaternion. setPose(q) receives a fresh quaternion
 * and should synchronously apply it to left/center spins and the capture shader.
 * The observer cameras, flat capture mesh and cube texture never move.
 *
 * onPick({source, pinned, uv, direction, localPoint, pixel, marker}):
 *   source='sphere'|'capture'; direction is a unit THREE.Vector3 in field local
 *   (+X left,+Y up,+Z forward); uv is THREE.Vector2 (bottom-up); pixel={x,y}
 *   (0-based top-down); localPoint is the exact point on the field triangle.
 *   marker={kind:'surface'|'rim'|'hidden',ndc:THREE.Vector2|null} in left viewport.
 *   Paint the usual surface halo only for 'surface'; use a visibly distinct
 *   screen-space marker/readout for 'rim', not a halo on a different ray.
 * onClear() clears the selection. canPick defaults true (gate during dissolve).
 * onGesture(active) reports pointer press/release; setPose reports actual edits.
 * orbitElement defaults to left.el; use its size from drag start for every
 * input column, centered on the viewport where the gesture began. Label each
 * panel with data-viewport for dragging, and make zone keyboard-focusable.
 * Arrows orbit, Q/E (or Shift+Left/Right) roll, Home restores the initial pose,
 * Escape clears. Use touch-action:none on a drag surface for both touch axes;
 * pan-y preserves page scrolling and may cancel a vertical drag.
 *
 * Returns {clear, refresh, dispose, dragging} (dragging is true during pointer
 * ownership). clear() on family switch; refresh() after animating/applying pose
 * emits updated marker for current selection (or follow it externally using
 * atlasMarker(left.cam, field.mesh, pick.localPoint)).
 */

// Match the field's shell, not its dust cloud or the chord through a triangle.
const SHELL_RADIUS = .987;
const DRAG_SLOP = 4;
const STEP = .15;

function pointInViewport(el, x, y) {
  const b = el.getBoundingClientRect();
  return b.width > 0 && b.height > 0 && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom
    ? new T.Vector2(2 * (x - b.left) / b.width - 1, 1 - 2 * (y - b.top) / b.height)
    : null;
}

/** Sphere blended into a hyperbolic sheet, isotropic in CSS pixels. */
function trackballPoint(x, y, bounds) {
  const radius = Math.max(1, Math.min(bounds.width, bounds.height) * .5);
  const u = (x - bounds.cx) / radius, v = (bounds.cy - y) / radius;
  const r2 = u*u + v*v;
  return new T.Vector3(u, v, r2 <= .5 ? Math.sqrt(1 - r2) : .5 / Math.sqrt(r2)).normalize();
}

function inWorld(delta, basis, pose) {
  return basis.clone().multiply(delta).multiply(basis.clone().invert()).multiply(pose).normalize();
}

/**
 * Project the exact sampled point when it is in front of the globe. For an
 * occluded point, project the tangent point along its heading; it is a hint
 * about the hidden ray, NOT a second ray to use for capture lookup.
 */
export function atlasMarker(camera, mesh, localPoint, radius = SHELL_RADIUS) {
  camera.updateWorldMatrix(true, false);
  mesh.updateWorldMatrix(true, false);
  const eye = mesh.worldToLocal(camera.getWorldPosition(new T.Vector3()));
  const toward = localPoint.clone().sub(eye);
  const dist2 = toward.lengthSq();
  const nearest = dist2 > 0 ? T.MathUtils.clamp(-eye.dot(toward) / dist2, 0, 1) : 0;
  const occluded = nearest > 0 && eye.clone().addScaledVector(toward, nearest).lengthSq() < radius*radius - 1e-8;
  const project = point => {
    const p = mesh.localToWorld(point.clone()).project(camera);
    return new T.Vector2(p.x, p.y);
  };
  if (!occluded) return {kind:'surface', ndc:project(localPoint)};

  const distance = eye.length();
  const pole = eye.normalize();
  const heading = localPoint.clone().addScaledVector(pole, -localPoint.dot(pole));
  if (distance <= radius || heading.lengthSq() < 1e-12) return {kind:'hidden', ndc:null};
  const axial = radius*radius / distance;
  const tangent = pole.multiplyScalar(axial)
    .addScaledVector(heading.normalize(), Math.sqrt(radius*radius - axial*axial));
  return {kind:'rim', ndc:project(tangent)};
}

function withPixel(field, detail) {
  const {x,y} = detail.uv;
  return {...detail, pixel:{
    x:T.MathUtils.clamp(Math.floor(x * field.w), 0, field.w - 1),
    y:T.MathUtils.clamp(Math.floor((1 - y) * field.h), 0, field.h - 1),
  }};
}

export function installAtlasInteraction({
  zone, left, right, getField, getCapture, getPose, setPose, onPick, onClear,
  canPick = () => true, onGesture = () => {}, onSphereMotion = () => {}, onSphereLeave = () => {}, orbitElement = left.el,
}) {
  const raycaster = new T.Raycaster(), initial = getPose().clone();
  let pointer = null, selection = null;
  let previousMotion=null, hoverCursor=null;
  function stopMotion(){if(previousMotion)onSphereLeave();previousMotion=null}
  const ac = new AbortController();
  const on = (event, callback) => zone.addEventListener(event, callback, {signal:ac.signal});

  function hit(view, mesh, ndc, capture) {
    if (!mesh) return null;
    view.cam.updateWorldMatrix(true, false);
    mesh.updateWorldMatrix(true, false);
    raycaster.setFromCamera(ndc, view.cam);
    const point = nearestAtlasHit(raycaster,mesh);
    if (!point?.uv) return null;
    const localPoint = capture
      // The same vertex attribute and weights sampled by capture.js's shader.
      ? T.Triangle.getInterpolatedAttribute(mesh.geometry.attributes.ray,
        point.face.a, point.face.b, point.face.c, point.barycoord, new T.Vector3())
      : mesh.worldToLocal(point.point);
    return {uv:point.uv, localPoint, direction:localPoint.clone().normalize()};
  }

  function clear() {
    stopMotion();
    if (!selection) return;
    selection = null;
    onClear();
  }

  function refresh() {
    // Re-intersect AFTER the object pose update, even for a stationary pointer.
    // The adjacent camera-local unit directions already include relative motion.
    if(hoverCursor && !pointer && canPick() && pointInViewport(left.el,hoverCursor.clientX,hoverCursor.clientY)){
      probe(hoverCursor,false,true);return;
    }
    if (!selection) return;
    if (!canPick() || selection.field !== getField()) return clear();
    const {field, detail} = selection;
    const marker = atlasMarker(left.cam, field.mesh, detail.localPoint);
    // A hover belongs to the ray under the pointer; don't turn a sphere hover
    // into a rear indication when the original point is no longer visible.
    if (detail.source === 'sphere' && !detail.pinned && marker.kind !== 'surface') return clear();
    const old = selection.marker;
    if (old.kind === marker.kind &&
        (marker.ndc ? old.ndc.distanceToSquared(marker.ndc) < 1e-14 : true)) return;
    selection.marker = marker;
    onPick({...detail, marker});
  }

  function probe(e, pinned, driveFlow=false) {
    if (!canPick()){stopMotion();return clear()}
    const field = getField();
    if (!field) return clear();
    const l = pointInViewport(left.el, e.clientX, e.clientY);
    const r = l ? null : pointInViewport(right.el, e.clientX, e.clientY);
    const sampled = l ? hit(left, field.mesh, l, false) : r ? hit(right, getCapture()?.surf, r, true) : null;
    const source = l ? 'sphere' : 'capture';
    const marker = sampled && atlasMarker(left.cam, field.mesh, sampled.localPoint);
    if(!l || !sampled || marker?.kind!=='surface' || pinned)stopMotion();
    if (!sampled || (l && marker.kind !== 'surface')) {
      if (pinned || !selection?.detail.pinned) clear();
      return;
    }
    const detail = withPixel(field, {...sampled, source, pinned});
    // One sample per displayed frame in the rotating sphere frame, not per SDL/DOM event.
    if(driveFlow && !pinned && source==='sphere'){
      previousMotion=true;onSphereMotion(detail.direction);
    }
    selection = {field, detail, marker};
    onPick({...detail, marker});
  }

  function start(e) {
    if (pointer || e.isPrimary === false || e.button !== 0) return;
    stopMotion();hoverCursor=null;
    const panel = e.target.closest?.('[data-viewport]') ?? [left.el,right.el].find(el => el.contains(e.target));
    if (!panel || !zone.contains(panel) || !canPick()) return;
    // The same interpolated ray the capture fragment shader uses. Grab a
    // fixed world direction, not a screen-space trackball point.
    const sensor=panel===right.el?getCapture()?.surf:null;
    const ndc=sensor && pointInViewport(right.el,e.clientX,e.clientY);
    const grab=ndc && hit(right,sensor,ndc,true);
    if(panel===right.el&&!grab)return;
    const b = panel.getBoundingClientRect(), size = orbitElement.getBoundingClientRect();
    const bounds = {cx:b.left + b.width/2, cy:b.top + b.height/2, width:size.width, height:size.height};
    pointer = {sensor,anchor:grab?.direction.clone().applyQuaternion(getPose()),id:e.pointerId, x:e.clientX, y:e.clientY, lastX:e.clientX, lastY:e.clientY, moved:false,
      bounds, start:trackballPoint(e.clientX,e.clientY,bounds), pose:getPose().clone(),
      basis:left.cam.getWorldQuaternion(new T.Quaternion())};
    zone.setPointerCapture(e.pointerId);
    onGesture(true);
  }

  function drag(e) {
    const p = pointer;
    if (!p || p.id !== e.pointerId) return;
    if (!p.moved) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_SLOP) return;
      p.moved = true;
      if (!selection?.detail.pinned) clear();
    }
    if (e.clientX === p.lastX && e.clientY === p.lastY) return;
    p.lastX = e.clientX; p.lastY = e.clientY;
    if(p.sensor){
      if(!canPick()||getCapture()?.surf!==p.sensor)return;
      const ndc=pointInViewport(right.el,e.clientX,e.clientY);
      const ray=ndc && hit(right,p.sensor,ndc,true);
      if(!ray)return; // outside support (including the central mirror hole)
      const pose=getPose().clone(),world=ray.direction.applyQuaternion(pose);
      setPose(pose.premultiply(new T.Quaternion().setFromUnitVectors(world,p.anchor)).normalize());
      probe(e,false);
      return;
    }
    const next = trackballPoint(e.clientX,e.clientY,p.bounds);
    // Observer orbit is next→start (as in sphere-viewer); its inverse is the
    // rendered camera pose. Conjugate by the fixed observer's screen basis.
    const delta = new T.Quaternion().setFromUnitVectors(p.start, next);
    setPose(inWorld(delta, p.basis, p.pose));
    refresh();
  }

  function finish(e, commit) {
    if (!pointer || pointer.id !== e.pointerId) return;
    if (commit) drag(e); // Include a possibly coalesced final motion.
    const {moved, id} = pointer;
    pointer = null;
    if (zone.hasPointerCapture(id)) zone.releasePointerCapture(id);
    onGesture(false);
    if(commit && e.pointerType==='mouse'){
      hoverCursor={clientX:e.clientX,clientY:e.clientY};
      probe(hoverCursor,false);
    }else if (commit && !moved) probe(e, true);
  }

  on('pointerover',e=>{if(!pointer && !e.buttons && e.pointerType==='mouse')hoverCursor={clientX:e.clientX,clientY:e.clientY}});
  on('pointerdown', start);
  on('pointermove', e => {
    if (pointer) drag(e);
    else if (!e.buttons && (e.pointerType === 'mouse' || e.pointerType === 'pen')) {hoverCursor={clientX:e.clientX,clientY:e.clientY};probe(e,false)}
  });
  on('pointerup', e => finish(e, true));
  on('pointercancel', e => finish(e, false));
  on('lostpointercapture', e => finish(e, false));
  on('pointerleave', () => {hoverCursor=null;stopMotion();if (!pointer && !selection?.detail.pinned) clear();});
  on('keydown', e => {
    if (e.target !== zone || e.altKey || e.ctrlKey || e.metaKey || pointer) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {hoverCursor=null;if (selection) {e.preventDefault();clear();} return;}
    if (k === 'home') {
      e.preventDefault();
      setPose(initial.clone());
      refresh();
      return;
    }
    const roll = k === 'q' || k === 'e' || e.shiftKey && (k === 'arrowleft' || k === 'arrowright');
    let axis, sign;
    if (roll) {axis = new T.Vector3(0,0,1);sign = k === 'q' || k === 'arrowleft' ? 1 : -1;}
    else if (k === 'arrowleft' || k === 'arrowright') {axis = new T.Vector3(0,1,0);sign = k === 'arrowleft' ? -1 : 1;}
    else if (k === 'arrowup' || k === 'arrowdown') {axis = new T.Vector3(1,0,0);sign = k === 'arrowup' ? -1 : 1;}
    else return;
    e.preventDefault();
    if (!selection?.detail.pinned) clear();
    const delta = new T.Quaternion().setFromAxisAngle(axis, sign * STEP);
    setPose(inWorld(delta, left.cam.getWorldQuaternion(new T.Quaternion()), getPose()));
    refresh();
  });
  return {
    clear, refresh, get dragging() {return pointer !== null;},
    dispose() {
      if (pointer) finish({pointerId:pointer.id}, false);
      ac.abort();
      clear();
    },
  };
}
