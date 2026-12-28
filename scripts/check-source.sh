#!/usr/bin/env bash
# What the app must never contain: addresses of other sites, inline handlers, eval, and changed libraries.
set -euo pipefail
cd "$(dirname "$0")/.."
APP=(index.html css/app.css sw.js js/*.js js/app/*.js)
if grep -nE "https?://" "${APP[@]}" | grep -vE "https?://(www\.w3\.org|github\.com)/"; then
  echo "::error::Address of another site found. The app must make no third-party requests"; exit 1
fi
if grep -nE "\beval\(|new Function\(|document\.write\(|\son(click|error|load|input|change)=[\"']" "${APP[@]}"; then
  echo "::error::Unsafe pattern found"; exit 1
fi
( cd vendor && sha256sum --quiet -c SHA256SUMS )
for f in deploy/php/*.php; do php -l "$f" > /dev/null; done
echo "Source checks passed"
