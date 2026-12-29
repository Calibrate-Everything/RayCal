#!/usr/bin/env bash
# From the repository root: build a stand-alone demo outside the production site.
set -euo pipefail
out="${1:?Pass an empty output directory for the static demo}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
test -z "$(ls -A "$out")" || { echo "Output directory must be empty" >&2; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
bash tools/fixtures/media-delivery/generate.sh "$tmp/demo-media"
DEMO_MEDIA_ROOT="$tmp" node node_modules/astro/bin/astro.mjs build --config tools/fixtures/site-kit/astro.config.mjs --outDir "$out"
