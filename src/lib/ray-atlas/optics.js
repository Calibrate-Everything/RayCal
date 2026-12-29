import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const AXIS_X = new T.Vector3(1, 0, 0);
const finish = (color, metalness, roughness) => new T.MeshStandardMaterial({ color, metalness, roughness });
// Keep the pinhole/panoramic fallback finishes independent of the illustrated rigs.
const chassis = finish(0x232a32, .32, .44);
const rubber = finish(0x1d222a, .05, .78);
const optic = new T.MeshPhysicalMaterial({
  color: 0x132d3d, metalness: .42, roughness: .13,
  clearcoat: 1, clearcoatRoughness: .08, iridescence: .38, iridescenceIOR: 1.6,
});

// Only glass and the working mirror face receive the outdoor reflection map.
function optical(material, envMapIntensity) {
  material.userData.rayAtlasOptical = true;
  material.envMapIntensity = envMapIntensity;
  return material;
}

const gripRubber = finish(0x171c22, 0, .94);
const brushedHardware = color => new T.MeshPhysicalMaterial({
  color, metalness: .58, roughness: .56, anisotropy: .42,
});
const fisheyeBarrel = finish(0x252e37, .24, .75);
const fisheyeMount = brushedHardware(0x647681);
const fisheyeTrim = finish(0x436467, .29, .67);
const blackenedGlassEdge = finish(0x131e26, .04, .86);
const fisheyeGlass = optical(new T.MeshPhysicalMaterial({
  color: 0x102e3d, metalness: .15, roughness: .115,
  clearcoat: 1, clearcoatRoughness: .065, iridescence: .39, iridescenceIOR: 1.58,
}), 1.75);

const cataBody = finish(0x303c46, .22, .77);
const cataBaffle = finish(0x19222b, .16, .8);
const cataPosts = brushedHardware(0x627581);
const cataBacking = finish(0x4b5c69, .57, .61);
const cataGlass = optical(new T.MeshPhysicalMaterial({
  color: 0x132838, metalness: .09, roughness: .14,
  clearcoat: .85, clearcoatRoughness: .085, iridescence: .26, iridescenceIOR: 1.48,
}), 1.25);
const cataMirror = optical(new T.MeshStandardMaterial({
  color: 0xcbd2d8, metalness: .98, roughness: .12, side: T.DoubleSide,
}), 1.1);

export const cameraModelCredits = [
  { title: 'Camera 01', creator: 'Rajil Jose Macatangay', source: 'https://polyhaven.com/a/Camera_01', license: 'CC0 1.0', licenseURL: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { title: '180° fisheye lens illustration', creator: 'Ray Atlas; front element based on US 3,734,600 A, Nikon (Example I)', source: 'https://patents.google.com/patent/US3734600A/en' },
  { title: 'Gopro Max - FREE download', creator: 'Alexandre Avranches', source: 'https://sketchfab.com/3d-models/gopro-max-free-download-5683fcf1216f43c9ad6075004cb3b15f', license: 'CC BY 4.0', licenseURL: 'https://creativecommons.org/licenses/by/4.0/' },
  { title: 'NeoVision HS3 hyperbolic mirror', creator: 'Kai (kai)', source: 'https://archive.org/details/thingiverse-14116', license: 'GPL-2.0', licenseURL: 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.html' },
];

function part(group, geometry, material, x = 0, y = 0, z = 0) {
  const node = new T.Mesh(geometry, material);
  node.position.set(x, y, z);
  group.add(node);
  return node;
}

function ring(group, points, material) {
  const profile = points.map(([r, z]) => new T.Vector2(r, z));
  const node = part(group, new T.LatheGeometry(profile, 96), material);
  // Lathe's axial coordinate is Y; attach to the optical +Z axis.
  node.rotateOnAxis(AXIS_X, Math.PI / 2);
  return node;
}

function splitSurfaces(geometry, materialIndex) {
  // Build one contiguous draw range per finish, without changing triangle winding.
  const { index } = geometry, buckets = [[], []];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    buckets[materialIndex(a, b, c)].push(a, b, c);
  }
  geometry.setIndex(buckets[0].concat(buckets[1]));
  geometry.clearGroups();
  geometry.addGroup(0, buckets[0].length, 0);
  geometry.addGroup(buckets[0].length, buckets[1].length, 1);
}

function tube(group, radius, back, front, material, x = 0, y = 0) {
  const node = part(group, new T.CylinderGeometry(radius, radius, front - back, 64),
    material, x, y, (front + back) / 2);
  node.rotateOnAxis(AXIS_X, Math.PI / 2);
  return node;
}

// The convex front surface follows the disclosed R1/R2 ratio and axial thickness
// of Nikon's 180° Example I. Aperture diameters are read approximately from Fig. 1;
// housing and coating are illustrative, not a claimed production Nikon SKU.
function fisheyeLens() {
  const lens = new T.Group();
  ring(lens, [[0,-.79], [.54,-.79], [.54,-.71], [.61,-.69], [.61,-.53],
    [.67,-.50], [.67,-.42], [.70,-.40], [.70,-.25], [.74,-.20],
    [.74,-.14], [.82,-.11], [.82,.01], [.89,.08], [.98,.28], [1,.39],
    [.98,.43], [.94,.43], [.92,.36], [.80,.23], [.50,.09], [0,.09]], fisheyeBarrel);
  ring(lens, [[.61,-.72], [.64,-.71], [.64,-.64], [.61,-.64]], fisheyeMount);
  ring(lens, [[.81,-.09], [.835,-.08], [.835,-.05], [.82,-.05]], fisheyeTrim);

  const grip = new T.InstancedMesh(new RoundedBoxGeometry(.062, .028, .22, 2, .01), gripRubber, 74);
  const rib = new T.Object3D();
  for (let i = 0; i < grip.count; i++) {
    const angle = i * Math.PI * 2 / grip.count;
    rib.position.set(.708 * Math.cos(angle), .708 * Math.sin(angle), -.34);
    rib.rotation.z = angle; rib.updateMatrix(); grip.setMatrixAt(i, rib.matrix);
  }
  grip.instanceMatrix.needsUpdate = true;
  grip.computeBoundingBox();
  lens.add(grip);

  // US 3,734,600 A Example I normalized to the visible front radius.
  const unit = .965 / 200, r1 = 581.25 * unit, r2 = 92.375 * unit;
  const apex = .66, thickness = 17.5 * unit, clearEdge = .965;
  const sag = (radius, distance) => radius - Math.sqrt(radius * radius - distance * distance);
  // Close the meniscus via edge and outward-facing convex front surface.
  const profile = [[0, apex - thickness]];
  for (let i = 1; i <= 28; i++) {
    const r = .995 * r2 * i / 28;
    profile.push([r, apex - thickness - sag(r2, r)]);
  }
  const edgeStart = profile.length - 1;
  profile.push([clearEdge, apex - thickness - sag(r2, .995 * r2)]);
  const frontStart = profile.length;
  for (let i = 48; i >= 0; i--) {
    const r = clearEdge * i / 48;
    profile.push([r, apex - sag(r1, r)]);
  }
  const glass = ring(lens, profile, [fisheyeGlass, blackenedGlassEdge]);
  // Lathe vertices run along the profile at each azimuth. Blacken the
  // connecting strips between the two polished curves, as on a ground rim.
  splitSurfaces(glass.geometry, (a, b, c) => {
    const j = Math.min(a % profile.length, b % profile.length, c % profile.length);
    return j >= edgeStart && j < frontStart ? 1 : 0;
  });
  return lens;
}

function finishMirror(mirror) {
  // The HS3 STL also contains a back, screw recess and cylindrical skirt.
  // Its working face starts at the +Y-facing Ø60 mm rim, 3.4 mm above the base.
  // Split by geometric face normal (vertex normals are smoothed across the rim).
  mirror.traverse(node => {
    if (!node.isMesh) return;
    const geo = node.geometry, pos = geo.attributes.position;
    splitSurfaces(geo, (a, b, c) => {
      const ax = pos.getX(a), az = pos.getZ(a);
      const normalY = (pos.getZ(b) - az) * (pos.getX(c) - ax)
        - (pos.getX(b) - ax) * (pos.getZ(c) - az);
      const onFace = normalY > 0 && Math.min(pos.getY(a), pos.getY(b), pos.getY(c)) >= .00339;
      return onFace ? 0 : 1;
    });
    node.material = [cataMirror, cataBacking];
  });
}

function mirrorCamera(mirror) {
  const model = new T.Group();
  part(model, new RoundedBoxGeometry(1.22, .96, .37, 4, .09), cataBody, 0, 0, -.61);
  tube(model, .42, -.43, -.36, cataPosts);
  tube(model, .32, -.38, -.12, cataBaffle);
  // Cylinder material slots are wall, forward cap, rear cap.
  tube(model, .23, -.14, -.09, [blackenedGlassEdge, cataGlass, cataBaffle]);
  const radius = .51;
  for (const angle of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) {
    const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
    tube(model, .021, -.43, .45, cataPosts, x, y);
    tube(model, .034, -.43, -.36, gripRubber, x, y);
    tube(model, .031, .40, .45, cataBaffle, x, y);
  }
  tube(model, .535, .40, .45, cataBody);
  tube(model, .532, .45, .48, cataBacking);
  if (mirror) {
    finishMirror(mirror);
    mirror.position.z = .40;
    // Source bounds: Ø60 mm and +Y apex 20.97 mm above the back plane.
    // Turn the apex toward the camera (-Z here, -Y once the rig is upright).
    mirror.rotation.x = -Math.PI / 2;
    mirror.scale.setScalar(1.032 / .060); // Display diameter / source diameter in glTF meters.
    model.add(mirror);
  } else {
    ring(model, Array.from({ length: 37 }, (_, i) => {
      const r = radius * i / 36;
      return [r, .40 - .36 * (1 - (r / radius) ** 1.6)];
    }), cataMirror);
  }
  // The catadioptric field rotates around local +Y; stand the assembly upright.
  model.rotation.x = -Math.PI / 2;
  return model;
}

// A restrained family-specific placeholder, used only if a local mesh fails to load.
function fallbackCamera(id) {
  const group = new T.Group();
  const isPanoramic = id === 2;
  const width = isPanoramic ? 1.12 : 1.96;
  const depth = isPanoramic ? .58 : .48;
  part(group, new RoundedBoxGeometry(width, isPanoramic ? 1.96 : 1.12, depth, 4, .13), chassis);
  const halves = isPanoramic ? [1, -1] : [1];
  for (const side of halves) {
    const optics = new T.Group();
    optics.position.set(isPanoramic ? .10 : .08, isPanoramic ? .45 : 0, 0);
    if (side < 0) optics.rotation.y = Math.PI;
    tube(optics, isPanoramic ? .40 : .53, depth / 2, isPanoramic ? .35 : .66, rubber);
    const cap = part(optics, new T.SphereGeometry(isPanoramic ? .36 : .43, 48, 24, 0, 2 * Math.PI, 0, Math.PI / 2),
      optic, 0, 0, isPanoramic ? .35 : .66);
    cap.rotation.x = Math.PI / 2;
    cap.scale.y = isPanoramic ? .57 : .16;
    group.add(optics);
  }
  return group;
}

function normalized(model, credit, fallback = false) {
  model.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(model, true);
  const size = bounds.getSize(new T.Vector3());
  const extent = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(extent) || extent <= 0) throw new Error('Invalid model geometry');
  const pose = new T.Group();
  pose.add(model);
  pose.scale.setScalar(2 / extent);
  pose.position.copy(bounds.getCenter(new T.Vector3()).multiplyScalar(-2 / extent));
  const group = new T.Group();
  group.name = fallback ? 'Camera illustration (mesh unavailable)' : credit.title;
  group.userData = { credit, fallback };
  group.add(pose);
  return group;
}

/** Pinhole, fisheye, panoramic, catadioptric. All centered; forward +Z, with a +Y mirror axis for the catadioptric field. */
export async function loadCameraModels(base = import.meta.env?.BASE_URL || '/') {
  const dir = base.replace(/\/?$/, '/') + 'ray-atlas/models/';
  const loader = new GLTFLoader();
  async function load(id, file, wrap = node => node) {
    const credit = cameraModelCredits[id];
    try {
      const { scene } = await loader.loadAsync(dir + file);
      return normalized(wrap(scene), credit);
    } catch (error) {
      console.warn('Ray Atlas model unavailable:', file, error);
      return normalized(id === 3 ? mirrorCamera(null) : fallbackCamera(id), credit, true);
    }
  }
  return Promise.all([
    load(0, 'pinhole-rangefinder.glb'),
    normalized(fisheyeLens(), cameraModelCredits[1]),
    load(2, 'panoramic-max.glb'),
    load(3, 'catadioptric-hs3.glb', mirrorCamera),
  ]);
}
