#!/bin/sh
set -eu
# The versioned archive immediately follows the marker at the end of this script.
archive() {
  line=$(awk '/^__LENLU_PAYLOAD__$/ {print NR+1; exit}' "$0")
  tail -n +"$line" "$0" | tar -xz -C "$1"
}
if [ "${1:-}" = "--extract" ]; then
  mkdir -p "$2"; archive "$2"; exit 0
fi
if [ "$(id -u)" != 0 ]; then
  echo "Install with: sudo sh \"$0\"" >&2
  exit 1
fi
install -d /opt/lenlu-dj /usr/local/bin /usr/share/applications /usr/share/pixmaps
stage=$(mktemp -d /opt/lenlu-dj/build-XXXXXX)
trap 'rm -rf "$stage"' EXIT
archive "$stage"
"$stage/resources/runtime/lenlu-dj" --dsp-selftest
chown root:root "$stage/chrome-sandbox"
chmod 4755 "$stage/chrome-sandbox"
chmod 755 "$stage"
ln -s "$stage" "$stage.next"
mv -Tf "$stage.next" /opt/lenlu-dj/current
trap - EXIT
ln -sfn /opt/lenlu-dj/current/lenlu-dj-studio /usr/local/bin/lenlu-dj
install -m 644 "$stage/resources/runtime/ui/icon.png" /usr/share/pixmaps/lenlu-dj.png
cat > /usr/share/applications/lenlu-dj.desktop <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Lenlu DJ
Exec=/usr/local/bin/lenlu-dj
Icon=lenlu-dj
Terminal=false
Categories=AudioVideo;Audio;Mixer;
DESKTOP
echo "Installed Lenlu DJ. Open it from the applications menu."
exit 0
__LENLU_PAYLOAD__
