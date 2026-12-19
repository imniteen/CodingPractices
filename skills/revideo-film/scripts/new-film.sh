#!/usr/bin/env bash
# Make a new film project from the skill's template and install its packages.
#   new-film.sh <folder>
set -euo pipefail
dest="${1:?usage: new-film.sh <folder>}"
here="$(cd "$(dirname "$0")/.." && pwd)"
[ -e "$dest" ] && { echo "$dest already exists" >&2; exit 1; }
cp -R "$here/template" "$dest"
cd "$dest"
mkdir -p out
npm install --no-audit --no-fund
echo "ready: $dest"
