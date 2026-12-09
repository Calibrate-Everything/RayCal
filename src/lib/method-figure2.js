// Actual Figure 2 input stack, in paper order. Full uncropped texture and video
// use the same pixel coordinates. Poster textures are lossless source frame 1.
const dir = 'fig/method-figure2/';
export const methodFigure2 = [
  ['fisheye','Fisheye','KITTI-360 · Drive 0000 · image_02',1400,1400],
  ['erp','Equirectangular panorama','TartanAir · AbandonedFactory / P000',1024,512],
  ['c019','Non-radial shear fisheye','TartanAir · AbandonedFactory / P000',320,320],
].map(([id,label,scene,width,height]) => ({
  id,label,scene,width,height,
  video:dir+id+'-input.mp4',poster:dir+id+'-input.webp',
  tracks:dir+id+'-tracks.mp4',tracksPoster:dir+id+'-tracks.webp',
}));
