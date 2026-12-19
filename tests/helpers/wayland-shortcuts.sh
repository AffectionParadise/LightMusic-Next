#!/usr/bin/env bash
# Disposable CI session. Xvfb hosts only KWin's nested screen; the player has no DISPLAY.
set -euo pipefail
echo "::notice::Starting isolated compositor with $(id -un)"
export KWIN_COMPOSE=Q
trap 'echo "::error::Wayland helper failed near line $LINENO"' ERR
export XDG_CURRENT_DESKTOP=KDE XDG_SESSION_TYPE=wayland KDE_FULL_SESSION=true
export XDG_RUNTIME_DIR="$(mktemp -d)"
export WAYLAND_DISPLAY=wayland-lightmusic
export LIBGL_ALWAYS_SOFTWARE=1
export XDG_DATA_HOME="$XDG_RUNTIME_DIR/data"
export XDG_CONFIG_HOME="$XDG_RUNTIME_DIR/config"
mkdir -p "$XDG_DATA_HOME/applications" "$XDG_CONFIG_HOME/xdg-desktop-portal"
cat > "$XDG_CONFIG_HOME/xdg-desktop-portal/portals.conf" <<'EOF'
[preferred]
default=kde
EOF
cat > "$XDG_DATA_HOME/applications/org.lightmusic.desktop.electron.desktop" <<EOF
[Desktop Entry]
Name=LightMusic
Type=Application
Exec=$PWD/node_modules/electron/dist/electron $PWD
EOF
dbus-update-activation-environment XDG_CURRENT_DESKTOP XDG_SESSION_TYPE KDE_FULL_SESSION XDG_RUNTIME_DIR XDG_DATA_HOME XDG_CONFIG_HOME WAYLAND_DISPLAY DISPLAY
kwin_wayland --x11-display "$DISPLAY" --socket "$WAYLAND_DISPLAY" --width 1440 --height 960 > "$XDG_RUNTIME_DIR/kwin.log" 2>&1 &
kwin=$!
trap 'echo "::notice::KWin exit $(tail -c 650 "$XDG_RUNTIME_DIR/kwin.log" | tr "\n\r" " ")";tail -15 "$XDG_RUNTIME_DIR/kwin.log"; kill "$kwin" 2>/dev/null || true' EXIT
for i in {1..80}; do if test -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"; then break; fi; sleep .2; done
test -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"
export QT_QPA_PLATFORM=wayland
dbus-update-activation-environment QT_QPA_PLATFORM
sleep 1
/usr/libexec/xdg-desktop-portal --verbose > "$XDG_RUNTIME_DIR/frontend.log" 2>&1 &
for i in {1..20}; do
  if gdbus introspect --session --dest org.freedesktop.portal.Desktop --object-path /org/freedesktop/portal/desktop > "$XDG_RUNTIME_DIR/portals" 2>&1 && grep -qF 'interface org.freedesktop.portal.GlobalShortcuts' "$XDG_RUNTIME_DIR/portals"; then break; fi
  sleep .5
done
if ! grep -qF 'interface org.freedesktop.portal.GlobalShortcuts' "$XDG_RUNTIME_DIR/portals"; then
  echo "::error::No global shortcuts portal $(head -c 250 "$XDG_RUNTIME_DIR/portals" | tr '\n' ' ') $(tail -c 1000 "$XDG_RUNTIME_DIR/frontend.log" | tr '\n' ' ')"
  exit 1
fi
echo "::notice::KWin Wayland socket ready with desktop GlobalShortcuts portal"
xdotool search --onlyvisible --class 'kwin' windowfocus || xdotool mousemove 700 500 click 1
dbus-monitor --session "interface='org.freedesktop.portal.GlobalShortcuts'" "interface='org.freedesktop.impl.portal.GlobalShortcuts'" "interface='org.freedesktop.portal.Request'" > "$XDG_RUNTIME_DIR/portal.log" &
monitor=$!
status=0
node tests/e2e/player-shortcuts.mjs wayland || status=$?
kill "$monitor" || true
echo "::notice::Response $(tail -50 "$XDG_RUNTIME_DIR/portal.log" | tr -s ' ' | tr '\n' ' ')"
echo "::notice::Config $(cat "$XDG_CONFIG_HOME/kglobalshortcutsrc" 2>/dev/null | grep -iE 'lightmusic|shift\+k' | tail -10 | tr '\n' ' ')"
echo "::notice::Focus $(xdotool getwindowfocus getwindowname) $(xdotool search --onlyvisible --name . getwindowname %@ | tr '\n' ' ')"
echo "::notice::Screen $(import -window root png:- | tesseract stdin stdout 2>/dev/null | tr '\n' ' ')"
echo "::notice::KWin $(tail -10 "$XDG_RUNTIME_DIR/kwin.log" | tr '\n' ' ')"
grep -E 'member=|preferred_trigger|accelerator|org.lightmusic|CTRL|SHIFT|trigger_description' "$XDG_RUNTIME_DIR/portal.log" | tail -40
echo "::notice::Portal trace: $(grep -oE 'member=[A-Za-z]+|org.lightmusic.desktop.electron|CTRL[^"]{1,40}' "$XDG_RUNTIME_DIR/portal.log" | tail -36 | tr '\n' ' ')"
exit "$status"
