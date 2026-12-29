export const CLIPS = {
    distorted: [
      ['dist-c019-1', 'Non-Radial Shear', 'Fisheye, TartanAir V2', 'Fisheye with <b>non-radial shear</b>, a distortion outside common lens models.'],
      ['ta-erprot-0', 'Rotated 360° Panorama', 'Equirectangular, TartanAir V2', 'A rotated <b>full 360&deg; &times; 180&deg; panorama</b>. Retracking adds tracks, in orange, in resampled pinhole views.'],
      ['dist-c023-1', 'Catadioptric', 'Hyperbolic mirror, Replica', 'A <b>catadioptric camera</b>: the image is a ring around a blind center.'],
      ['dist-c016-0', 'Multimodal Fisheye', 'Fisheye, TartanAir V2', 'A fisheye whose <b>radial resolution rises and falls</b> across the image.'],
      ['dist-c013-0', 'Tangential Fisheye', 'Fisheye, Replica', 'A fisheye with <b>strong tangential distortion</b>.'],
      ['dist-c009-0', 'Distorted Pinhole', 'Radial + tangential, TartanAir V2', 'A pinhole camera with <b>strong radial and tangential distortion</b>.'],
      ['ta-fisheye-0', '180° Fisheye', 'Equisolid, TartanAir V2', 'A <b>180&deg; equisolid fisheye</b> in a supermarket.'],
      ['re-fisheye-0', '180° Indoor Fisheye', 'Equisolid, Replica', 'The same lens, moving freely through a <b>room</b>.'],
    ],
    real: [
      ['euroc-0', 'EuRoC MAV', 'Real pinhole, drone', 'A <b>real pinhole camera</b> on a micro aerial vehicle (EuRoC, Machine Hall 05).'],
      ['tumvi-0', 'TUM-VI', 'Real fisheye, handheld', 'A <b>real handheld fisheye</b> (TUM-VI, Magistrale 3).'],
      ['kitti-pin-0', 'KITTI-360', 'Real pinhole, car', 'A <b>real camera on a car</b> (KITTI-360, drive 0010).'],
    ],
  };
export const WILD = [
    ['wv-commons-07-n06-syn', 'International Space Station', '0.13 px · FoV 150°', true],
    ['web-drone', 'FPV Drone over Fields', '0.15 px · 127°'],
    ['wv-pexels-4913623-s0-syn', 'FPV along a River', '0.18 px · 113°'],
    ['wv-pexels-15528796-s1-syn', 'FPV past a Castle Wall', '0.15 px · 114°'],
    ['wv-pexels-20492686-s0-real', 'FPV through a Ruin', '0.29 px · 105°'],
    ['wv-nm-5772739-s1-syn', 'Zipline', '0.14 px · 114°'],
    ['web-ski', 'Ski Run in a Forest', '0.14 px · 101°'],
  ];

// RayCal supplementary video package README + clips.tsv resolve the aliased
// ISS/drone/ski filenames; the other source IDs appear in the clip keys.
const pexels = id => ({label: 'Pexels', href: 'https://www.pexels.com/video/' + id + '/'});
export const WEB_SOURCES = {
  'wv-commons-07-n06-syn': {label: 'NASA',
    href: 'https://commons.wikimedia.org/wiki/File:Space_Station_Fisheye_Fly-Through_4K_(Ultra_HD).webm'},
  'web-drone': pexels(17263380),
  'wv-pexels-4913623-s0-syn': pexels(4913623),
  'wv-pexels-15528796-s1-syn': pexels(15528796),
  'wv-pexels-20492686-s0-real': pexels(20492686),
  'wv-nm-5772739-s1-syn': pexels(5772739),
  'web-ski': pexels(15092109),
};
