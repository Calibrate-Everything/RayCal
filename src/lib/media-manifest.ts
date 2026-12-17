// Players and stills accept resolved URLs; only these adapters read a manifest.
export type ClipPoster = { src: string; srcset?: string; width?: number; height?: number };
export type ResponsiveImage = { src: string; srcset: string; width: number; height: number };
export type ResponsiveStill = ResponsiveImage & { full: string };
export type ClipVariant = { url: string; width: number };
export type ClipMedia = {
  frame?: {width: number; height: number};
  poster?: ClipPoster;
  // A single progressive file needs no manifest or rendition widths.
  mp4?: string | readonly ClipVariant[];
  hls?: string;
};

type ManifestAsset = {
  width: number;
  height: number;
  variants: readonly { src: string; width: number }[];
  hls?: string;
};
export type MediaManifest = { assets: Readonly<Record<string, ManifestAsset>> };
type ClipKeys = { poster?: string; mp4?: string; hls?: string };
type ResolveUrl = (path: string) => string;
const unchanged: ResolveUrl = path => path;

function asset(manifest: MediaManifest, key: string) {
  const entry = Object.hasOwn(manifest.assets, key) && manifest.assets[key];
  if (!entry || !entry.variants.length) throw new Error(`Media manifest has no variants for "${key}"`);
  return entry;
}

function variants(entry: ManifestAsset) {
  return [...entry.variants].sort((a, b) => a.width - b.width);
}

function responsive(entry: ManifestAsset, sizes: ManifestAsset['variants'], resolveUrl: ResolveUrl): ResponsiveImage {
  return {
    src: resolveUrl(sizes[0].src),
    srcset: sizes.map(({src, width}) => `${resolveUrl(src)} ${width}w`).join(', '),
    width: entry.width,
    height: entry.height,
  };
}

export function stillFromManifest(
  manifest: MediaManifest,
  key: string,
  resolveUrl: ResolveUrl = unchanged,
  previewMaxWidth = 1280,
): ResponsiveStill {
  const entry = asset(manifest, key);
  const all = variants(entry);
  const previews = all.filter(({width}) => width <= previewMaxWidth);
  // A small original may also be a valid preview; never make up a URL.
  const image = responsive(entry, previews.length ? previews : [all[0]], resolveUrl);
  return { ...image, full: resolveUrl(all.at(-1)!.src) };
}

export function clipFromManifest(
  manifest: MediaManifest,
  keys: ClipKeys,
  resolveUrl: ResolveUrl = unchanged,
): ClipMedia {
  const poster = keys.poster === undefined ? undefined : asset(manifest, keys.poster);
  const movie = keys.mp4 === undefined ? undefined : asset(manifest, keys.mp4);
  const hls = keys.hls ?? movie?.hls;
  const frame = movie ?? poster;
  return {
    frame: frame && {width: frame.width, height: frame.height},
    poster: poster && responsive(poster, variants(poster), resolveUrl),
    mp4: movie && variants(movie).map(({src, width}) => ({url: resolveUrl(src), width})),
    hls: hls && resolveUrl(hls),
  };
}
