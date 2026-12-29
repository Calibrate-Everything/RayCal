import {Vector4} from 'three';

// Two identical exponential stages are the exact critically damped step.
// Their positive weights keep both the cursor trail and kick bounded by the
// input history, including direction reversals. No per-frame Euler steps.
function follow(state, rate, seconds, a, b) {
  if (seconds <= 0) return;
  const u = rate * seconds, decay = Math.exp(-u);
  const lead = u*decay, drive = -Math.expm1(-u), lag = Math.max(0, drive-lead);
  state.set(state.x*decay + state.z*lead + a*lag,
    state.y*decay + state.w*lead + b*lag,
    state.z*decay + a*drive, state.w*decay + b*drive);
}

const settled = ({x,y,z,w}) => Math.max(x*x + y*y, z*z + w*w) < .0025;
const zero = v => v.set(0, 0, 0, 0);

const MAX_KICK = 34; // CSS px, before the shader's local falloff.
const INPUT_SCALE = 330; // CSS px/s giving 63% of the maximum input.
function gain(speed) {
  return speed > 0 ? -MAX_KICK*Math.expm1(-speed/INPUT_SCALE)/speed : 0;
}

const MAX_SAMPLE_GAP = 112; // ms; don't count travel across a paused pointer.

/**
 * One driver per pane. Share .uniforms across the pane's particle materials.
 * Keep the pane's update(dtSeconds, enabled) contract: integrate elapsed time
 * on the DOM event / performance clock so motion sampled between frames
 * doesn't get credited with a full frame of force before it happened.
 * An explicit frame timestamp (ms) allows deterministic input replay.
 */
export function createParticleBrush(el, camera, eventRoot = el.closest('.atlas-world') ?? el) {
  const uniforms = particleBrushUniforms();
  const pointer = uniforms.atlasBrushPointer.value;
  const projection = uniforms.atlasBrushProjection.value;
  const abort = new AbortController();
  const on = (type, listener) => eventRoot.addEventListener(type, listener,
    {passive:true, capture:true, signal:abort.signal});
  const center = new Vector4(), kick = new Vector4(); // xy: output, zw: first stage
  const paintCenter = new Vector4(), paintKick = new Vector4();
  let sample = null, contact = null, width = 0, height = 0;
  let time = null, expires = 0, tx = 0, ty = 0, kx = 0, ky = 0, ivx = 0, ivy = 0;
  let relative = null, relativeTime = null, resident = null;
  const relativeCenter = new Vector4(), relativeKick = new Vector4();

  function project(to, centerAt, kickAt) {
    if (to <= time) return;
    if (time < expires) {
      follow(kickAt, 19, (Math.min(to, expires)-time)*.001, kx, ky);
    }
    if (to >= expires) {
      follow(kickAt, 19, (to-Math.max(time, expires))*.001, 0, 0);
      if (settled(kickAt)) zero(kickAt);
    }
    follow(centerAt, 38, (to-time)*.001, tx, ty);
  }

  function advance(to) {
    if (time === null) {time = to;return;}
    if (to <= time) return;
    project(to, center, kick);
    if (to >= expires) kx = ky = 0;
    time = to;
  }

  function release(at) {
    advance(at);
    expires = time;
    kx = ky = ivx = ivy = 0;
    sample = null;
  }

  function point(e, bounds) {
    const x = e.clientX - bounds.left, y = e.clientY - bounds.top;
    if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) return null;
    width = bounds.width; height = bounds.height;
    return {x:x - width*.5, y:height*.5 - y, time:e.timeStamp, id:e.pointerId};
  }

  function move(e, bounds) {
    const next = point(e, bounds), prev = sample;
    if (!next) {if (sample) release(e.timeStamp);return;}
    if (!prev || prev.id !== next.id || next.time-prev.time > MAX_SAMPLE_GAP) {
      // Entry and the first move after a long silence don't imply velocity.
      sample = next;
      ivx = ivy = 0;
      return;
    }
    const interval = next.time-prev.time;
    // Preserve the old sample when several events share a quantized clock
    // tick; carry their net displacement into the next measurable interval.
    if (interval <= 0) return;
    const dx = next.x-prev.x, dy = next.y-prev.y;
    const distance = Math.hypot(dx, dy);
    sample = next;
    if (!distance) {
      advance(next.time);
      expires = time;
      kx = ky = ivx = ivy = 0;
      return;
    }
    advance(next.time);
    if (settled(kick) && !kx && !ky) center.set(prev.x, prev.y, prev.x, prev.y);
    tx = next.x; ty = next.y;
    ivx = dx*1000/interval; ivy = dy*1000/interval;
    const g = gain(Math.hypot(ivx, ivy));
    kx = ivx*g; ky = ivy*g;
    // Bridge sparse input without making a one-frame event a permanent push.
    expires = time + Math.min(95, Math.max(44, interval*1.4));
  }

  function rememberMouse(e,bounds) {
    if (!relative || e.pointerType!=='mouse') return;
    resident = !e.buttons && point(e,bounds) ? {clientX:e.clientX, clientY:e.clientY, pointerId:e.pointerId} : null;
  }
  on('pointerover',e=>rememberMouse(e,el.getBoundingClientRect()));
  on('pointerdown', e => {
    resident=null;
    if (e.isPrimary === false || e.button !== 0 || contact !== null) return;
    const next = point(e, el.getBoundingClientRect());
    if (next) {release(next.time);sample = next;contact = e.pointerId;}
  });
  on('pointermove', e => {
    if (e.isPrimary === false || (contact !== null && contact !== e.pointerId)) return;
    // Touch/drag stays with the starting pane even when the orbit handler
    // captures the pointer on the root. Hover is scoped by the nominal rect.
    if ((e.pointerType === 'touch' || e.buttons) && contact !== e.pointerId) {
      if (sample) release(e.timeStamp);
      return;
    }
    const bounds = el.getBoundingClientRect();
    rememberMouse(e,bounds);
    const samples = e.getCoalescedEvents?.();
    if (samples?.length) for (const s of samples) move(s, bounds);
    else move(e, bounds);
  });
  function forget(e) {
    if (contact === e.pointerId) contact = null;
    if (sample?.id === e.pointerId) release(e.timeStamp);
  }
  on('pointerup', e=>{forget(e);rememberMouse(e,el.getBoundingClientRect())});
  on('pointercancel', e=>{resident=null;forget(e)});
  on('lostpointercapture', e => {
    if (!eventRoot.hasPointerCapture(e.pointerId)) forget(e);
  });
  on('pointerleave', e => {
    // Capture can retarget events without a geometric departure. In that
    // case move() checks the logical rect, independent of canvas overdraw.
    if (e.target === eventRoot || (e.target === el && contact === null)) {resident=null;forget(e);}
  });

  function clear() {
    sample = null;
    time = null;
    expires = tx = ty = kx = ky = ivx = ivy = 0;
    relativeTime = null;
    zero(relativeCenter); zero(relativeKick);
    zero(center); zero(kick);
    pointer.set(0,0,0,0);
  }

  function projectRelative(now) {
    const elapsed = relativeTime === null ? 0 : Math.max(0,(now-relativeTime)*.001);
    relativeTime = now;
    // A mouse can stay parked after release or across a camera change: paint
    // relative to the material now under it without synthesizing a pointer move.
    const at=sample ?? (resident && point({...resident,timeStamp:now},el.getBoundingClientRect()));
    const x = at?.x ?? relativeCenter.x, y = at?.y ?? relativeCenter.y;
    // The adapter reports the projected velocity averaged over the latest
    // frame; subtract before saturating so equal motions really cancel.
    const world = at ? relative(x,y,width,height) : null;
    const wx = Number.isFinite(world?.x) ? world.x : 0;
    const wy = Number.isFinite(world?.y) ? world.y : 0;
    const live = sample && now < expires;
    const vx = (live ? ivx : 0)-wx, vy = (live ? ivy : 0)-wy;
    const g = gain(Math.hypot(vx,vy));
    if (settled(relativeKick) || elapsed > .15) relativeCenter.set(x,y,x,y);
    // A hidden/suspended pane must not turn a stale frame into an impulse.
    if (elapsed > .15) zero(relativeKick);
    else {
      follow(relativeCenter, 38, elapsed, x, y);
      follow(relativeKick, 19, elapsed, vx*g, vy*g);
    }
    if (!g && settled(relativeKick)) zero(relativeKick);
    paintCenter.copy(relativeCenter); paintKick.copy(relativeKick);
  }

  return {
    uniforms,
    clear,
    /**
     * Optional, e.g. on a rotating sphere. Return the local reference's
     * {x,y} velocity in CSS px/s (y up), or null for a stationary reference.
     * Arguments are centered pane CSS coordinates (y up), width and height.
     * The caller owns the reference geometry, including silhouette fallback.
     */
    setRelativeMotion(projectVelocity) {
      relative = projectVelocity;
      clear();
    },
    update(_dt, enabled = true, now = performance.now()) {
      if (!enabled) {clear();return;}
      if (relative) projectRelative(now);
      else {
        if (time === null) return;
        // Render a prediction, not an input-time commit. A later event may
        // deliver coalesced samples timestamped before this paint.
        project(now, paintCenter.copy(center), paintKick.copy(kick));
      }
      pointer.set(paintCenter.x, paintCenter.y, paintKick.x, paintKick.y);
      if (!paintKick.x && !paintKick.y) return;
      const m = camera.projectionMatrix.elements;
      // The logical camera and CSS pixels give the same screen response at
      // different zooms, depths and DPRs, including an expanded FBO.
      projection.set(m[0] * width * .5, m[5] * height * .5,
        -m[8] * width * .5, -m[9] * height * .5);
      uniforms.atlasBrushRadius.value = Math.max(38, Math.min(74, Math.min(width, height) * .26));
    },
    dispose() {abort.abort();contact = null;clear();},
  };
}

export function particleBrushUniforms() {
  return {
    atlasBrushPointer:{value:new Vector4(0,0,0,0)}, // CSS xy (centered y-up), filtered displacement px zw
    atlasBrushProjection:{value:new Vector4(1,1,0,0)},
    atlasRasterScale:{value:1},
    atlasBrushRadius:{value:56},
  };
}

// Call atlasDeflectParticle(mv, seed) on the particle's final view-space vec4
// and then project the result as usual. Never call it on the source surfaces,
// lookup ray attribute, or CPU pick geometry.
export const particleBrushGLSL = `
uniform vec4 atlasBrushPointer,atlasBrushProjection;
uniform float atlasBrushRadius, atlasRasterScale;
vec4 atlasDeflectParticle(vec4 mv,float seed){
  vec2 kick=atlasBrushPointer.zw;
  if(dot(kick,kick)==0. || mv.z>=0.)return mv;
  float depth=-mv.z;
  vec2 lens=atlasBrushProjection.xy;
  vec2 pos=mv.xy/depth*lens+atlasBrushProjection.zw;
  vec2 delta=(pos-atlasBrushPointer.xy)/atlasBrushRadius;
  float r2=dot(delta,delta);
  float gain=1.-smoothstep(0.,1.,r2);
  vec2 crossKick=vec2(-kick.y,kick.x);
  vec2 flow=kick*.60+length(kick)*delta*.58+
    crossKick*(.34*sin(seed*6.2831853)+.42*dot(delta,kick)/max(length(kick),1.));
  mv.xy+=flow*(gain*gain)*depth/lens;
  return mv;
}
`;
