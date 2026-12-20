#!/bin/sh
# Self-extracting installer. Keep the payload after the marker and the final exit.
set -eu
PATH=/usr/bin:/bin
export PATH
self=$(readlink -f -- "$0")
gui=
if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  if command -v zenity >/dev/null; then gui=zenity
  elif command -v kdialog >/dev/null; then gui=kdialog
  fi
fi
notify() {
  case $gui in
    zenity) zenity --info --title=LightMusic --no-markup --text="$1" ;;
    kdialog) kdialog --title LightMusic --msgbox "$1" ;;
    *) printf '%s\n' "$1" ;;
  esac
}
fail() { notify "$1" >&2; exit 1; }

[ "$(uname -m)" = "@CPU@" ] || fail '处理器架构不匹配，请下载对应版本。'
mode=${1:-}
if [ -z "$mode" ]; then
  case $gui in
    zenity)
      mode=$(zenity --list --radiolist --title=LightMusic --text='选择安装范围' \
        --column='' --column=scope --column='安装范围' --hide-column=2 --print-column=2 \
        TRUE user '仅为我' FALSE system '所有用户（需要管理员权限）') || exit 0 ;;
    kdialog)
      mode=$(kdialog --title LightMusic --radiolist '选择安装范围' \
        user '仅为我' on system '所有用户（需要管理员权限）' off) || exit 0 ;;
    *)
      [ -t 0 ] || fail '请在终端运行安装包并选择 --user 或 --system。'
      printf 'LightMusic  1) 仅为我  2) 所有用户（需要管理员权限）  q) 取消  [1] '
      read -r answer || exit 0
      case $answer in 1|'') mode=user ;; 2) mode=system ;; *) exit 0 ;; esac ;;
  esac
  mode=--$mode
fi
case $mode in
  --user)
    [ "$(id -u)" != 0 ] || fail '仅为我安装请使用普通账户运行。'
    parent="${HOME:?}/.local/opt"
    apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications" ;;
  --system)
    if [ "$(id -u)" != 0 ]; then
      if [ -n "$gui" ] && command -v pkexec >/dev/null; then
        pkexec /bin/sh "$self" --system || fail '系统安装未完成。'
        notify '已安装到 /opt/LightMusic。'
        exit 0
      fi
      [ -t 0 ] && command -v sudo >/dev/null || fail '请在终端使用 sudo sh 运行安装包并指定 --system。'
      exec sudo /bin/sh "$self" --system
    fi
    umask 022
    parent=/opt
    apps=/usr/local/share/applications ;;
  *) fail '用法：sh 安装包.run [--user | --system]' ;;
esac
target=$parent/LightMusic
case "$target" in
  *'"'*|*'%'*|*'$'*|*'\'*|*'`'*|*'
'*) fail '安装路径包含不支持的字符。' ;;
esac
mkdir -p "$parent" "$apps"
stage=$(mktemp -d "$parent/.lightmusic-install.XXXXXXXX")
launcher=
cleanup() {
  if [ -n "$launcher" ]; then rm -f -- "$launcher"; fi
  if [ -d "$stage/previous" ] && [ ! -e "$target" ]; then
    mv -T -- "$stage/previous" "$target" || return
  fi
  if [ ! -e "$stage/previous" ]; then rm -rf -- "$stage"; fi
}
trap cleanup EXIT
trap 'exit 1' INT HUP TERM
offset=$(awk '/^__LIGHTMUSIC_PAYLOAD__$/ {print NR+1; exit}' "$self")
test -n "$offset"
tail -n +"$offset" "$self" > "$stage/payload.tar.gz"
printf '%s  %s\n' '@SHA256@' "$stage/payload.tar.gz" | sha256sum -c - >/dev/null || fail '安装包不完整。'
tar --no-same-owner -xzf "$stage/payload.tar.gz" -C "$stage"
test -x "$stage/LightMusic/lightmusic"
test -f "$stage/LightMusic/resources/app.asar"
test -f "$stage/LightMusic/.lightmusic-installed"
launcher=$(mktemp "$apps/.lightmusic.XXXXXXXX")
cat > "$launcher" <<EOF
[Desktop Entry]
Type=Application
Name=LightMusic
Exec="$target/lightmusic"
Icon=$target/lightmusic.png
StartupWMClass=lightmusic-next
Terminal=false
Categories=AudioVideo;Audio;Player;
EOF
chmod 644 "$launcher"
if [ -e "$target" ] || [ -L "$target" ]; then
  [ ! -L "$target" ] && [ -f "$target/.lightmusic-installed" ] && [ ! -e "$target/LightMusic Data" ] ||
    fail '目标目录包含其他文件或旧版资料，请先备份并移走该目录。'
  mv -T -- "$target" "$stage/previous"
fi
mv -T -- "$stage/LightMusic" "$target"
if ! mv -T -- "$launcher" "$apps/org.lightmusic.desktop.electron.desktop"; then
  mv -T -- "$target" "$stage/LightMusic"
  exit 1
fi
launcher=
if [ -d "$stage/previous" ]; then rm -rf -- "$stage/previous"; fi
notify "LightMusic 已安装到 $target"
exit 0
__LIGHTMUSIC_PAYLOAD__
