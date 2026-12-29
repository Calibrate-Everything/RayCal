import {Vector3, Vector4} from 'three';

// Integrate measured angular motion in short time cells. These are quadrature
// intervals, not a trigger cooldown: every sample contributes its elapsed time.
// The bounded lookback allows ordinary input/frame phase differences without
// retroactively changing a visible parcel.
const CELL = .058, LOOKBACK = .036, RELEASE = 1.24, ATTACK = .185;
const MAX_SAMPLE_GAP = .26, MIN_SPREAD = .72;
export const FLOW_LIFETIME = RELEASE + CELL + LOOKBACK + MIN_SPREAD * MAX_SAMPLE_GAP;
const AXIS_COUNT = 2 * (Math.ceil(RELEASE / CELL) + 1);
const OFFSET = .40, MARGIN = .003;

const clamp01 = x => Math.max(0, Math.min(x, 1));
const bump = x => {
  const t = clamp01(x);
  return t*t*t*(t*(6*t-15)+10);
};

// A cap twist rotates d around a by an angle depending only on a·d. Each
// invariant latitude circle is translated in azimuth, i.e. (z,φ)→(z,φ+θ(z))
// in equal-area coordinates. The inverse flips θ, in reverse order for a
// composition. The exponential is flat (C∞) at the cap rim; no poles, UV seams, or
// ray-map edges need a coordinate singularity or heuristic clamp.
export const flowGLSL = `
  uniform int flowCount;
  uniform vec4 flowAxes[${AXIS_COUNT}];
  uniform float flowTurns[${AXIS_COUNT}];
  vec3 flowSample(vec3 d){
    for(int i=0;i<${AXIS_COUNT};i++){
      if(i>=flowCount)break;
      vec4 cap=flowAxes[i];
      float z=dot(cap.xyz,d);
      if(z>cap.w){
        float u=(z-cap.w)/(1.-cap.w);
        float theta=flowTurns[i]*exp(-.75*(1.-u)/u);
        vec3 radial=d-z*cap.xyz;
        d=z*cap.xyz+cos(theta)*radial+sin(theta)*cross(cap.xyz,radial);
      }
    }
    return d;
  }
`;

// Reference evaluator used to check inverses/area numerically against the
// same live uniforms. The rendered field samples via the GLSL above.
export function evaluateFlow(direction, uniforms, reverse = false) {
  const d = direction.clone(), axis = new Vector3(), radial = new Vector3(), cross = new Vector3();
  const count = uniforms.flowCount.value;
  for (let k = 0; k < count; k++) {
    const i = reverse ? count - 1 - k : k;
    const cap = uniforms.flowAxes.value[i];
    axis.set(cap.x, cap.y, cap.z);
    const z = axis.dot(d);
    if (z <= cap.w) continue;
    const u = (z-cap.w)/(1-cap.w);
    const theta = (reverse ? -1 : 1) * uniforms.flowTurns.value[i] * Math.exp(-.75*(1-u)/u);
    radial.copy(d).addScaledVector(axis, -z);
    cross.crossVectors(axis, radial);
    d.copy(axis).multiplyScalar(z).addScaledVector(radial, Math.cos(theta)).addScaledVector(cross, Math.sin(theta));
  }
  return d;
}

export function makeFlow(uniforms, clearance, maxRadius) {
  const axes = Array.from({length:AXIS_COUNT}, () => new Vector4(0,0,1,1));
  const turns = new Float32Array(AXIS_COUNT);
  Object.assign(uniforms, {
    flowCount: {value:0},
    flowAxes: {value:axes},
    flowTurns: {value:turns},
  });
  const cells = new Map(), parcels = [];
  const anchor = new Vector3(), d = new Vector3(), along = new Vector3();
  const normal = new Vector3(), center = new Vector3(), tangent = new Vector3();
  let anchorTime = -Infinity, origin, updatedAt = -Infinity;

  // A center path has unit angular speed with respect to distance. Clearance
  // to the optical stops is 1-Lipschitz; each step is certified by its start
  // clearance, not merely by testing endpoints (which could skip a corner).
  function travelRoom(p, t, support, limit) {
    let distance = 0;
    for (let i = 0; i < 12; i++) {
      const room = clearance(center.copy(p).multiplyScalar(Math.cos(distance))
        .addScaledVector(t, Math.sin(distance))) - support - MARGIN;
      if (room <= .002) break;
      distance += Math.min(.9 * room, limit - distance);
      if (distance >= limit) break;
    }
    return distance;
  }

  function release(cell, birth) {
    const p = cell.position.normalize(), n = cell.normal;
    n.addScaledVector(p, -n.dot(p));
    // Opposing motion in the same short integration cell cancels naturally.
    const coherence = Math.min(1, n.length() / cell.mass);
    if (coherence < 1e-7) return;
    n.normalize();
    const t = new Vector3().crossVectors(n, p);
    // Freeze the radius when this parcel is born. The whole swept support
    // stays inside the optical stops, so a corner can't truncate or kink it.
    const radius = Math.min(.85 * maxRadius, .72 * (clearance(p) - MARGIN) / (1 + OFFSET));
    const strength = cell.mass * coherence * bump((radius - .012) / (.44 * maxRadius));
    if (!strength) return;
    const speed = cell.speed / cell.mass;
    const velocity = 1.34 * Math.tanh(speed / 1.35) * coherence;
    const range = travelRoom(p, t, (1 + OFFSET) * radius, .36 * velocity);
    parcels.push({p,t,n,birth,radius,strength,velocity,range});
  }

  return {
    // Local-space direction and monotonic seconds (same clock as update()).
    // An unchanged ray updates the speed reference, but deposits no energy.
    move(direction, time) {
      if (!Number.isFinite(time) || time <= anchorTime) return;
      d.copy(direction).normalize();
      if (!d.lengthSq()) return;
      const start = anchorTime, dt = time - start;
      if (origin === undefined) origin = time;
      anchorTime = time;
      normal.crossVectors(anchor, d);
      const arc = Math.atan2(normal.length(), anchor.dot(d));
      if (dt > MAX_SAMPLE_GAP || arc > .60 || arc < 1e-8) {
        anchor.copy(d);
        return;
      }
      normal.normalize();
      along.crossVectors(normal, anchor);
      const speed = arc / dt;
      const drive = 70 * (speed / (.75 + speed)) * bump(speed / .69);
      // Sparse samples can report motion after the preceding cells have
      // already started to render. Preserve the measured angular dose, but
      // use only unrendered cells. No axis already onscreen is ever edited.
      let firstOpen = Math.max(0, Math.floor((updatedAt - origin - LOOKBACK) / CELL));
      if (origin + (firstOpen + 1) * CELL + LOOKBACK <= updatedAt) firstOpen++;
      const begin = Math.max(start, origin + firstOpen * CELL);
      const end = Math.max(time, begin + MIN_SPREAD * dt);
      const span = end - begin, fraction = clamp01((begin - start) / dt);
      for (let i = Math.max(firstOpen, Math.floor((begin - origin) / CELL)); ; i++) {
        const a = Math.max(begin, origin + i * CELL);
        const b = Math.min(end, origin + (i + 1) * CELL);
        if (b > a) {
          const mass = drive * dt * ((b - a) / span);
          // A cell averages only the portion of the local great-circle arc
          // that put energy there. At sparse rates trim the stale path, not
          // the speed measurement or the integrated dose.
          const angle = arc * (fraction + (1-fraction) * ((a+b)*.5-begin)/span);
          let cell = cells.get(i);
          if (!cell) {
            cell = {position:new Vector3(), normal:new Vector3(), mass:0, speed:0};
            cells.set(i, cell);
          }
          cell.position.addScaledVector(anchor, mass * Math.cos(angle)).addScaledVector(along, mass * Math.sin(angle));
          cell.normal.addScaledVector(normal, mass);
          cell.mass += mass;
          cell.speed += mass * speed;
        }
        if (b >= end) break;
      }
      anchor.copy(d);
    },
    update(time) {
      if (!Number.isFinite(time) || time < updatedAt) return;
      updatedAt = time;
      for (const [i, cell] of cells) {
        const birth = origin + (i + 1) * CELL + LOOKBACK;
        if (birth > time) continue;
        cells.delete(i);
        if (time - birth < RELEASE) release(cell, birth);
      }
      while (parcels.length && time - parcels[0].birth >= RELEASE) parcels.shift();
      let count = 0, totalTurn = 0;
      for (const p of parcels) {
        const age = time - p.birth;
        const turn = p.strength * bump(age / ATTACK) * bump(1 - age / RELEASE);
        if (turn <= 0) continue;
        // Damped ballistic motion, with tangent parallel-transported by the
        // great-circle rotation. Motion does not depend on a live cursor.
        const dist = p.range ? p.range * -Math.expm1(-age * p.velocity / p.range) : 0;
        center.copy(p.p).multiplyScalar(Math.cos(dist)).addScaledVector(p.t, Math.sin(dist));
        const c = Math.cos(OFFSET * p.radius), s = Math.sin(OFFSET * p.radius), edge = Math.cos(p.radius);
        axes[count].set(center.x*c+p.n.x*s,center.y*c+p.n.y*s,center.z*c+p.n.z*s,edge);
        turns[count++] = -turn;
        axes[count].set(center.x*c-p.n.x*s,center.y*c-p.n.y*s,center.z*c-p.n.z*s,edge);
        turns[count++] = turn;
        totalTurn += turn;
      }
      // Smoothly budget total angular shear. Chronological composition never
      // reorders live maps; parcels enter and leave at exactly the identity.
      const gain = 1 / Math.hypot(1, totalTurn / 2.6);
      for (let i=0; i<count; i++) turns[i] *= gain;
      uniforms.flowCount.value = count;
    },
    leave() { anchorTime = -Infinity; },
  };
}
