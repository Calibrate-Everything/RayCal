// The observer looks out into the same fixed world as the simulated sensor.
// This backdrop is in the body scene, never in the camera model's spin group.
// No second cubemap, PMREM, fullscreen opaque skybox, or HTML background.
import * as T from 'three';

export function sceneBackdrop(cube) {
  const mat = new T.ShaderMaterial({
    uniforms:{ sky:{value:cube} },
    side:T.BackSide, transparent:true, depthTest:true, depthWrite:false,
    vertexShader:`
      varying vec3 pointInWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        pointInWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader:`
      varying vec3 pointInWorld;
      uniform samplerCube sky;
      void main(){
        vec3 sight = normalize(pointInWorld - cameraPosition);
        // Feather by how far this sightline passes from the displayed model,
        // not screen UV: invariant to orientation, aspect, and overscan.
        float missDistance = length(cross(cameraPosition, sight));
        float alpha = .27 * (1. - smoothstep(.64, 1.47, missDistance));
        if (alpha < .002) discard;
        vec3 rgb = textureCube(sky, sight).rgb;
        rgb = mix(vec3(dot(rgb, vec3(.2126, .7152, .0722))), rgb, .83);
        gl_FragColor = vec4(rgb, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(14, 32, 20), mat);
  sky.name = 'Faint world environment behind illustrated camera';
  sky.renderOrder = -100;
  sky.raycast = () => {};
  return sky;
}
