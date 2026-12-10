// The player receives resolved URLs. Projects using a generated manifest can
// adapt it here without coupling the player to that manifest or its asset keys.
export type ClipPoster = { src: string; srcset?: string; width?: number; height?: number };
export type ClipVariant = { url: string; width: number };
export type ClipMedia = {
  poster?: ClipPoster;
  // A single progressive file needs no manifest or rendition widths.
  mp4?: string | readonly ClipVariant[];
  hls?: string;
};

type ManifestAsset = {
  width: number;
  height: number;
  variants: readonly { src: string; width: number }[];
};
type MediaManifest = { assets: Readonly<Record<string, ManifestAsset>> };
type ClipKeys = { poster?: string; mp4?: string; hls?: string };

export function clipFromManifest(
  manifest: MediaManifest,
  keys: ClipKeys,
  resolveUrl: (path: string) => string = path => path,
): ClipMedia {
  function asset(key: string | undefined) {
    if (key === undefined) return;
    const entry = manifest.assets[key];
    if (!entry?.variants.length) throw new Error(`Media manifest has no variants for "${key}"`);
    return entry;
  }
  const poster = asset(keys.poster);
  const mp4 = asset(keys.mp4);
  const variants = (entry: ManifestAsset) => entry.variants
    .map(({src, width}) => ({url: resolveUrl(src), width}))
    .sort((a, b) => a.width - b.width);
  const sizes = poster && variants(poster);
  return {
    poster: poster && sizes && {
      src: sizes[0].url,
      srcset: sizes.map(({url, width}) => `${url} ${width}w`).join(', '),
      width: poster.width,
      height: poster.height,
    },
    mp4: mp4 && variants(mp4),
    hls: keys.hls && resolveUrl(keys.hls),
  };
}
