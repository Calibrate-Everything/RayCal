// Actual Figure 2 input stack, in paper order. Full uncropped texture and video
// use the same pixel coordinates. Poster textures are lossless source frame 1.
// Frontend cards draw RoMa v2 chained tracks (tools/figure2-roma-tracks.py) over
// the same input video; track coordinates use the video's raster (clip).
const dir = 'fig/method-figure2/';
export const methodFigure2 = [
  ['fisheye','Fisheye','KITTI-360 · Drive 0000 · image_02',1400,1400,700,700],
  ['erp','Equirectangular panorama','TartanAir · AbandonedFactory / P000',1024,512,1024,512],
  ['c019','Non-radial shear fisheye','TartanAir · AbandonedFactory / P000',320,320,320,320],
].map(([id,label,scene,width,height,clipWidth,clipHeight]) => ({
  id,label,scene,width,height,
  video:dir+id+'-input.mp4',poster:dir+id+'-input.webp',
  tracks:dir+id+'-tracks.i16',tracksPoster:dir+id+'-input-preview.webp',
  clip:{width:clipWidth,height:clipHeight,fps:10,frames:30,posterFrame:1},
}));
