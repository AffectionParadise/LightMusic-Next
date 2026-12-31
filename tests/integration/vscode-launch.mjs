import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { rendererPortAvailable } from '../../scripts/debug-port.ts'

const { configurations } = JSON.parse(readFileSync('.vscode/launch.json', 'utf8'))
const snapshot = configurations.find((item) => item.name === '快照主进程')
const hot = configurations.find((item) => item.name === 'LightMusic 主进程')
const script = '${workspaceFolder}/scripts/vscode-node.sh'

test('调试端口被占用时不连接已有实例，释放后可以重新附加', async () => {
  let contacts = 0
  const other = createServer((socket) => { contacts++; socket.destroy() })
  other.listen(0, '127.0.0.1')
  await once(other, 'listening')
  const { port } = other.address()
  try {
    assert.equal(await rendererPortAvailable(port), false)
    assert.equal(contacts, 0)
  } finally {
    await new Promise(resolve => other.close(resolve))
  }
  assert.equal(await rendererPortAvailable(port), true)
  assert.equal(await rendererPortAvailable(port), true)
})

for (const platform of ['osx', 'linux']) {
  test(platform + ' 两种调试入口保留参数和独立资料环境', () => {
    for (const config of [snapshot, hot]) {
      assert.deepEqual(config[platform], {
        runtimeExecutable: '/bin/sh',
        runtimeArgs: [script, config.runtimeExecutable ?? 'node', ...(config.runtimeArgs ?? [])]
      })
      assert.equal(config.env.ELECTRON_RUN_AS_NODE, null)
      const renderer = configurations.find((item) => item.name === config.serverReadyAction.name)
      assert.ok((config.args ?? config.runtimeArgs).some((arg) => arg.endsWith('=' + renderer.port)))
    }
    assert.notEqual(snapshot.env.LIGHTMUSIC_PROFILE, hot.env.LIGHTMUSIC_PROFILE)
  })
}

test('快速重启时等待正在退出的调试器释放端口，不与旧会话握手', async () => {
  let contacts = 0
  const previous = createServer(socket => { contacts++; socket.destroy() })
  previous.listen(0, '127.0.0.1')
  await once(previous, 'listening')
  const { port } = previous.address()
  const timer = setTimeout(() => previous.close(), 60)
  try {
    assert.equal(await rendererPortAvailable(port), true)
    assert.equal(contacts, 0)
  } finally {
    clearTimeout(timer)
    if (previous.listening) await new Promise(resolve => previous.close(resolve))
  }
})

// Windows 上借用 Git 自带的 POSIX 解释器。实际执行本机 Node.js，避免依赖用户的版本管理器。
const shell = process.platform === 'win32'
  ? resolve(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../usr/bin/sh.exe')
  : '/bin/sh'
const shellPath = (file) => file.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (_, drive) => '/' + drive.toLowerCase())

function launch(config, platform, directory, inherited = '') {
  mkdirSync('.scratch', { recursive: true })
  using home = mkdtempDisposableSync(resolve('.scratch/调试 F5-'))
  function executable(file, body) {
    mkdirSync(dirname(join(home.path, file)), { recursive: true })
    writeFileSync(join(home.path, file), '#!/bin/sh\n' + body + '\n', { mode: 0o755 })
  }
  executable('old/node', 'exit 1')
  executable(directory + '/node', `
    if [ "$1" = --input-type=module ] && [ -n "$NODE_OPTIONS$VSCODE_INSPECTOR_OPTIONS" ]; then exit 1; fi
    export SELECTED="\${0%/node}"
    exec "$TEST_NODE" "$@"
  `)
  // 只截取 npm 收到的参数，并通过 PATH 调用 node，避免真的启动热更新或重写共享产物。
  executable(directory + '/npm', 'exec node capture.mjs "$@"')
  writeFileSync(join(home.path, 'capture.mjs'), `
    const { SELECTED, NODE_OPTIONS, VSCODE_INSPECTOR_OPTIONS } = process.env
    console.log(JSON.stringify([SELECTED, NODE_OPTIONS, VSCODE_INSPECTOR_OPTIONS, ...process.argv.slice(2)]))
  `)
  const [, ...args] = config[platform].runtimeArgs
  if (config.program) args.push('capture.mjs', ...config.args)
  const result = spawnSync(shell, ['-c', `
    unset NVM_DIR NVM_BIN FNM_DIR FNM_MULTISHELL_PATH VOLTA_HOME XDG_DATA_HOME ASDF_DATA_DIR MISE_DATA_DIR
    export HOME="$PWD" PATH="$TEST_PATH" NODE_OPTIONS=--no-warnings VSCODE_INSPECTOR_OPTIONS=debug
    exec /bin/sh "$@"
  `, 'f5', shellPath(resolve('scripts/vscode-node.sh')), ...args], {
    cwd: home.path, encoding: 'utf8', timeout: 10000,
    env: { ...process.env, TEST_NODE: shellPath(process.execPath), TEST_PATH: inherited.replaceAll('~', shellPath(home.path)) }
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const [selected, ...forwarded] = JSON.parse(result.stdout)
  assert.equal(shellPath(selected), shellPath(home.path) + '/' + directory)
  assert.deepEqual(forwarded, ['--no-warnings', 'debug', ...(config.args ?? config.runtimeArgs)])
}

test('跳过 PATH 中的失效版本，保留后续含空格的安装路径', () => {
  launch(snapshot, 'linux', 'active node/bin', '~/old:~/active node/bin')
})
test('空 PATH 下快照可使用 macOS 的 fnm 安装', () => {
  launch(snapshot, 'osx', 'Library/Application Support/fnm/node-versions/v26.0.0/installation/bin')
})
test('热更新直接使用 nvm 的 Node，启动参数不经命令解释器二次解析', () => {
  assert.equal(hot.program, '${workspaceFolder}/scripts/debug-hot.mjs')
  assert.equal(hot.runtimeExecutable, undefined)
  assert.equal(hot.windows.runtimeExecutable, undefined)
  assert.equal(hot.runtimeArgs, undefined)
  assert.equal(hot.args[0], '--remoteDebuggingPort=' + configurations.find(c => c.name === hot.serverReadyAction.name).port)
  launch(hot, 'linux', '.nvm/versions/node/v26.0.0/bin', '~/old')
})
