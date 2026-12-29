#!/usr/bin/env bash
# Build the scroll art directly from the 1080p opening master without upscaling.
set -euo pipefail
cd "$(dirname "$0")/.."
master=assets/video/hero.mp4
output=public/media
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# Each legacy f001..f149 still corresponds to the first of four source frames.
# Keep its phase, not the intervening compositions, while preserving source pixels.
sample="select='not(mod(n,4))',setpts=N/(30*TB)"
encode() {
  local name=$1 filter=$2 quality=$3
  local flags='+frag_keyframe+empty_moov+default_base_moof'
  if [[ $name == *-lite ]]; then flags='+faststart'; fi
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$master" \
    -vf "$sample${filter:+,$filter}" -frames:v 149 -an \
    -c:v libx264 -preset slow -pix_fmt yuv420p -crf "$quality" \
    -g 15 -keyint_min 15 -sc_threshold 0 -bf 0 -refs 4 -level:v 4.1 \
    -movflags "$flags" \
    "$tmp/scroll-sphere-$name.mp4"
}
encode wide '' 19
encode tall 'crop=960:1080' 19
encode wide-lite 'scale=768:432:flags=lanczos' 25
encode tall-lite 'crop=960:1080,scale=480:540:flags=lanczos' 25

ffmpeg -nostdin -hide_banner -loglevel error -i "$master" \
  -vf 'scale=in_color_matrix=bt709' -frames:v 1 "$tmp/frame.png"
magick "$tmp/frame.png" -strip -quality 79 "$tmp/hero-first-wide.webp"
magick "$tmp/frame.png" -gravity center -crop 960x1080+0+0 +repage \
  -strip -quality 79 "$tmp/hero-first-tall.webp"
magick "$tmp/frame.png" -thumbnail 32x18 -strip -quality 48 "$tmp/hero-preview.webp"

mv "$tmp"/{scroll-sphere-*.mp4,hero-first-*.webp} "$output/"
mv "$tmp/hero-preview.webp" src/assets/
