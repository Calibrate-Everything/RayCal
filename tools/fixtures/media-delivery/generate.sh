#!/usr/bin/env bash
# Make generated demo assets only on request, without touching shipped encodes.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:?Usage: bash tools/fixtures/media-delivery/generate.sh NEW_OUTPUT_DIRECTORY}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp "$here/author.json" "$tmp/"
ffmpeg -nostdin -hide_banner -loglevel error -f lavfi -i 'testsrc2=size=1280x720:rate=1' \
  -frames:v 1 -threads 1 -update 1 "$tmp/still.png"
ffmpeg -nostdin -hide_banner -loglevel error -f lavfi -i 'testsrc2=size=640x360:rate=30' \
  -f lavfi -i 'sine=frequency=220:sample_rate=48000' -t 20 -af 'volume=0.1' -ac 2 \
  -c:v libx264 -threads 2 -preset fast -pix_fmt yuv420p -c:a aac -movflags +faststart "$tmp/motion.mp4"
ffmpeg -nostdin -hide_banner -loglevel error -i "$tmp/motion.mp4" \
  -frames:v 1 -threads 1 -update 1 "$tmp/poster.png"
python3 "$here/../../package-media.py" "$tmp/author.json" --out "$out" --url-prefix /demo-media
