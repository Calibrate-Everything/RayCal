import * as T from 'three';
import { createFocus } from './focus.js';
import './transition.css';

export const transitionDuration = 1.56; // seconds
export const transitionBlur = phase => {
  const p=T.MathUtils.clamp(phase,0,1);
  // Soft shoulder at peak defocus; preserve the native-frame ease at the ends.
  const wave=Math.sin(Math.PI*p)**1.35;
  return wave+.48*wave*wave*(1-wave);
};

/**
 * One per column: after setting renderer DPR call resize(el.clientWidth, el.clientHeight)
 * instead of renderer.setSize. Continue computing camera.aspect and pointer NDC from
 * the original element, NOT the expanded canvas. The source camera is never mutated.
 *
 * render(scene, camera, phase, time, selectCase, from, to): selector only toggles
 * visibilities (and may run more than once); it leaves the destination selected
 * from midpoint onward. Prepare both cases' shader uniforms/poses before render.
 * Pass phase >= 1 for the ordinary sharp frame. Finish the current from→to pair
 * before starting another; the controller can coalesce rapid navigation to the last
 * requested case.
 */
export function createTransition(renderer) {
  const focus = createFocus(renderer, {dual: true});
  const expanded = new T.PerspectiveCamera();
  const canvas = renderer.domElement;
  canvas.dataset.rayAtlasOverdraw = '';
  expanded.matrixWorldAutoUpdate = false;
  const guard = expanded.userData.atlasGuardBounds = new T.Vector4(0, 0, 1, 1);
  const feather = expanded.userData.atlasGuardFeather = new T.Vector2();
  let sx = 1, sy = 1;

  function resize(width, height) {
    if (!(width > 0 && height > 0)) return;
    // Pixels in the nominal viewport keep their size and center. Blank space
    // outside it gives the aperture, scattering, and point sprites room to fade.
    const x = Math.ceil(Math.max(70, width * .40));
    const y = Math.ceil(Math.max(70, height * .40));
    const w = width + 2 * x, h = height + 2 * y;
    sx = width / w;
    sy = height / h;
    Object.assign(canvas.style, {
      inset: `-${y}px auto auto -${x}px`, width: `${w}px`, height: `${h}px`,
      pointerEvents: 'none',
    });
    renderer.setSize(w, h, false);

    // The outer page still ends at its physical inline limit. Let very wide
    // scatter fade *before* either that limit or the buffer perimeter; never
    // window it to an interior column edge.
    const outer = canvas.closest('#ray-map')?.getBoundingClientRect();
    // Base the guard on the nominal host, not a canvas whose fixed top-layer
    // location may still reflect the layout before this resize.
    const canvasLeft = canvas.parentElement.getBoundingClientRect().left - x;
    const left = outer ? Math.max(0, (outer.left - canvasLeft) / w) : 0;
    const right = outer ? Math.min(1, (outer.right - canvasLeft) / w) : 1;
    guard.set(left + 8 / w, 8 / h, right - 8 / w, 1 - 8 / h);
    const ramp = Math.max(28, Math.min(54, Math.min(width, height) * .14));
    feather.set(ramp / w, ramp / h);
  }

  function render(scene, camera, phase, time, selectCase, from, to) {
    camera.updateWorldMatrix(true, false);
    expanded.matrixWorld.copy(camera.matrixWorld);
    expanded.matrixWorldInverse.copy(camera.matrixWorldInverse);
    expanded.layers.mask = camera.layers.mask;
    expanded.near = camera.near;
    expanded.far = camera.far;
    expanded.coordinateSystem = camera.coordinateSystem;
    expanded.userData.atlasRasterScale = camera.userData.atlasRasterScale;
    expanded.userData.atlasBudget = camera.userData.atlasBudget;
    expanded.userData.focusDistance = camera.userData.focusDistance;
    expanded.userData.atlasNominalScaleX = sx;
    // Scale clip-space x/y, including principal point or film offsets. This
    // works for the ordinary perspective camera as well as off-axis projections.
    expanded.projectionMatrix.copy(camera.projectionMatrix);
    const p = expanded.projectionMatrix.elements;
    for (let col = 0; col < 16; col += 4) {
      p[col] *= sx;
      p[col + 1] *= sy;
    }
    expanded.projectionMatrixInverse.copy(expanded.projectionMatrix).invert();

    if (phase >= 1 || from === to || !selectCase) {
      if (selectCase && to !== undefined) selectCase(to);
      focus.primeResolve(scene, expanded, selectCase, to);
      renderer.render(scene, expanded);
      return;
    }
    const mix = T.MathUtils.smootherstep(phase, .30, .70);
    const dominant = phase < .5 ? from : to;
    if (mix === 0 || mix === 1) {
      selectCase(dominant);
      focus.render(scene, expanded, transitionBlur(phase), time);
      return;
    }
    try {
      focus.render(scene, expanded, transitionBlur(phase), time, {
        mix, select: lane => selectCase(lane ? to : from),
      });
    } finally {
      selectCase(dominant);
    }
  }

  return {resize, render, compileResolve: focus.compileResolve, warm(scene, camera, next, restore) {
    camera.userData.atlasNominalScaleX = sx;
    focus.warm(scene, camera, next, restore);
  }, dispose: () => focus.dispose()};
}
