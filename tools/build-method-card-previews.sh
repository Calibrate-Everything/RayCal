#!/usr/bin/env bash
# Derive display posters only. Scientific textures, source frames and movies are never rewritten.
set -eu
cd "$(dirname "$0")/../public/fig/method-figure2"
for id in fisheye erp c019; do
  case "$id" in c019) width=320 ;; *) width=640 ;; esac
  for view in input tracks; do
    cwebp -quiet -q 84 -m 6 -resize "$width" 0 "$id-$view.webp" -o "$id-$view-preview.webp"
  done
done
