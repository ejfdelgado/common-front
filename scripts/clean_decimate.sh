#!/usr/bin/env bash
# For every *.glb in a folder, writes next to the original (originals are not modified):
#   1. <name><suffix>.glb                     Blender: Merge by Distance (Edit Mode) + Decimate (Collapse)
#   2. <name><suffix>_downscale.glb           gltf-transform resize (textures max TEXTURE_SIZE x TEXTURE_SIZE)
#   3. <name><suffix>_downscale_web.glb       gltf-transform webp (textures converted to WebP)
#
# Usage: ./clean_decimate.sh [DIR] [SUFFIX] [RATIO] [MERGE_DIST]
#   DIR         folder with the .glb files      (default: current folder)
#   SUFFIX      added to the file name          (default: _decimated)
#   RATIO       decimate collapse ratio         (default: 0.1)
#   MERGE_DIST  merge by distance threshold     (default: 0.0001)
#
# Environment:
#   BLENDER=/path/to/blender              Blender binary          (default: blender)
#   GLTF_TRANSFORM=/path/to/gltf-transform                        (default: gltf-transform)
#   TEXTURE_SIZE=1024                     max texture width/height for the resize stage

set -u

DIR="${1:-.}"
SUFFIX="${2:-_decimated}"
RATIO="${3:-0.1}"
MERGE_DIST="${4:-0.0001}"
BLENDER="${BLENDER:-blender}"
GLTF_TRANSFORM="${GLTF_TRANSFORM:-gltf-transform}"
TEXTURE_SIZE="${TEXTURE_SIZE:-1024}"
PY="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/clean_decimate.py"

for tool in "$BLENDER" "$GLTF_TRANSFORM"; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Not found: $tool (set BLENDER=... or GLTF_TRANSFORM=... to its path)" >&2
    exit 1
  fi
done
if [ ! -d "$DIR" ]; then
  echo "Not a folder: $DIR" >&2
  exit 1
fi

# Runs a command quietly; prints its output only if it fails.
run() {
  local log status
  log="$("$@" 2>&1)"
  status=$?
  if [ "$status" -ne 0 ]; then
    echo "$log" | tail -20 >&2
  fi
  return "$status"
}

shopt -s nullglob nocaseglob
ok=0; failed=0; skipped=0

for f in "$DIR"/*.glb; do
  base="${f%.*}"
  # Don't re-process outputs from a previous run.
  if [[ "$base" == *"$SUFFIX" || "$base" == *"${SUFFIX}_downscale" || "$base" == *"${SUFFIX}_downscale_web" ]]; then
    skipped=$((skipped + 1))
    continue
  fi
  decimated="${base}${SUFFIX}.glb"
  downscaled="${base}${SUFFIX}_downscale.glb"
  web="${base}${SUFFIX}_downscale_web.glb"
  echo "==> $f"

  # Stage 1: Blender merge by distance + decimate.
  log="$("$BLENDER" -b --factory-startup -P "$PY" -- "$f" "$decimated" "$RATIO" "$MERGE_DIST" 2>&1)"
  status=$?
  grep -E '^  |ERROR|Error' <<<"$log"
  if [ "$status" -ne 0 ] || [ ! -f "$decimated" ]; then
    echo "  FAILED (blender): $f" >&2
    failed=$((failed + 1))
    continue
  fi

  # Stage 2: downscale textures.
  if ! run "$GLTF_TRANSFORM" resize "$decimated" "$downscaled" --width "$TEXTURE_SIZE" --height "$TEXTURE_SIZE"; then
    echo "  FAILED (resize): $f" >&2
    failed=$((failed + 1))
    continue
  fi
  echo "  resized textures (max ${TEXTURE_SIZE}px): $downscaled"

  # Stage 3: convert textures to WebP.
  if ! run "$GLTF_TRANSFORM" webp "$downscaled" "$web"; then
    echo "  FAILED (webp): $f" >&2
    failed=$((failed + 1))
    continue
  fi
  echo "  webp: $web ($(du -h "$f" | cut -f1) -> $(du -h "$web" | cut -f1))"
  ok=$((ok + 1))
done

echo "Done: $ok ok, $failed failed, $skipped skipped (outputs of a previous run)."
[ "$failed" -eq 0 ]
