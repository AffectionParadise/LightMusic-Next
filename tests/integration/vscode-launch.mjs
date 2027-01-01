import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { debugIcons } from '../../scripts/debug-icons.ts'
import { rendererPortAvailable } from '../../scripts/debug-port.ts'
import { createRendererCheck } from '../../scripts/debug-snapshot.mjs'

const { configurations, compounds } = JSON.parse(readFileSync('.vscode/launch.json', 'utf8'))
const snapshot = configurations.find((item) => item.name === '快照主进程')
const hot = configurations.find((item) => item.name === 'LightMusic 主进程')
const script = '${workspaceFolder}/scripts/vscode-node.sh'

test('开发图标清单保留全部名称、原始图像和热更新依赖，混合模块照常处理', async () => {
  const plugin = debugIcons()
  assert.equal(plugin.apply, 'serve')
  const root = resolve('src/renderer/src/ui/icons')
  for (const group of ['interface', 'library', 'lyric', 'playback']) {
    const file = join(root, group + 'Icons.ts')
    const source = readFileSync(file, 'utf8')
    const watched = []
    const context = { addWatchFile: path => watched.push(resolve(path)) }
    const output = await plugin.transform.call(context, source, file)
    const icons = await import('data:text/javascript;base64,' + Buffer.from(output.code).toString('base64'))
    const entries = [...source.matchAll(/default as (\w+) \} from '([^']+)\?inline'/g)]
    assert.ok(entries.length > 0)
    assert.deepEqual(Object.keys(icons).sort(), entries.map(([, name]) => name).sort())
    assert.deepEqual(watched, entries.map(([, , path]) => resolve(root, path)))
    for (const [, name, path] of entries) {
      const data = readFileSync(resolve(root, path), 'base64')
      assert.ok(icons[name] === 'data:image/svg+xml;base64,' + data, name)
    }
    assert.equal(await plugin.transform.call(context, source + '\nexport const other = 1', file), undefined)
    assert.equal(await plugin.transform.call(context, source, file + '?raw'), undefined)
  }
})

test('快照与热更新保留顶部悬浮工具栏和可选启动入口', () => {
  const settings = JSON.parse(readFileSync('.vscode/settings.json', 'utf8'))
  assert.equal(settings['debug.toolBarLocation'], 'floating')
  for (const config of [snapshot, hot]) {
    const entry = compounds.find(c => c.configurations.includes(config.name))
    assert.ok(entry && !entry.presentation?.hidden && entry.stopAll)
  }
})

test('渲染调试等待短时封面任务结束，允许稳定常驻的空地址线程', () => {
  const page = { type: 'page', url: 'file:///snapshot/index.html#main', targetId: 'main' }
  const worker = { type: 'worker', url: '', targetId: 'worker' }
  const cover = { type: 'worker', url: 'file:///palette.worker-a.js', targetId: 'palette' }
  const ready = createRendererCheck(page.url)
  assert.equal(ready([page, worker], 0), false)
  assert.equal(ready([worker, page], 3000), false)
  assert.equal(ready([page, worker], 3150), true)
  assert.equal(ready([page, worker, cover], 3300), false)
  assert.equal(ready([page, { ...cover, targetId: 'new' }, worker], 6500), false)
  assert.equal(ready([page], 6650), false)
  assert.equal(ready([page], 6800), false)
  assert.equal(ready([page], 7150), true)
})

test('首帧后迟到的工作线程及同名替换都要重新确认，不能在空闲任务前附加', () => {
  const page = { type: 'page', url: 'file:///snapshot/index.html#main', targetId: 'main' }
  const search = { type: 'worker', url: 'file:///musicSearch.worker-a.js', targetId: 'search' }
  const ready = createRendererCheck(page.url)
  assert.equal(ready([page], 0), false)
  assert.equal(ready([page], 150), false)
  assert.equal(ready([page, search], 350), false)
  assert.equal(ready([page, search], 950), false)
  assert.equal(ready([page, { ...search, targetId: 'new' }], 3400), false)
  assert.equal(ready([page], 3550), false)
  assert.equal(ready([page], 4050), true)
})

test('渲染目标更换、采样失败或标识不完整时不能沿用上次的稳定状态', () => {
  const page = { type: 'page', url: 'file:///snapshot/index.html#main', targetId: 'main' }
  const ready = createRendererCheck(page.url)
  for (const targets of [undefined, [], [{ ...page, url: 'file:///other/index.html#main' }],
    [{ ...page, targetId: 'replacement' }], [page, { type: 'worker', url: '' }]]) {
    assert.equal(ready([page], 0), false)
    assert.equal(ready(targets, 300), false)
    assert.equal(ready([page], 600), false)
    assert.equal(ready(undefined, 900), false)
  }
})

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
  ? resolve(execFileSync('git', ['--exec-path'], { windowsHide: true, encoding: 'utf8' }).trim(), '../../../usr/bin/sh.exe')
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
    windowsHide: true, cwd: home.path, encoding: 'utf8', timeout: 10000,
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

test('热更新调试连接中断可重新附加，手动结束仍联动停止', () => {
  const renderer = configurations.find(item => item.name === hot.serverReadyAction.name)
  assert.equal(renderer.request, 'attach')
  assert.equal(renderer.address, '127.0.0.1')
  const ready = new RegExp(hot.serverReadyAction.pattern)
  assert.match('LightMusic hot renderer ready ' + renderer.port, ready)
  assert.doesNotMatch('DevTools listening on ws://127.0.0.1:' + renderer.port + '/devtools/browser/id', ready)
  assert.doesNotMatch('LightMusic hot renderer ready ' + renderer.port + '1', ready)
  assert.equal(renderer.restart, true)
  assert.equal(hot.serverReadyAction.killOnServerStop, true)
  assert.deepEqual(renderer.cascadeTerminateToConfigurations, [hot.name])
  assert.equal(compounds.find(c => c.configurations.includes(hot.name)).stopAll, true)
})
