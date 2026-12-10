#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
app="dist/Lenlu DJ.app"
out=dist/packages
mkdir -p "$out"
test -x "$app/Contents/MacOS/Lenlu DJ"
test -n "$(find "$app/Contents" -name index.html -print -quit)"
for component in libmixer.dylib '*portaudio*.dylib' native.js; do
  test -n "$(find "$app/Contents" -name "$component" -print -quit)"
done
ditto -c -k --sequesterRsrc --keepParent "$app" "$out/Lenlu-DJ.app.zip"
pkgbuild --component "$app" --install-location /Applications --identifier com.lenlugroups.lenludj --version "$(python -c 'from updater import VERSION; print(VERSION)')" "$out/Lenlu-DJ.pkg"
pkgutil --payload-files "$out/Lenlu-DJ.pkg" | grep 'Lenlu DJ.app/Contents/MacOS/Lenlu DJ$'
cp packaging/macos.sh "$out/"
