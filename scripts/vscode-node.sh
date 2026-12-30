#!/bin/sh
# 图形界面启动的 VS Code 可能没有加载终端中的版本管理器。仅补充本次调试的环境。
set -eu
tool=$1
shift
case "$tool" in node|npm) ;; *) exit 2 ;; esac

inherited=${PATH:+$PATH:}
PATH=${PATH:+$PATH:}/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/opt/local/bin:/snap/bin
export PATH

bin=
node_only=
find_node() {
  for dir do
    case "$dir" in /*) ;; *) continue ;; esac
    [ -f "$dir/node" ] && [ -x "$dir/node" ] || continue
    # 快照与 Folia 的入口依赖 import.meta.main。探测进程不应触发调试器自动附加。
    major=$(NODE_OPTIONS= VSCODE_INSPECTOR_OPTIONS= "$dir/node" --input-type=module -e \
      'if (typeof import.meta.main !== "boolean") process.exit(1); process.stdout.write(process.versions.node.split(".")[0])' 2>/dev/null) || continue
    case "$major" in ''|*[!0-9]*) continue ;; esac
    if [ "$tool" = npm ] && { [ ! -f "$dir/npm" ] || [ ! -x "$dir/npm" ]; }; then
      node_only=${node_only:-$dir}
      continue
    fi
    # 补查多个版本时首选项目开发使用的 Node.js 26。
    if [ "$major" = 26 ]; then
      bin=$dir
      return
    fi
    bin=${bin:-$dir}
  done
}

# 按原顺序逐项尝试，跳过失效的旧版本，保留路径中的空格。
while [ -n "$inherited" ] && [ -z "$bin" ]; do
  find_node "${inherited%%:*}"
  inherited=${inherited#*:}
done
if [ -z "$bin" ] && [ -n "${HOME:-}" ]; then
  data=${XDG_DATA_HOME:-$HOME/.local/share}
  find_node "${NVM_BIN:-}" "${FNM_MULTISHELL_PATH:+$FNM_MULTISHELL_PATH/bin}" \
    "$HOME/.nvmd/bin" "${VOLTA_HOME:-$HOME/.volta}/bin" "$HOME/.local/bin" \
    "${ASDF_DATA_DIR:-$HOME/.asdf}/shims" "${MISE_DATA_DIR:-$data/mise}/shims" "$HOME/.nodenv/shims" \
    "${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin "$data"/nvm/versions/node/v*/bin \
    "${FNM_DIR:-$data/fnm}"/node-versions/v*/installation/bin \
    "$HOME/Library/Application Support/fnm"/node-versions/v*/installation/bin
fi
if [ -z "$bin" ]; then
  find_node /opt/homebrew/bin /opt/homebrew/opt/node@26/bin /usr/local/bin /usr/local/opt/node@26/bin \
    /usr/bin /bin /opt/local/bin /snap/bin
fi

# 发行版可能将 npm 单独安装。优先使用同一目录的配套版本，再尝试现有的 npm。
if [ -z "$bin" ] && [ -n "$node_only" ]; then
  if ! command -v npm >/dev/null; then
    echo "轻音热更新找不到 npm。请为 $node_only/node 安装配套的 npm，重新打开 VS Code 后再按 F5。" >&2
    exit 127
  fi
  bin=$node_only
fi
if [ -z "$bin" ]; then
  echo '轻音找不到可用的 Node.js。请启用 Node.js 26，用 node -v 确认后从该终端重新打开 VS Code。' >&2
  exit 127
fi
PATH=$bin:$PATH
exec "$tool" "$@"
