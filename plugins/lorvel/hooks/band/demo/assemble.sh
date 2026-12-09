#!/bin/sh
# Lays out the LO-706 demo as a dev mod named lorvel-band-demo in the folder
# given: its manifest, a hooks.json naming the demo entry, this band/ folder
# (less this script and the contract) and the contract as types/index.d.ts.
#
#   sh plugins/lorvel/hooks/band/demo/assemble.sh <mod folder>
#
# A copy, not a symlink: an atom names its plugin in its source, so the files
# load only under the name they were written for.
set -eu

target=${1:?usage: assemble.sh <mod folder>}
case $target in
  /*) ;;
  *) echo "assemble.sh: give an absolute path" >&2; exit 2 ;;
esac

if [ -f "$target/.claude-plugin/plugin.json" ] && ! grep -q '"name": "lorvel-band-demo"' "$target/.claude-plugin/plugin.json"; then
  echo "assemble.sh: $target holds another plugin; give an empty folder or the demo's own" >&2
  exit 2
fi

demo=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
band=$(dirname -- "$demo")

mkdir -p "$target/.claude-plugin" "$target/hooks/band" "$target/types"

cat > "$target/.claude-plugin/plugin.json" <<'JSON'
{
  "name": "lorvel-band-demo",
  "version": "0.1.0",
  "description": "LO-706 demo: the Lorvel band above the prompt, on hand-written data",
  "types": "./types/index.d.ts"
}
JSON

cat > "$target/hooks/hooks.json" <<'JSON'
{ "modules": ["./band/demo/register.tsx"] }
JSON

rsync -a --delete --exclude 'assemble.sh' --exclude 'state.d.ts' "$band/" "$target/hooks/band/"
cp "$demo/state.d.ts" "$target/types/index.d.ts"
