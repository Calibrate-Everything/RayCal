import * as T from 'three';

// Reference: Domenico Bruzzese's Blurry / DOFlinesrenderer:
// https://domenicobrz.github.io/webgl/projects/DOFlinesrenderer/
// libs/shaders/line.js scatters sampled points along each segment into a 3-D ball
// scaled by camera-space focal error; libs/main.js accumulates those additive
// samples over time, and libs/shaders/postproc.js normalizes and tone maps them.
// Here we integrate whole, depth-tested views across a 2-D circular entrance
// pupil each frame. Meshes, points, lines and semi-transparent image planes all
// use the same lens geometry. No point scatter, history, or screen-space blur.

const COLS = 4;
const ROWS = 3;
const TAU = 2 * Math.PI;

// Each ring stands for an annulus whose area is proportional to its tap count.
function disk(inner, outer) {
  if (!inner) return Array.from({length: outer}, (_, i) => [
    Math.SQRT1_2 * Math.cos(TAU * (i + .5) / outer),
    Math.SQRT1_2 * Math.sin(TAU * (i + .5) / outer),
  ]);
  const split = inner / (inner + outer);
  return [
    ...disk(0, inner).map(p => p.map(x => x * Math.sqrt(split))),
    ...disk(0, outer).map(([x, y]) => {
      const a = .29;
      const radius = Math.sqrt(1 + split);
      return [radius * (x * Math.cos(a) - y * Math.sin(a)),
        radius * (x * Math.sin(a) + y * Math.cos(a))];
    }),
  ];
}

const CENTER = [[0,0]];
const MOBILE = disk(3, 5);
const FULL = disk(4, 8);

/**
 * One instance per WebGLRenderer. Render a normal Three.js scene and perspective
 * camera (including textured capture planes). blur is [0, 1]; time is in seconds.
 * camera.userData.focusDistance can override the starting distance; otherwise
 * start at the camera-space depth of world origin. Use dispose() on teardown.
 */
export function createFocus(renderer, {dual = false} = {}) {
  const rows = dual ? 2 * ROWS : ROWS;
  const lens = new T.PerspectiveCamera();
  lens.matrixWorldAutoUpdate = false;
  const move = new T.Matrix4();
  const screen = new T.Scene();
  const screenCamera = new T.Camera();
  const viewport = new T.Vector4();
  const premultiplied = renderer.getContextAttributes().premultipliedAlpha;
  const uniforms = {
    tiles: {value: null}, inset: {value: new T.Vector2()}, count: {value: 0},
    encoded: {value: true}, premultiply: {value: premultiplied},
    blendFactor: {value: 0}, cheapRadius: {value:new T.Vector2()},
    guardBounds: {value: new T.Vector4(0, 0, 1, 1)},
    guardFeather: {value: new T.Vector2()},
  };
  // Full-screen triangle. Each texel stores composited RGBA for one lens ray.
  // Average coverage independently of color to preserve the transparent canvas.
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new T.ShaderMaterial({
    name: 'RayAtlas aperture resolve',
    uniforms,
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    vertexShader: `
      varying vec2 v;
      void main() {
        v = position.xy * .5 + .5;
        gl_Position = vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 v;
      uniform sampler2D tiles;
      uniform vec2 inset;
      uniform int count;
      uniform bool encoded, premultiply;
      uniform float blendFactor;uniform vec2 cheapRadius;
      uniform vec4 guardBounds;
      uniform vec2 guardFeather;
      vec4 linearSample(vec2 p) {
        vec4 a = texture2D(tiles, p / vec2(${COLS}., ${rows}.));
        if (encoded && a.a > 0.) {
          a.rgb = sRGBTransferEOTF(vec4(a.rgb / a.a, 1.)).rgb * a.a;
        }
        return a;
      }
      void main() {
        vec2 p = clamp(v, inset, 1. - inset);
        vec4 sum = vec4(0.);
        for (int i = 0; i < ${COLS * ROWS}; ++i) {
          if (i >= count) break;
          vec2 offset=vec2(0.);
          bool cheap=cheapRadius.x>0.;
          if(cheap){float angle=float(i)*2.399963;offset=cheapRadius*sqrt((float(i)+.5)/float(count))*vec2(cos(angle),sin(angle));}
          vec2 cell = cheap ? vec2(0.) : vec2(float(i % ${COLS}), float(i / ${COLS}));
          vec4 a = linearSample(clamp(p+offset,inset,1.-inset) + cell);
          if (blendFactor > 0.) {
            // Each bank stores a separate composited subject. Weight linear
            // premultiplied RGB and coverage, not translucent layers over one
            // another, so equal coverage is conserved throughout the blend.
            a = mix(a, linearSample(clamp(p+offset,inset,1.-inset) + cell + vec2(0., ${ROWS}.)), blendFactor);
          }
          sum += a;
        }
        vec3 rgb = sum.rgb / max(sum.a, 1e-6);
        float alpha = sum.a / float(count);
        if (guardFeather.x > 0.) {
          vec2 edge = min(v - guardBounds.xy, guardBounds.zw - v);
          vec2 fade = smoothstep(vec2(0.), guardFeather, edge);
          alpha *= fade.x * fade.y;
          if (alpha < 0.5 / 255.) rgb = vec3(0.);
        }
        if (encoded) rgb = sRGBTransferOETF(vec4(rgb, 1.)).rgb;
        gl_FragColor = vec4(premultiply ? rgb * alpha : rgb, alpha);
      }`,
  });
  const triangle = new T.Mesh(geometry, material);
  triangle.frustumCulled = false;
  screen.add(triangle);

  let atlas = null;
  let disposed = false;
  let pendingDraw = null, resolved = false;

  function configure(camera) {
    const output = renderer.getRenderTarget();
    const ratio = output ? 1 : renderer.getPixelRatio();
    if (output) viewport.copy(output.viewport);
    else renderer.getViewport(viewport);
    if (viewport.z < 2 || viewport.w < 2) return null;

    // Cap geometry passes and total rasterization work on narrow/HiDPI layouts.
    // Budget the two crossfade banks together, rather than silently doubling
    // the heaviest geometry pass count right at the change of camera.
    const tight = camera.userData.atlasBudget <= 4;
    // Do not change the pupil pattern when a crossfade bank drops out or
    // focus nears its endpoint: individual highlights would relocate in one frame.
    const samples = tight ? CENTER : dual || viewport.z * (camera.userData.atlasNominalScaleX ?? 1) < 360 ? MOBILE : FULL;
    const pixelsWide = viewport.z * ratio;
    const pixelsHigh = viewport.w * ratio;
    const maxSide = renderer.capabilities.maxTextureSize;
    const scale = Math.min(1, 1 / ratio, Math.sqrt((tight?42000:132000) / (pixelsWide * pixelsHigh)),
      maxSide / (COLS * pixelsWide), maxSide / (rows * pixelsHigh));
    const w = Math.max(2, Math.floor(pixelsWide * scale));
    const h = Math.max(2, Math.floor(pixelsHigh * scale));

    if (!atlas) {
      atlas = new T.WebGLRenderTarget(w * COLS, h * rows, {minFilter: T.LinearFilter});
      // Three r182 enables its canvas shader output path for isXRRenderTarget.
      // Reuse that path for canvas resolves: the atlas mixes built-in materials
      // with already-display-encoded ShaderMaterials. RGBA8 stores those values
      // verbatim (not an sRGB texture with an extra hardware transfer function).
      atlas.texture.internalFormat = 'RGBA8';
      atlas.scissorTest = true;
      uniforms.tiles.value = atlas.texture;
    } else {
      atlas.setSize(w * COLS, h * rows);
    }
    atlas.isXRRenderTarget = !output;
    atlas.texture.colorSpace = output ? T.LinearSRGBColorSpace : renderer.outputColorSpace;
    return {output, tight, samples, pixelsHigh, w, h};
  }

  // Allocate the actual aperture buffer before the first focus pull. Issue
  // a tiny offscreen draw to upload geometry and textures, not just programs.
  // Never resolve a warm-up frame into the visible canvas.
  function warm(scene, camera, next, restore) {
    if (disposed || renderer.getRenderTarget() || !configure(camera)) return;
    atlas.viewport.set(0, 0, 4, 4);
    atlas.scissor.copy(atlas.viewport);
    try {
      renderer.setRenderTarget(atlas);
      if (!resolved) renderer.render(scene, camera);
      next();
      renderer.render(scene, camera);
      pendingDraw = next;
    } finally {
      restore();
      renderer.setRenderTarget(null);
    }
  }

  // Some drivers defer compilation until the first draw on the actual
  // multisampled back buffer. Touch a tiny scissor rect before the normal
  // scene clears it, so no temporary frame becomes visible.
  function primeResolve(scene, camera, select, current) {
    if (!pendingDraw || !select || disposed || !renderer.autoClear || renderer.getRenderTarget()) return;
    const scissor = renderer.getScissor(new T.Vector4());
    const test = renderer.getScissorTest();
    try {
      renderer.setScissor(0,0,4,4);
      renderer.setScissorTest(true);
      pendingDraw();
      renderer.render(scene, camera);
      if (resolved) return;
      uniforms.count.value = 1;
      renderer.render(screen, screenCamera);
      material.blending = T.CustomBlending;
      material.blendSrc = T.ConstantAlphaFactor;
      material.blendDst = T.OneMinusConstantAlphaFactor;
      renderer.render(screen, screenCamera);
      resolved = true;
    } finally {
      pendingDraw = null;
      select(current);
      material.blending = T.NoBlending;
      renderer.setScissor(scissor);
      renderer.setScissorTest(test);
    }
  }

  function render(scene, camera, blur, time = 0, sources) {
    const strength = T.MathUtils.clamp(blur, 0, 1);
    if (disposed || !(strength > .025) || !camera.isPerspectiveCamera ||
        camera.reversedDepth || renderer.xr.isPresenting) {
      if (sources) sources.select(sources.mix >= .5 ? 1 : 0);
      renderer.render(scene, camera);
      return;
    }

    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    const layout = configure(camera);
    if (!layout) return;
    const {output, tight, samples, pixelsHigh, w, h} = layout;
    uniforms.inset.value.set(.5 / w, .5 / h);
    uniforms.count.value = tight ? 8 : samples.length;
    // Approximate the pupil in the resolve on slow renderers. Both source
    // poses still update every frame, without repeating dense scene geometry.
    uniforms.cheapRadius.value.set(tight?.044*strength:0,tight?.044*strength*w/h:0);
    if (camera.userData.atlasGuardBounds && camera.userData.atlasGuardFeather) {
      uniforms.guardBounds.value.copy(camera.userData.atlasGuardBounds);
      uniforms.guardFeather.value.copy(camera.userData.atlasGuardFeather);
    } else {
      uniforms.guardFeather.value.set(0, 0);
    }
    const blending = dual && sources;
    uniforms.blendFactor.value = blending ? T.MathUtils.clamp(sources.mix, 0, 1) : 0;
    uniforms.encoded.value = !output && T.ColorManagement.getTransfer(renderer.outputColorSpace) === T.SRGBTransfer;
    uniforms.premultiply.value = !!output || premultiplied;

    camera.updateWorldMatrix(true, false);
    const centerDepth = -camera.matrixWorldInverse.elements[14];
    const chosenDepth = camera.userData.focusDistance;
    const at = Number.isFinite(chosenDepth) && chosenDepth > camera.near
      ? chosenDepth : Math.max(centerDepth, camera.near * 4, 1);
    // Move the subject out of focus as the pupil opens, including at the
    // center of the atlas where leaving the focal plane fixed would do little.
    const focus = at * (1 + 1.5 * strength);
    const aperture = at * .10 * strength;
    const roll = .45 + (Number.isFinite(time) ? time * .10 : 0);
    const cos = Math.cos(roll), sin = Math.sin(roll);

    lens.layers.mask = camera.layers.mask;
    lens.near = camera.near;
    lens.far = camera.far;
    const autoClear = renderer.autoClear;
    const autoClearColor = renderer.autoClearColor;
    const autoClearDepth = renderer.autoClearDepth;
    const pointScale=camera.userData.atlasRasterScale;
    if(pointScale)pointScale.value=h/pixelsHigh;
    try {
      renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = true;
      for (let bank = 0; bank < (blending ? 2 : 1); ++bank) {
        if (blending) sources.select(bank);
        for (let i = 0; i < samples.length; ++i) {
          const [x, y] = samples[i];
          const dx = aperture * (x * cos - y * sin);
          const dy = aperture * (x * sin + y * cos);
          lens.matrixWorld.copy(camera.matrixWorld).multiply(move.makeTranslation(dx, dy, 0));
          lens.matrixWorldInverse.copy(lens.matrixWorld).invert();
          lens.projectionMatrix.copy(camera.projectionMatrix);
          // Shift the principal point alongside the pupil. A point at z = -focus
          // projects to the same pixel for all samples; its pixel deviation at a
          // positive axial distance z is proportional to (1/focus - 1/z).
          const p = lens.projectionMatrix.elements;
          p[8] -= (p[0] * dx + p[4] * dy) / focus;
          p[9] -= (p[1] * dx + p[5] * dy) / focus;
          lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();

          atlas.viewport.set((i % COLS) * w, (bank * ROWS + Math.floor(i / COLS)) * h, w, h);
          atlas.scissor.copy(atlas.viewport);
          renderer.setRenderTarget(atlas);
          renderer.render(scene, lens);
        }
      }
    } finally {
      if(pointScale)pointScale.value=1;
      renderer.autoClear = autoClear;
      renderer.autoClearColor = autoClearColor;
      renderer.autoClearDepth = autoClearDepth;
      renderer.setRenderTarget(output, face, level);
    }
    // Use original clear policy on the destination. The triangle then replaces
    // its color, including empty alpha, without blending against a previous frame.
    // Within the near-focus band, converge to a *native* sample of the
    // same live pose. The low-resolution atlas cannot resolve a tiny grain
    // even when its pupil has shrunk to a fraction of a pixel.
    const weight=T.MathUtils.smoothstep(strength,.025,.50);
    if(weight<1 && !sources){
      renderer.render(scene,camera);
      material.blending=T.CustomBlending;
      material.blendSrc=T.ConstantAlphaFactor;
      material.blendDst=T.OneMinusConstantAlphaFactor;
      material.blendAlpha=weight;
      renderer.autoClear=false;
    }
    try{renderer.render(screen, screenCamera);}
    finally{renderer.autoClear=autoClear;material.blending=T.NoBlending;}
  }

  return {
    render, warm, primeResolve,
    compileResolve: () => renderer.compileAsync(screen, screenCamera),
    dispose() {
      atlas?.dispose();
      atlas = null;
      uniforms.tiles.value = null;
      geometry.dispose();
      material.dispose();
      disposed = true;
    },
  };
}
