#!/usr/bin/env bash
# Builds a release ZIP for cPanel / any static host (includes .htaccess).
# Usage: scripts/make-zip.sh [output.zip]     default: wealth-ledger-v<version>.zip
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' version.json)
OUT="${1:-wealth-ledger-v${VERSION}.zip}"
case "$OUT" in /*) ABS="$OUT";; *) ABS="$PWD/$OUT";; esac
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp -r index.html robots.txt version.json sw.js manifest.webmanifest css js assets vendor "$STAGE/"
cp LICENSE "$STAGE/"
cp CHANGELOG.md "$STAGE/assets/changelog.md" # shown in Settings, Updates and help
# sync.php and update.php sit at the root of the ZIP: extracted by hand the site can update itself, and an updater files them under server/.
cp deploy/php/sync.php deploy/php/update.php "$STAGE/"
cp deploy/hosting/htaccess.txt "$STAGE/.htaccess"
( cd "$STAGE" && zip -qr "$ABS" . )
sha256sum "$OUT" | tee "$OUT.sha256"
echo "Created $OUT ($(du -h "$OUT" | cut -f1))"
