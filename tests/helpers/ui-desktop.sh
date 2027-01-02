#!/usr/bin/env bash
# 在隔离持续集成桌面中运行。只有 Wayland 环境由 Xvfb 承载合成器。
set -euo pipefail
if [[ "$1" != mac && "${2:-}" != session ]]; then
  exec xvfb-run -a -s '-screen 0 1600x1000x24' dbus-run-session -- bash "$0" "$1" session
fi
export LIGHTMUSIC_UI_DESKTOP="$1"
# Linux 需要映射窗口表面才能获得合成帧和稳定的指针目标。
export LIGHTMUSIC_TEST_WINDOWS=visible
case "$1" in
  mac) [[ "$(uname)" == Darwin ]] ;;
  x11)
    unset WAYLAND_DISPLAY
    export XDG_SESSION_TYPE=x11
    openbox > "$RUNNER_TEMP/openbox.log" 2>&1 &
    sleep 1 ;;
  wayland)
    export XDG_RUNTIME_DIR="$(mktemp -d)"
    export WAYLAND_DISPLAY=wayland-lightmusic
    weston --no-config --backend=x11-backend.so --use-pixman --socket="$WAYLAND_DISPLAY" \
      --width=1536 --height=936 --idle-time=0 --log="$RUNNER_TEMP/weston.log" &
    compositor=$!
    trap 'kill "$compositor" 2>/dev/null || true' EXIT
    for i in {1..80}; do
      if [[ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ]]; then break; fi
      sleep .15
    done
    if [[ ! -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ]]; then
      echo "::error::$(tail -c 450 "$RUNNER_TEMP/weston.log" | tr '\n' ' ')"
      exit 1
    fi
    unset DISPLAY
    export XDG_SESSION_TYPE=wayland
    export GDK_BACKEND=wayland ;;
  *) exit 2 ;;
esac
printf '## Desktop controls · %s\n\n' "$1" >> "$GITHUB_STEP_SUMMARY"
failed=0
audit() {
  local name="$1" log="$RUNNER_TEMP/ui-$1.log" summary
  shift
  echo "::group::$name"
  if node "$@" > "$log" 2>&1; then
    echo "PASS $name"
    echo "::notice title=Desktop controls::PASS $name on $LIGHTMUSIC_UI_DESKTOP"
    printf -- '- PASS %s\n' "$name" >> "$GITHUB_STEP_SUMMARY"
  else
    failed=1
    summary="$(grep -vE 'node:internal|^ +at (node:|async )|^ +\^|^ *$' "$log" | tail -c 1500 | tr '\r\n' ' ')"
    echo "::error title=$name::$summary"
    printf -- '- FAIL %s\n' "$name" >> "$GITHUB_STEP_SUMMARY"
  fi
  if grep -q '^BACKEND WebGL2 false' "$log"; then
    echo "::warning::No WebGL2 on this desktop. Embedded controls checked, GPU drawing unavailable."
  fi
  grep -E '^(PASS|FAIL|BACKEND) ' "$log" | head -c 2200 >> "$GITHUB_STEP_SUMMARY" || true
  tail -n 32 "$log"
  echo "::endgroup::"
}
if [[ "${GITHUB_REF_NAME:-}" == "test/player-ui-cloud-favorites-f85be982-0102" ]]; then
  # 独立验证分支只运行模拟账号和临时曲库，不调用需要人工登录的联网测试。
  audit favorite-order node_modules/vitest/vitest.mjs run --config vitest.config.ts --maxWorkers=2 \
    tests/unit/account- tests/unit/source-accounts.test.ts tests/unit/favorites.test.ts \
    tests/unit/kugou-account.test.ts tests/unit/bilibili-account tests/unit/qishui-account.test.ts \
    tests/unit/website-accounts.test.ts tests/unit/upgraded-accounts.test.ts tests/unit/community-accounts.test.ts \
    tests/unit/ximalaya-account.test.ts tests/unit/source-session-restart.test.ts
  audit favorites tests/e2e/favorites.mjs --order
  audit cloud-likes tests/e2e/source-accounts.mjs
  exit "$failed"
fi
audit reflow tests/e2e/viewport-layout.mjs --interrupt
audit textareas tests/e2e/textarea-motion.mjs
audit windows tests/e2e/window-controls.mjs
audit hints tests/e2e/tooltips.mjs --controls-only
audit pickers tests/e2e/focus-rings.mjs
audit pages tests/e2e/browser-ui.mjs
audit settings tests/e2e/appearance.mjs --settings-ui
audit folia tests/e2e/studio.mjs --all
exit "$failed"
