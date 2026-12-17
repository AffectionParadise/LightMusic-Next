#!/bin/sh
set -eu
dir=$(CDPATH='' cd -P -- "$(dirname -- "$0")" && pwd)
test -x "$dir/lightmusic"
apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$apps"
case "$dir" in
  *'"'*|*'%'*|*'$'*|*'\'*|*'`'*|*'
'*) echo "Choose a simpler installation path." >&2; exit 1 ;;
esac
cat > "$apps/org.lightmusic.desktop.electron.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=LightMusic
Name[zh_CN]=LightMusic
Exec="$dir/lightmusic"
Icon=$dir/lightmusic.png
StartupWMClass=lightmusic-next
Terminal=false
Categories=AudioVideo;Audio;Player;
EOF
