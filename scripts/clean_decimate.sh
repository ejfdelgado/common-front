#!/usr/bin/env bash
# For every *.glb in a folder, writes next to the original (originals are not modified):
#   1. <name><suffix>.glb                     Blender: Merge by Distance (Edit Mode) + Decimate (Collapse)
#   2. <name><suffix>_downscale.glb           gltf-transform resize (textures max TEXTURE_SIZE x TEXTURE_SIZE)
#   3. <name><suffix>_downscale_web.glb       gltf-transform webp (textures converted to WebP)
#
# Usage: ./clean_decimate.sh [DIR] [key=value ...]
#
#   key             default            meaning
#   dir             .                  folder with the .glb files (can also be given without "dir=")
#   suffix          _decimated         added to the output file names
#   ratio           0.1                decimate collapse ratio (0 < ratio <= 1)
#   merge_dist      0.0001             merge by distance threshold
#   texture_size    1024               max texture width/height for the resize stage (px)
#   blender         blender            Blender binary
#   gltf_transform  gltf-transform     gltf-transform binary
#
# Keys are case-insensitive. Except dir, the same names in UPPER CASE also work as environment
# variables (e.g. TEXTURE_SIZE=512 ./clean_decimate.sh); key=value arguments win over them.
#
# Examples:
#   ./clean_decimate.sh src/assets/models
#   ./clean_decimate.sh src/assets/models texture_size=512
#   ./clean_decimate.sh dir=~/Downloads suffix=_low ratio=0.25 merge_dist=0.001 texture_size=2048

set -u

usage() {
  sed -n '2,/^$/s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
}

# Defaults (environment variables override them, key=value arguments override both).
DIR="."   # not read from the environment: DIR is too generic a name
SUFFIX="${SUFFIX:-_decimated}"
RATIO="${RATIO:-0.1}"
MERGE_DIST="${MERGE_DIST:-0.0001}"
TEXTURE_SIZE="${TEXTURE_SIZE:-1024}"
BLENDER="${BLENDER:-blender}"
GLTF_TRANSFORM="${GLTF_TRANSFORM:-gltf-transform}"

for arg in "$@"; do
  case "$arg" in
    -h|--help|help) usage; exit 0 ;;
    *=*)
      key="${arg%%=*}"; value="${arg#*=}"
      value="${value/#\~/$HOME}"   # allow dir=~/Downloads
      case "${key,,}" in
        dir)            DIR="$value" ;;
        suffix)         SUFFIX="$value" ;;
        ratio)          RATIO="$value" ;;
        merge_dist)     MERGE_DIST="$value" ;;
        texture_size)   TEXTURE_SIZE="$value" ;;
        blender)        BLENDER="$value" ;;
        gltf_transform) GLTF_TRANSFORM="$value" ;;
        *) echo "Unknown key: $key (run with --help)" >&2; exit 2 ;;
      esac ;;
    *) DIR="$arg" ;;   # a bare argument is the folder
  esac
done

number='^([0-9]+\.?[0-9]*|\.[0-9]+)([eE][-+]?[0-9]+)?$'
if [[ -z "$SUFFIX" ]]; then
  echo "suffix must not be empty (outputs would overwrite the originals)" >&2; exit 2
fi
if ! [[ "$RATIO" =~ $number ]] || ! awk -v r="$RATIO" 'BEGIN { exit !(r > 0 && r <= 1) }'; then
  echo "ratio must be a number > 0 and <= 1, got: $RATIO" >&2; exit 2
fi
if ! [[ "$MERGE_DIST" =~ $number ]]; then
  echo "merge_dist must be a number >= 0, got: $MERGE_DIST" >&2; exit 2
fi
if ! [[ "$TEXTURE_SIZE" =~ ^[1-9][0-9]*$ ]]; then
  echo "texture_size must be a positive integer, got: $TEXTURE_SIZE" >&2; exit 2
fi

echo "dir=$DIR suffix=$SUFFIX ratio=$RATIO merge_dist=$MERGE_DIST texture_size=$TEXTURE_SIZE"

PY="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/clean_decimate.py"

for tool in "$BLENDER" "$GLTF_TRANSFORM"; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Not found: $tool (pass blender=... or gltf_transform=... with its path)" >&2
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
