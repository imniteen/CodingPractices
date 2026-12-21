#!/usr/bin/env bash
# Make a new film project from the skill's template and install its packages.
#   new-film.sh <folder>      (same as: node new-film.mjs <folder>)
set -euo pipefail
exec node "$(cd "$(dirname "$0")" && pwd)/new-film.mjs" "$@"
