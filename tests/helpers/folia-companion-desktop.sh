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
      backend=$(node tests/helpers/folia-webgl-probe.mjs)
      export FOLIA_GL_BACKEND="$backend"
    elif [[ -z "$devices" ]]; then
      export FOLIA_SOFTWARE=1
    fi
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
# 对照连续切换。每次只把一个目标画布作为新进程的第一个动效，保留全部文件和时钟检查。
node --input-type=module <<'NODE' || stage=$?
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const file = '.scratch/runs/folia-companions.json'
const batch = Number(process.env.FOLIA_INTEL_BATCH)
const first = Math.floor(17 * (batch - 1) / 4)
const end = Math.floor(17 * batch / 4)
let result
for (let index = first; index < end; index++) {
  rmSync(file, { force: true })
  const task = spawnSync(process.execPath, ['tests/e2e/folia-companions.mjs'], {
    stdio: 'inherit', env: { ...process.env, FOLIA_COLD_INDEX: String(index) }
  })
  if (task.status !== 0) process.exitCode = 1
  const run = JSON.parse(readFileSync(file, 'utf8'))
  if (!result) result = { backend: run.backend, formats: run.formats, rows: [] }
  if (run.rows.length !== 1 || !run.backend.pixels || run.backend.renderer !== result.backend.renderer ||
      run.backend.arch !== result.backend.arch || JSON.stringify(run.formats) !== JSON.stringify(result.formats)) {
    process.exitCode = 1
    result.error = run.error || result.error || '独立运行缺少可比较的绘制记录'
  }
  result.rows.push(...run.rows)
}
writeFileSync(file, JSON.stringify(result))
NODE
[[ "$stage" == 0 && "$normal" == 0 ]]
