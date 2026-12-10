import gallery from '../../public/fig/gallery/cases.json';

import standards from '../../public/fig/quantitative/standard-provenance.json';

const spheres: Record<string, number> = {
  'Pinhole · radial':5, 'Pinhole · tangential':7, 'Pinhole · combined':9,
  'Fisheye · radial':11, 'Fisheye · tangential':13, 'Fisheye · combined':15,
  'Fisheye · multimodal':16, 'Fisheye · shear':19,
  'Panorama · rotated':21, 'Catadioptric · mirror':23,
};
const motions: Record<string, [string, string]> = {
  'Single-axis pure rotation':['single_axis_rotation','The center stays fixed; the optical axis sweeps horizontally.'],
  'Multi-axis pure rotation':['multi_axis_rotation','The center stays fixed; the optical axis tilts horizontally and vertically.'],
  'Translation only':['translation_only','The center changes position; the optical axis stays fixed.'],
  'Low parallax':['low_parallax','The center moves one tenth as far as in full motion, with the same changes in aim.'],
  'Multi-axis rotation + translation':['rich','Both the center and the optical axis vary across frames.'],
  'Rotation + translation at 1% amplitude':['near_static','Center displacement and rotation are both reduced to one percent of full amplitude.'],
  'Recorded TartanAir V2 path':['tartanair_v2','The camera follows the recorded CarWelding path. The position inset is zoomed out tenfold.'],
};
// Preserve the archived source keys; format only the labels shown to readers.
export function cameraLabel(name: string) {
  return name.replace(/panorama/gi, 'ERP').replace(/\b(pinhole|fisheye|radial|tangential|combined|multimodal|shear|rotated|mirror|axis|pure|rotation|translation|only|parallax|amplitude|path)\b/g,
    word => word[0].toUpperCase() + word.slice(1));
}
export function preview(panel: string, name: string) {
  const base = import.meta.env.BASE_URL.replace(/\/$/,'')+'/fig/';
  if (panel === 'standard') {
    const example = standards[name as keyof typeof standards];
    if (!example) throw new Error('Missing Standard calibration: ' + name);
    return {src:base + example.asset, full:base + example.asset.replace(/-150\.webp$/, '.webp'), alt:`Representative ground-truth rays: ${cameraLabel(name)}, ${example.sequence}.`, width:150, height:150, type:'sphere'};
  }
  if (panel === 'motion') {
    const [file, alt] = motions[name];
    return {src:base+'quantitative/'+file+'.svg',alt, width:80, height:38, type:'pose'};
  }
  if (panel !== 'distortion' && panel !== 'ablation') return null;
  const id='dist-c'+String(spheres[name]).padStart(3,'0')+'-0';
  const specimen=gallery.find(item=>item.id===id);
  if(!specimen) throw new Error('Missing quantitative preview: '+name);
  return {src:base+'gallery/'+id+'/sphere-150.webp', full:base+'gallery/'+id+'/sphere.webp', alt:'Example ground-truth rays on the sphere: '+cameraLabel(name)+'.', width:150, height:150, type:'sphere'};
}
