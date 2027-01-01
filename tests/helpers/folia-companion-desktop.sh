#!/usr/bin/env bash
# Linux 必须映射窗口表面才能采到合成帧，Wayland 客户端不得借用合成器的 X11 连接。
set -euo pipefail
case "$1" in
  mac|mac-intel)
    [[ "$(uname -s)" == Darwin && "$(sysctl -in sysctl.proc_translated)" != 1 ]]
    if [[ "$1" == mac-intel ]]; then
      [[ "$(uname -m)" == x86_64 ]]
      export FOLIA_ARCH=x64
    else
      [[ "$(uname -m)" == arm64 ]]
      export FOLIA_ARCH=arm64
    fi
    devices=$(swift -e 'import Metal; print(MTLCopyAllDevices().map { $0.name }.joined(separator: ", "))')
    export METAL_DEVICES="$devices"
    if [[ "$1" == mac-intel ]]; then
      # 设备枚举只表示系统发布了接口。用本地着色器验证 Metal 的实际提交与读回。
      if ! swift tests/helpers/folia-intel-metal.swift; then
        echo "::warning title=Metal::Native compute probe could not run"
      fi
      # 直接检查宿主机能否提供桌面加速上下文，不能把允许软件回退的读回记成硬件通过。
      if ! xcrun clang -std=c11 tests/helpers/folia-intel-gl.c -framework OpenGL -o "$RUNNER_TEMP/folia-gl" ||
          ! "$RUNNER_TEMP/folia-gl"; then
        echo "::warning title=OpenGL core::Native context probe could not run"
      fi
      backend=$(node tests/helpers/folia-webgl-probe.mjs)
      export FOLIA_GL_BACKEND="$backend"
    elif [[ -z "$devices" ]]; then
      export FOLIA_SOFTWARE=1
    fi
    ;;
  win32)
    # 托管 Windows 虚拟机使用固定的软件渲染路径。硬件读回仍单独在本机核对。
    [[ "$RUNNER_OS" == Windows ]]
    export FOLIA_GL_BACKEND=swift
    ;;
  x11|wayland)
    if [[ "${2:-}" != session ]]; then
      exec xvfb-run -a -s '-screen 0 1600x1000x24' dbus-run-session -- bash "$0" "$1" session
    fi
    export XDG_SESSION_TYPE="$1"
    if [[ "$1" == x11 ]]; then
      unset WAYLAND_DISPLAY
      openbox > "$RUNNER_TEMP/openbox.log" 2>&1 &
      sleep 1
    else
      XDG_RUNTIME_DIR="$(mktemp -d)"
      export XDG_RUNTIME_DIR WAYLAND_DISPLAY=wayland-lightmusic
      weston --no-config --backend=x11-backend.so --use-pixman --socket="$WAYLAND_DISPLAY" \
        --width=1536 --height=936 --idle-time=0 --log="$RUNNER_TEMP/weston.log" &
      compositor=$!
      trap 'kill "$compositor" 2>/dev/null || true' EXIT
      for i in {1..80}; do
        if [[ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ]]; then break; fi
        sleep .15
      done
      if [[ ! -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ]]; then
        tail -n 15 "$RUNNER_TEMP/weston.log"
        exit 1
      fi
      unset DISPLAY
      export GDK_BACKEND=wayland
    fi
    ;;
  *) exit 2 ;;
esac
export LIGHTMUSIC_UI_DESKTOP="$1" LIGHTMUSIC_TEST_WINDOWS=visible
if [[ "$1" == win32 ]]; then export LIGHTMUSIC_TEST_WINDOWS=hidden; fi
# 两个窗口测试即使其中一个失败，也要跑完另一套并保留独立的结果。
normal=0
stage=0
node tests/e2e/lyric-companions.mjs > "$RUNNER_TEMP/companion-windows.log" 2>&1 || normal=$?
if [[ "$normal" == 0 ]]; then
  echo '::notice title=Player windows::Regular player and desktop lyrics passed'
else
  tail -n 24 "$RUNNER_TEMP/companion-windows.log"
  echo "::error title=Player windows::$(grep -E 'Error|^ *at file:|Timeout|Expected' "$RUNNER_TEMP/companion-windows.log" | head -n 2 | tr '\n' ' ' | cut -c 1-250)"
fi
node tests/e2e/folia-companions.mjs || stage=$?
[[ "$stage" == 0 && "$normal" == 0 ]]
