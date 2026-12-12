import * as T from 'three';
import {flowGLSL, makeFlow} from './flow.js';
import {particleBrushGLSL, particleBrushUniforms} from './particle-brush.js';

// Pose frame seen from +Z: local (+X,+Y,+Z) = native (left,up,forward).
// Sensor image right therefore corresponds to -X. WebGL UV remains bottom-up.
const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
const PIN_GRID = [72,48], UCM_AZIMUTHS = 480, FISH_AZIMUTHS = 240;
export const CANONICAL_PINHOLE = Object.freeze({
  label: 'Ideal rectilinear 50 mm pinhole on 36 × 24 mm film',
  focalLengthMm: 50,
  sensorWidthMm: 36,
  sensorHeightMm: 24,
  provenance: 'Canonical photographic example, not the distorted benchmark or the pictured rangefinder calibration.',
});
export const CANONICAL_FISHEYE = Object.freeze({
  label: 'Canonical 180° equidistant fisheye',
  radius: 240,
});
export const CANONICAL_ERP = Object.freeze({
  label: 'Upright 360° × 180° equirectangular',
  longitudeFovDeg: 360,
  latitudeFovDeg: 180,
  rollDeg: 0,
});
export const C023_UCM = Object.freeze({
  label: 'dist-c023 · central hypercatadioptric UCM',
  xi: .98,
  innerElevationDeg: 15,
  outerElevationDeg: -55,
  outerRadiusFraction: .48,
  // Frozen ideal optics, not a fit or a calibration of the illustrated hardware.
  provenance: 'Spherical-Calibration:src/spherical_calibration/experiments/_catadioptric_camera.py@ec5c9a60b83c64f75e0e160a7ba49a07d23b13a8',
  archiveValidation: 'All 11,292 dist-c023 display rays within 0.00150° (16-bit quantization); analytic annulus matches every pixel of the 512 × 512 scorer GT alpha mask.',
});

const pin = CANONICAL_PINHOLE;
const halfX = pin.sensorWidthMm / (2 * pin.focalLengthMm);
const halfY = pin.sensorHeightMm / (2 * pin.focalLengthMm);
const ucm = C023_UCM, elInner = DEG * ucm.innerElevationDeg, elOuter = DEG * ucm.outerElevationDeg;
const ucmRho = elevation => Math.cos(elevation) / (Math.sin(elevation) + ucm.xi);
const ucmFocal = ucm.outerRadiusFraction / ucmRho(elOuter);
const ucmInnerRadius = ucmFocal * ucmRho(elInner); // fraction of raster width

function unit(x, y, z) {
  const k = 1 / Math.hypot(x, y, z);
  return [x * k, y * k, z * k];
}

export function pinholeRay(u, v) {
  return unit(halfX * (1 - 2 * u), halfY * (2 * v - 1), 1);
}

export function erpRay(u, v) {
  // Exact coincident seam and poles keep their own UVs for sensor rasterization.
  if (v === 0 || v === 1) return [0, 2 * v - 1, 0];
  const lon = (0.5 - u) * TAU, lat = (v - 0.5) * Math.PI;
  const c = Math.cos(lat);
  return [u === 0 || u === 1 ? 0 : Math.sin(lon) * c, Math.sin(lat), Math.cos(lon) * c];
}

export function c023Ray(u, v) {
  // Centered normalized optical pixels (right and down); lift about optical +Z.
  // That axis is local +Y. Optical right = local -X, optical down = local +Z.
  // Evaluate only within the annulus when creating display/capture geometry.
  const x = (u - .5) / ucmFocal, y = (.5 - v) / ucmFocal;
  const r2 = x*x + y*y;
  const q = (ucm.xi + Math.sqrt(1 + (1 - ucm.xi**2) * r2)) / (1 + r2);
  return [-q*x, q-ucm.xi, q*y];
}

function gridMesh(nx, ny, sample, flip = false) {
  const pos = [], uv = [], tri = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const [u, v, ray] = sample(i / nx, j / ny);
    pos.push(...ray);
    uv.push(u, v);
    if (i < nx && j < ny) {
      const a = j * (nx + 1) + i, b = a + nx + 1;
      tri.push(...(flip ? [a,b,a+1, b+1,a+1,b] : [a,a+1,b, b+1,b,a+1]));
    }
  }
  return {pos, uv, tri};
}

function rectangularMesh(nx, ny, ray) {
  return gridMesh(nx, ny, (u, row) => [u, 1 - row, ray(u, 1 - row)]);
}

function c023Mesh() {
  // Sample the continuous native UCM directly in polar sensor coordinates.
  // Rings follow the analytic field stops rather than the stride-4 sample mask.
  return gridMesh(UCM_AZIMUTHS, 96, (turn, t) => {
    const a = turn === 1 ? 0 : turn * TAU;
    const r = T.MathUtils.lerp(ucmInnerRadius, ucm.outerRadiusFraction, t);
    const u = .5 + r * Math.cos(a), v = .5 - r * Math.sin(a);
    return [u, v, c023Ray(u, v)];
  }, true);
}

function fisheyeMesh(w, h) {
  // Analytic equidistant model: theta = (π/2) r/R, with an exact equator at r=R.
  const nr = 60, na = FISH_AZIMUTHS, R = CANONICAL_FISHEYE.radius;
  const pos = [0, 0, 1], uv = [.5, .5], tri = [];
  for (let j = 1; j <= nr; j++) {
    const rho = j / nr, theta = rho * Math.PI / 2;
    for (let i = 0; i < na; i++) {
      const a = TAU * i / na, x = Math.cos(a), y = Math.sin(a);
      pos.push(x * Math.sin(theta), y * Math.sin(theta), j === nr ? 0 : Math.cos(theta));
      uv.push(.5 - x * rho * R / w, .5 + y * rho * R / h);
      const id = 1 + (j - 1) * na + i, next = 1 + (j - 1) * na + (i + 1) % na;
      if (j === 1) tri.push(0, id, next);
      else tri.push(id - na, id, next, id - na, next, next - na);
    }
  }
  return {pos, uv, tri};
}

const poseVertex = `
  varying vec3 N;
  varying vec3 V;
  void main(){
    N=normalMatrix*position;
    vec4 mv=modelViewMatrix*vec4(position,1.);
    V=mv.xyz;
    gl_Position=projectionMatrix*mv;
  }
`;
const srgbLut = Array.from({length:256}, (_, i) => T.ColorManagement
  .colorSpaceToWorking(new T.Color(i/255, i/255, i/255), T.SRGBColorSpace).r);

const planeX = Math.hypot(1,halfX), planeY = Math.hypot(1,halfY);
const safeAsin = x => Math.asin(Math.max(-1,Math.min(1,x)));
const stopClearance = [
  d => Math.min(safeAsin((halfX*d.z-Math.abs(d.x))/planeX), safeAsin((halfY*d.z-Math.abs(d.y))/planeY)),
  d => safeAsin(d.z),
  () => Infinity,
  d => { const e = safeAsin(d.y); return Math.min(e-elOuter,elInner-e); },
];

const SKIRT_REACH = .235;
const skirtGLSL = `
  // A sphere-local continuous random field: no screen-door shimmer during
  // rotation, and no change of noise basis at an edge, corner, or ring join.
  float skirtHash(vec3 p){
    p=fract(p*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yxz+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float skirtNoise(vec3 p){
    vec3 q=floor(p), t=fract(p);
    t=t*t*(3.-2.*t);
    vec2 e=vec2(0.,1.);
    return mix(
      mix(mix(skirtHash(q),skirtHash(q+e.yxx),t.x),
          mix(skirtHash(q+e.xyx),skirtHash(q+e.yyx),t.x),t.y),
      mix(mix(skirtHash(q+e.xxy),skirtHash(q+e.yxy),t.x),
          mix(skirtHash(q+e.xyy),skirtHash(q+e.yyy),t.x),t.y),t.z);
  }
  float skirtAlpha(vec3 d,float gap){
    float r=32.*gap;
    float coverage=(1.+r)*exp(-r);
    // The shoulder is almost continuous; farther out, smaller coverage
    // opens holes between grains instead of turning into a translucent band.
    vec3 p=d*225.;
    float n=smoothstep(.13,.87,skirtNoise(p));
    float aa=clamp(.5*fwidth(n),.025,.20);
    float open=smoothstep(n-aa,n+aa,coverage);
    float porous=mix(coverage,open,smoothstep(.000,.025,gap)*.89);
    return porous*(1.-smoothstep(.13,${SKIRT_REACH},gap));
  }
`;

function surfaceMaterial(uniforms, skirtSide) {
  const skirt = skirtSide !== undefined;
  return new T.ShaderMaterial({
    uniforms, side: skirtSide ?? T.DoubleSide, vertexColors: true,
    transparent: skirt, depthWrite: !skirt,
    defines: skirt ? { DECORATIVE_SKIRT: 1 } : {},
    vertexShader: `
      varying vec3 D;
      varying vec3 C;
      #ifdef DECORATIVE_SKIRT
        attribute float gap;
        varying float exterior;
      #endif
      void main(){
        #ifdef DECORATIVE_SKIRT
          exterior=gap;
        #endif
        D=position;
        C=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 D;
      varying vec3 C;
      uniform bool dark;
      uniform float dissolve;
      ${flowGLSL}
      #ifdef DECORATIVE_SKIRT
        varying float exterior;
        ${skirtGLSL}
      #endif
      void main(){
        vec3 d=normalize(D);
        #ifdef DECORATIVE_SKIRT
          // Evaluate derivatives before any divergent discard.
          float alpha=skirtAlpha(d,exterior)*(1.-.8*dissolve);
          if(alpha<.5/255.)discard;
        #else
          float alpha=1.;
        #endif
        // The calibrated mesh alone defines support at rest and under hover. Stipple only
        // while changing cases, without shifting the mesh or its UVs.
        if(dissolve>0.){
          float noise=fract(dot(floor(d*2048.),vec3(.06711056,.00583715,.0647619)));
          noise=fract(52.9829189*noise);
          if(noise>=1.-dissolve*.95)discard;
        }
        gl_FragColor=vec4(C,alpha);
        #include <colorspace_fragment>
        // Backtrace the continuous native FLU coordinate field. Add its
        // display-space differential to retain the Explorer interpolation/
        // quantization residual, including byte-exact idle and distant colors.
        vec3 rgb=gl_FragColor.rgb;
        #ifndef DECORATIVE_SKIRT
          if(flowCount>0)rgb+=(flowSample(d)-d).zxy*.5;
        #endif
        // Exact Explorer dark treatment: invert(1) hue-rotate(180deg), data only.
        if(dark)rgb=clamp(rgb+(1.-2.*dot(rgb,vec3(.213,.715,.072))),0.,1.);
        gl_FragColor.rgb=rgb;
      }
    `,
  });
}

function shell(uniforms) {
  // Match the visualizer's milky translucent fill. Front rays write depth first;
  // far rays show faintly through the shell. Fresnel and broad dielectric catches
  // are ornamental and deliberately do not recolor the archived data.
  const globe = new T.Mesh(new T.SphereGeometry(.987, 80, 56), new T.ShaderMaterial({
    uniforms, vertexShader: poseVertex, transparent: true, depthWrite: false,
    fragmentShader: `
      varying vec3 N,V;
      uniform float dissolve;
      void main(){
        vec3 n=normalize(N), v=normalize(-V), h=reflect(-v,n);
        float facing=max(0.,dot(n,v));
        float fresnel=.04+.96*pow(1.-facing,5.);
        float key=pow(max(dot(h,normalize(vec3(-.55,.72,1.))),0.),16.);
        float bounce=pow(max(dot(h,normalize(vec3(.6,-.45,1.))),0.),8.);
        vec3 rgb=mix(vec3(.80,.82,.85),vec3(.96,.97,.98),.54*facing+.34*key+.08*bounce);
        rgb=mix(rgb,vec3(.96,.98,1.),fresnel*.65);
        gl_FragColor=vec4(rgb,mix(.79,.94,fresnel)*(1.-dissolve*.9));
      }
    `,
  }));
  globe.renderOrder = 1;
  globe.raycast = () => {};
  return globe;
}

// Each boundary sampler returns (unit ray, unit outward tangent). Sample by
// angular arc length, not by mesh vertex density. No viewport/limb-based dust.
function boundaries(id) {
  if (id === 0) {
    const corners = [[0,1], [1,1], [1,0], [0,0]].map(([u,v]) => new T.Vector3(...pinholeRay(u,v)));
    return corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length];
      const arc = Math.acos(a.dot(b)), normal = b.clone().cross(a).normalize().toArray();
      return [arc, t => {
        const p = a.clone().multiplyScalar(Math.sin((1-t)*arc))
          .addScaledVector(b, Math.sin(t*arc)).normalize().toArray();
        return [p, normal];
      }];
    });
  }
  const ring = (el, sign) => {
    const c = Math.cos(el), s = Math.sin(el);
    return [TAU*c, t => {
      const x = Math.cos(t * TAU), z = Math.sin(t * TAU);
      return [[c*x,s,c*z], [-sign*s*x,sign*c,-sign*s*z]];
    }];
  };
  if (id === 1) return [[TAU, t => [[Math.cos(t*TAU), Math.sin(t*TAU), 0], [0,0,-1]]]];
  if (id === 3) return [ring(elInner, 1), ring(elOuter, -1)];
  return []; // ERP: its UV seam and poles are not optical boundaries.
}

// Cosmetic surface only: extrude the calibrated mesh's actual boundary
// vertices outwards along spherical geodesics. The first row shares the exact
// positions AND Explorer vertex colors with the solid mesh. This geometry has
// no sensor UVs and is never used for capture, flow support, or picking.
function edgeSkirt(uniforms, id, pos, colors) {
  const position = [], ink = [], gap = [], triangles = [];
  const ray = i => new T.Vector3().fromArray(pos, 3*i);
  const rows = 20;
  function strip(samples) {
    const base = gap.length, w = samples.length;
    for (let j = 0; j <= rows; j++) {
      const g = SKIRT_REACH * j / rows, a = Math.cos(g), b = Math.sin(g);
      for (const [i, n] of samples) {
        const p = ray(i).multiplyScalar(a).addScaledVector(n, b);
        position.push(p.x, p.y, p.z);
        ink.push(colors[3*i], colors[3*i+1], colors[3*i+2]);
        gap.push(g);
      }
    }
    // Outward winding for both inner and outer rims (and the corner fans,
    // whose first row collapses to a single corner of the calibrated mesh).
    const lastRow = base + rows*w, mid = Math.floor((w-1)/2);
    const p0 = new T.Vector3().fromArray(position, 3*(lastRow+mid));
    const rowRight = new T.Vector3().fromArray(position, 3*(lastRow+mid+1)).sub(p0);
    const nextRow = p0.clone().sub(new T.Vector3().fromArray(position, 3*(lastRow+mid-w)));
    const ccw = rowRight.cross(nextRow).dot(p0) > 0;
    for (let j=0; j<rows; j++) for (let k=0; k<w-1; k++) {
      const a=base+j*w+k, b=a+w;
      triangles.push(...(ccw ? [a,a+1,b, a+1,b+1,b] : [a,b,a+1, a+1,b,b+1]));
    }
  }
  if (id === 0) {
    const [nx,ny] = PIN_GRID, w = nx + 1, last = ny*w;
    const edges = [
      Array.from({length:w}, (_, j) => j),
      Array.from({length:ny+1}, (_, j) => j*w+w-1),
      Array.from({length:w}, (_, j) => last+w-1-j),
      Array.from({length:ny+1}, (_, j) => last-j*w),
    ];
    const outward = edges.map(e => ray(e.at(-1)).cross(ray(e[0])).normalize());
    for (const [i,e] of edges.entries()) {
      const n0 = outward[i], n1 = outward[(i+1)%4];
      strip(e.map(k => [k,n0]));
      // Between side strips the nearest boundary point is the corner.
      // Sweep its exterior tangent cone with a radial fan, not a square UV
      // expansion (which would leave wedges or overlap the side strips).
      const a = n0.angleTo(n1);
      strip(Array.from({length:17}, (_, j) => {
        const t = j/16;
        const n = j===0 ? n0 : j===16 ? n1 :
          n0.clone().multiplyScalar(Math.sin((1-t)*a)).addScaledVector(n1,Math.sin(t*a)).normalize();
        return [e.at(-1),n];
      }));
    }
  } else if (id === 1) {
    const first = pos.length/3 - FISH_AZIMUTHS, normal = new T.Vector3(0,0,-1);
    strip(Array.from({length:FISH_AZIMUTHS+1}, (_, i) => [first+i%FISH_AZIMUTHS,normal]));
  } else {
    for (const [first, side] of [[0,1],[pos.length/3-UCM_AZIMUTHS-1,-1]]) {
      strip(Array.from({length:UCM_AZIMUTHS+1}, (_, i) => {
        const k = first+i, d = ray(k);
        const n = new T.Vector3(0,1,0).addScaledVector(d,-d.y).normalize().multiplyScalar(side);
        return [k,n];
      }));
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position,3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(ink,3));
  geometry.setAttribute('gap', new T.Float32BufferAttribute(gap,1));
  geometry.setIndex(triangles);
  geometry.computeBoundingSphere();
  // Same ordering as the data: rear ink shows through the milky globe;
  // front ink remains in front. Neither ornamental pass writes depth.
  return [T.BackSide,T.FrontSide].map((side,i) => {
    const mesh = new T.Mesh(geometry, surfaceMaterial(uniforms,side));
    mesh.name = 'Decorative optical-edge skirt';
    mesh.renderOrder = i ? 1.5 : .5;
    mesh.raycast = () => {};
    return mesh;
  });
}

function dustCloud(uniforms, id) {
  let seed = 79 + 7499 * id;
  const rnd = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const positions = [], tangents = [], traits = [];
  for (const [arc, sample] of boundaries(id)) {
    const count = Math.ceil(arc * 440);
    for (let j = 0; j < count; j++) {
      const [p, outward] = sample((j + rnd()) / count);
      positions.push(...p);
      tangents.push(...outward);
      traits.push(rnd(), rnd(), rnd(), rnd());
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('tangentOffset', new T.Float32BufferAttribute(tangents, 3));
  g.setAttribute('trait', new T.Float32BufferAttribute(traits, 4));
  const dust = new T.Points(g, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    defines: { FIELD_FAMILY: id },
    vertexShader: `
      attribute vec3 tangentOffset;
      attribute vec4 trait;
      uniform float clock,dissolve,dpr;
      varying float a;
      varying vec3 ink;
      ${particleBrushGLSL}
      vec3 outsideStop(vec3 p,vec3 d,vec3 outward){
        // A tiny angular margin keeps grains outside despite float roundoff.
        const float margin=.00001;
        #if FIELD_FAMILY == 3
          // The two UCM stops are small circles. Keep the perturbed azimuth
          // and clamp its elevation to the exterior of its own ring.
          float side=sign(outward.y);
          float y=side>0.?${Math.sin(elInner)}+margin:(${Math.sin(elOuter)})-margin;
          if(side*(p.y-y)>=0.)return p;
          vec2 xz=dot(p.xz,p.xz)>1e-10?p.xz:d.xz;
          xz=normalize(xz)*sqrt(1.-y*y);
          return vec3(xz.x,y,xz.y);
        #else
          // Each pinhole edge and the fisheye rim lie in a plane through
          // the origin. Its normal is the boundary's outward tangent.
          float gap=dot(p,outward);
          if(gap>=margin)return p;
          vec3 along=p-gap*outward;
          if(dot(along,along)<1e-10)along=d;
          return normalize(along)*sqrt(1.-margin*margin)+margin*outward;
        #endif
      }
      void main(){
        vec3 d=normalize(position);
        float life=fract(trait.x+clock*(.055+.083*trait.y));
        float visible=smoothstep(0.,.16,life)*(1.-smoothstep(.67,1.,life));
        // This coarse, animated tail overlaps the fine skirt where it grows
        // porous; it does not supply the contiguous color at the true stop.
        // Retract all tangential motion to the unit sphere.
        float reach=mix(.245,.31,dissolve);
        float offset=reach*pow(trait.w,2.1)*mix(.55,1.,life);
        vec3 along=cross(d,tangentOffset);
        vec3 p=outsideStop(normalize(d+tangentOffset*offset+along*(trait.z-.5)*offset*.6),d,tangentOffset);
        ink=d.zxy*.5+.5; // Keep the boundary color even under brush displacement.
        vec4 mv=modelViewMatrix*vec4(p,1.);
        vec3 n=normalize(normalMatrix*p);
        if(dot(atlasBrushPointer.zw,atlasBrushPointer.zw)>0.){
          vec3 kick=atlasDeflectParticle(mv,trait.z).xyz-mv.xyz;
          if(dot(kick,kick)>0.){
            // Keep only the tangential kick. The transposed normal matrix
            // converts view-space displacement back to local ray space.
            vec3 tangent=kick-n*dot(n,kick);
            p=outsideStop(normalize(p+transpose(normalMatrix)*tangent),d,tangentOffset);
            n=normalize(normalMatrix*p);
            mv=modelViewMatrix*vec4(p,1.);
          }
        }
        float facing=dot(n,normalize(-mv.xyz));
        a=visible*smoothstep(.012,.067,offset)*mix(.21,1.,smoothstep(-.08,.20,facing))
          *(.44+.16*dissolve);
        gl_Position=projectionMatrix*mv;
        // Screen-space sizing matches the harder-edged capture grains after
        // the softer bloom below, independent of the pane dimensions.
        gl_PointSize=dpr*(1.85+trait.y*2.12);
      }
    `,
    fragmentShader: `
      uniform bool dark;
      varying float a;
      varying vec3 ink;
      void main(){
        float bloom=1.-smoothstep(.12,1.,length(gl_PointCoord-.5)*2.);
        if(bloom*a<.012)discard;
        vec3 rgb=ink;
        if(dark)rgb=clamp(rgb+(1.-2.*dot(rgb,vec3(.213,.715,.072))),0.,1.);
        gl_FragColor=vec4(rgb,a*bloom);
      }
    `,
  }));
  dust.renderOrder = 2;
  dust.frustumCulled = false; // bounded on the unit sphere, including shader drift
  dust.raycast = () => {};
  dust.onBeforeRender = renderer => { uniforms.dpr.value = renderer.getPixelRatio(); };
  return dust;
}

export async function field(_base, id, brush = particleBrushUniforms()) {
  // Retain the mount signature. These are now all analytic models with no
  // runtime dependency on GT display packets, archives or preview imagery.
  const w = [768, 512, 1024, 512][id], h = 512;
  const model = [CANONICAL_PINHOLE, CANONICAL_FISHEYE, CANONICAL_ERP, C023_UCM][id];
  const build = [
    () => rectangularMesh(...PIN_GRID, pinholeRay),
    () => fisheyeMesh(w, h),
    () => rectangularMesh(192, 96, erpRay),
    c023Mesh,
  ][id];
  const {pos, uv, tri} = build();
  const colors = [];
  for (let i=0;i<pos.length;i+=3) {
    // Same quantize/decode as Explorer (R,G,B)=(F,L,U), in linear working space.
    for (const k of [2,0,1]) colors.push(srgbLut[Math.round((1+pos[i+k])*127.5)]);
  }
  const g = new T.BufferGeometry();
  // Capture: render this same indexed geometry with clip coordinates 2*uv-1
  // and interpolate position. normalize(position).zxy gives native FLU.
  // Clear alpha to zero, use no blending/depth, and leave unmeshed UV transparent.
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(tri);
  g.computeBoundingSphere();
  const uniforms = {
    hit:{value:new T.Vector3()},power:{value:0},clock:{value:0},
    dissolve:{value:0},dark:{value:false},dpr:{value:1}, ...brush,
  };
  const flow = makeFlow(uniforms, stopClearance[id], [.165,.29,.30,.28][id]);
  const mesh = new T.Mesh(g, surfaceMaterial(uniforms));
  const dark = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  mesh.onBeforeRender = () => {
    const key = document.documentElement.dataset.theme;
    uniforms.dark.value = key === 'dark' || (key !== 'light' && !!dark?.matches);
  };
  const group = new T.Group();
  group.add(mesh, shell(uniforms));
  if (id !== 2) group.add(...edgeSkirt(uniforms, id, pos, colors), dustCloud(uniforms, id));
  return {group, mesh, uniforms, flow, w, h, n: pos.length / 3, ...model};
}

// Legacy atlas mount may still call this; the genuine shell is now in field().
export function graticule() { return new T.Group(); }
