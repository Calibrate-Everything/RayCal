import manifest from '../../public/media/manifest.json';
import { clipFromManifest } from '../lib/media-manifest';

// The public package, not the existence of an MP4, determines HLS availability.
const masters = import.meta.glob('/public/media/hls/*/master.m3u8', { query: '?raw', import: 'default', eager: true });
const base = import.meta.env.BASE_URL.replace(/\/$/, '');

export function rayCalClip(id: string) {
  const hls = `/media/hls/${id}/master.m3u8`;
  return clipFromManifest(manifest, {
    poster: `assets/video/${id}.jpg`,
    mp4: `assets/video/${id}.mp4`,
    hls: Object.hasOwn(masters, '/public' + hls) ? hls : undefined,
  }, path => base + path);
}

export function rayCalRail(clips: readonly (readonly (string | boolean)[])[], sources?: Record<string, {label:string; href:string}>) {
  return clips.map(([id, title, caption]) => {
    if (typeof id !== 'string' || typeof title !== 'string' || typeof caption !== 'string') {
      throw new Error('Expected a RayCal rail item with an asset ID, title and caption');
    }
    if (sources && !sources[id]) throw new Error('Missing source for '+id);
    return { media: rayCalClip(id), title, caption, source:sources?.[id] };
  });
}
