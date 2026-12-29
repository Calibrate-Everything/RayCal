#!/usr/bin/env bash
# A single, light first-visit animation from the original scroll-driven sequence.
set -eu
cd "$(dirname "$0")/.."
frames=()
for n in 1 9 17 25 33 41 49 57 65 73 81 89 97 105 113 121 129 137 145 149; do
  frames+=("$(printf 'assets/hero/f%03d.jpg' "$n")")
done
magick -delay 9 "${frames[@]}" -resize 320x -strip -quality 50 -loop 1 public/cover/arrival.webp
