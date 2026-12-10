#!/bin/bash
set -eu
pid=$1
archive=$2
target=$3
while kill -0 "$pid" 2>/dev/null; do sleep 1; done
stage=$(mktemp -d "$(dirname "$target")/.lenlu-update.XXXXXXXX")
/usr/bin/ditto -x -k "$archive" "$stage"
new="$stage/Lenlu DJ.app"
test -x "$new/Contents/MacOS/Lenlu DJ"
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$new/Contents/Info.plist")" = com.lenlugroups.lenludj
mv "$target" "$stage/previous.app"
if mv "$new" "$target"; then
    rm -rf "$stage"
    rm -f "$archive"
else
    mv "$stage/previous.app" "$target"
    exit 1
fi
