#!/usr/bin/env bash
# Mechanical format conversion only: fixed-size coalesced GIF frames, no per-frame crop.
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p assets/original/runtime/characters assets/original/runtime/maps
for variant in plain scarf; do
  input="assets/original/previews/fox_b_run_preview_v001.gif"
  if [ "$variant" = "plain" ]; then
    input="assets/original/previews/fox_b_run_plain_preview_v001.gif"
  fi
  mkdir -p "$tmp/$variant"
  magick "$input" -coalesce -resize 208x208! -background none -gravity center -extent 256x256 "PNG32:$tmp/$variant/frame_%02d.png"
  test "$(find "$tmp/$variant" -name '*.png' | wc -l)" -eq 8
  magick montage "$tmp/$variant"/frame_*.png -tile 4x2 -geometry +0+0 -background none "PNG32:assets/original/runtime/characters/fox_${variant}_run.png"
done
magick assets/original/source/maps/morning_grove/v001/morning_grove_concept_v001.png -resize 1080x1920! -quality 88 assets/original/runtime/maps/morning_grove.webp
