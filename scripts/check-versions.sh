#!/usr/bin/env bash
# The version must be the same everywhere and the changelog must have a section for it.
# Usage: scripts/check-versions.sh [vX.Y.Z]     prints the version
set -euo pipefail
cd "$(dirname "$0")/.."
fail() { echo "::error::$1" >&2; exit 1; }
V=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' version.json)
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version.json has no usable version"
for f in package.json desktop/package.json; do
  [ "$(sed -n 's/^  "version": *"\([^"]*\)".*/\1/p' "$f")" = "$V" ] || fail "$f is not at $V. Run scripts/bump.sh"
done
grep -q "^const VERSION = '$V'" js/app/state.js || fail "js/app/state.js is not at $V. Run scripts/bump.sh"
! grep -oE '\?v=[0-9.]+' index.html | grep -vqx "?v=$V" || fail "index.html loads files of another version. Run scripts/bump.sh"
for f in js/app/*.js; do grep -q "src=\"$f?v=" index.html || fail "index.html does not load $f"; done
grep -q "^## \[$V\]" CHANGELOG.md || fail "CHANGELOG.md has no section for $V"
[ -z "${1:-}" ] || [ "$1" = "v$V" ] || fail "Tag $1 does not match version $V"
echo "$V"
