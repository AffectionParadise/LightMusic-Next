import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import electron from 'electron'
import { buildPlayer } from './debug-player.mjs'
import { rendererPortAvailable } from './debug-port.ts'
import { prepareAssets, prepareStage } from './debug-folia.mjs'
import { buildFolia } from './folia.mjs'

// Chromium 在 Windows 上保持资料锁并禁止写入。崩溃后仅凭锁文件存在无法判断实例仍在运行。
function profileBusy(profile) {
  try {
    closeSync(openSync(join(profile, 'lockfile'), 'r+'))
    return false
  } catch (error) {
    if (error.code === 'ENOENT') return false
    if (error.code === 'EBUSY') return true
    throw error
  }
}

export function snapshotProfile(requested) {
  const primary = resolve('.scratch/vscode-snapshot-profile')
  const profile = requested || primary
  if (process.platform !== 'win32' || resolve(profile) !== primary || !profileBusy(primary))
    return profile
  const fallback = resolve('.scratch/vscode-snapshot-fallback')
  if (profileBusy(fallback))
    throw new Error('两个调试资料目录均被占用。请先退出已有的轻音快照或等待后台测试完成。')
  console.warn('轻音快照资料正在使用，改用独立的 vscode-snapshot-fallback。原资料释放后，重新启动即可恢复。')
  return fallback
}

function removeSnapshot(dir) {
  try {
    if (realpathSync(dir) === dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('快照清理失败', error.message)
  }
}

// 停止 F5 可能跳过 finally。只回收带标记且确认构建进程或接管快照的 Electron 已退出的目录。
function reclaimSnapshots(parent) {
  for (const item of readdirSync(parent, { withFileTypes: true })) {
    if (!item.isDirectory() || !/^session-[a-zA-Z0-9]{6}$/.test(item.name)) continue
    const dir = join(parent, item.name)
    try {
      const pid = Number(readFileSync(join(dir, '.lightmusic-next.pid'), 'utf8'))
      if (!Number.isSafeInteger(pid) || pid < 1) continue
      try {
        process.kill(pid, 0)
      } catch (error) {
        if (error.code === 'ESRCH') removeSnapshot(dir)
      }
    } catch {
      // 缺少标记、仍被锁定或已被并发清理时保持原状。
    }
  }
}

// 从工作区编译，让源码映射指向 VS Code 打开的文件。每个 Electron 进程独享输出，含后续按需加载的工作线程。
export async function withSnapshot(run, { deferFolia = false } = {}) {
  const started = performance.now()
  const parent = join(realpathSync('.'), '.scratch', 'debug-snapshots')
  mkdirSync(parent, { recursive: true })
  if (realpathSync(parent) !== parent) throw new Error('调试快照目录应位于当前项目内')
  reclaimSnapshots(parent)
  const dir = mkdtempSync(join(parent, 'session-'))
  const marker = join(dir, '.lightmusic-next.pid')
  let stopStage
  try {
    writeFileSync(marker, String(process.pid), { flag: 'wx' })
    const [assets, player] = await Promise.allSettled([
      prepareAssets(dir, deferFolia),
      buildPlayer(join(dir, 'out'))
    ])
    if (assets.status === 'rejected') throw assets.reason
    if (player.status === 'rejected') throw player.reason
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    delete env.ELECTRON_RENDERER_URL
    delete env.LIGHTMUSIC_DEBUG_STAGE
    if (deferFolia) stopStage = await prepareStage(dir, env, assets.value)
    else await buildFolia(join(dir, 'out/folia'))
    env.LIGHTMUSIC_PROFILE = snapshotProfile(env.LIGHTMUSIC_PROFILE)
    console.log('轻音调试快照准备耗时', Math.round(performance.now() - started), 'ms')
    // 外部调用方可能启动独立的 Electron。交接窗口内宁可保留无标记目录，也不能误删存活子进程的资源。
    rmSync(marker)
    return await run(dir, env)
  } finally {
    await stopStage?.()
    removeSnapshot(dir)
  }
}

// 只观察目标。直接附加可能撞上封面线程退出，导致主页面一直等待 Page.waitForDebugger。
async function rendererTargets(port, signal) {
  const host = '127.0.0.1:' + port
  const version = await fetch('http://' + host + '/json/version', { signal, redirect: 'error' })
  if (!version.ok) return
  const { webSocketDebuggerUrl } = await version.json()
  if (!webSocketDebuggerUrl?.startsWith('ws://' + host + '/devtools/browser/')) return
  const socket = new WebSocket(webSocketDebuggerUrl)
  try {
    await once(socket, 'open', { signal })
    const reply = once(socket, 'message', { signal })
    socket.send(JSON.stringify({ id: 1, method: 'Target.getTargets' }))
    const [event] = await reply
    return JSON.parse(event.data).result?.targetInfos
  } finally {
    socket.close()
  }
}

export function createRendererCheck(url) {
  let previous
  let since
  return (targets, now) => {
    const page = Array.isArray(targets) && targets.find(t => t?.type === 'page' && t.url === url)
    if (!page?.targetId) {
      previous = undefined
      return false
    }
    // 调试器会同时附加搜索、节拍等线程。Chromium 可能不给线程提供网址，按标识判断替换。
    const workers = targets.filter(t => t?.type === 'worker')
    if (workers.some(t => !t.targetId)) {
      previous = undefined
      return false
    }
    const key = JSON.stringify([page.targetId, ...workers.map(t => t.targetId).sort()])
    if (key !== previous) {
      previous = key
      since = now
      return false
    }
    // 弹层背景可在首帧后等 350 毫秒空闲期才开始绘制，另留一轮采样。常驻线程须越过取色和绘制的超时。
    return workers.length ? now - since > 3000 : now - since >= 500
  }
}

const mainUrl = dir => pathToFileURL(join(dir, 'out/renderer/index.html')).href + '#main'

export async function waitForRenderer(dir, port, signal) {
  const ready = createRendererCheck(mainUrl(dir))
  while (!signal.aborted) {
    const targets = existsSync(join(dir, '.lightmusic-renderer-ready')) &&
      await rendererTargets(port, AbortSignal.any([signal, AbortSignal.timeout(1200)])).catch(() => undefined)
    if (!signal.aborted && ready(targets, performance.now())) return true
    await delay(150, undefined, { signal }).catch(() => {})
  }
  return false
}

async function snapshotPage(dir, port, signal) {
  const url = mainUrl(dir)
  const targets = await rendererTargets(port, signal)
  return targets?.find(t => t.type === 'page' && t.url === url)
}

// VS Code 在建立子会话时用 Page.waitForDebugger 暂停页面。若子会话中断，页面可能永远等不到配对的放行。
// 只在启动时检查一次本次快照的主页面，绝不启用 Debugger 或继续用户设置的断点。
export async function checkRendererStartup(dir, port, targetId, signal) {
  const page = await snapshotPage(dir, port, signal)
  if (!page?.attached || page.targetId !== targetId || !/^[a-f0-9]+$/i.test(targetId)) return
  const socket = new WebSocket('ws://127.0.0.1:' + port + '/devtools/page/' + page.targetId)
  try {
    await once(socket, 'open', { signal })
    // 同步表达式在暂停时也能求值，须等页面本身的下一次事件循环。隐藏窗口不能依赖动画帧。
    const reply = once(socket, 'message', { signal })
    socket.send(JSON.stringify({
      id: 1, method: 'Runtime.evaluate',
      params: { expression: 'new Promise(resolve => setTimeout(resolve, 0))', awaitPromise: true, silent: true }
    }))
    if (await Promise.race([reply, delay(2000, undefined, { signal, ref: false })])) return 'responsive'
    if (signal.aborted || socket.readyState !== WebSocket.OPEN) return
    socket.send(JSON.stringify({ id: 2, method: 'Runtime.runIfWaitingForDebugger' }))
    await reply
    return 'checked'
  } finally {
    socket.close()
  }
}

async function startRendererDebug(dir, port, signal) {
  if (!(await waitForRenderer(dir, port, signal)) || signal.aborted) return
  console.log('LightMusic snapshot renderer ready', port)
  // 附加时限与快照配置一致。确认连接后再给调试器留出安装断点的时间。
  const deadline = performance.now() + 15000
  while (performance.now() < deadline) {
    await delay(1000, undefined, { signal })
    const page = await snapshotPage(dir, port, AbortSignal.any([signal, AbortSignal.timeout(1200)]))
    if (!page) return
    if (!page.attached) continue
    await delay(4000, undefined, { signal })
    await checkRendererStartup(dir, port, page.targetId, AbortSignal.any([signal, AbortSignal.timeout(5000)]))
    return
  }
}

if (import.meta.main) {
  await withSnapshot(async (dir, env) => {
    console.log('LightMusic 调试快照', dir)
    const args = process.argv.slice(2)
    const port = Number(args.find((arg) => arg.startsWith('--remote-debugging-port='))?.split('=')[1])
    const attach = env.LIGHTMUSIC_DEBUG_RENDERER === '1' && Number.isInteger(port) && port > 0 && port < 65536
    const busy = attach && !(await rendererPortAvailable(port))
    const flags = busy ? args.filter((arg) => !arg.startsWith('--remote-debugging-port=')) : args
    env.LIGHTMUSIC_DEBUG_OWNER = String(process.pid)
    const child = spawn(electron, [dir, ...flags], {
      env, stdio: 'inherit', windowsHide: env.LIGHTMUSIC_TEST_WINDOWS === 'hidden'
    })
    if (child.pid) {
      try {
        writeFileSync(join(dir, '.lightmusic-next.pid'), String(child.pid))
      } catch (err) {
        console.warn('无法记录快照进程', err.message)
      }
    }
    const renderer = new AbortController()
    if (attach && !busy)
      void startRendererDebug(dir, port, renderer.signal).catch(error => {
        if (!renderer.signal.aborted) console.warn('快照调试连接检查未完成', error.message)
      })
    const stop = () => child.kill()
    process.on('SIGINT', stop)
    process.on('SIGTERM', stop)
    try {
      const [code, signal] = await once(child, 'exit')
      process.exitCode = code ?? (signal ? 1 : 0)
    } finally {
      renderer.abort()
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
    }
  }, { deferFolia: true })
}
