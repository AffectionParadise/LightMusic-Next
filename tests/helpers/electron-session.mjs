import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate as nextTurn, setTimeout as delay } from 'node:timers/promises'
import { processWaits } from './electron-process.mjs'

// 测试驱动与 Electron 主进程、渲染器各有一条连接。Windows 上 process() 可能是启动壳。
// 只在渲染连接确实中断且同一原生窗口仍健康时允许指定的只读场景重新开始一次。
export function lostWindowConnection(error, state) {
  return error instanceof Error &&
    /^(?:page|frame|locator|elementHandle|browserContext|cdpSession)\.\w+: Target page, context or browser has been closed(?:\r?\n|$)/.test(error.message) &&
    state.contextClosed && state.pageClosed && !state.crashed && !state.exited &&
    state.sameDocument && state.alive
}

export function originalDocument(initial, current) {
  return !!initial && !!current && initial.renderer > 0 && initial.origin > 0 &&
    initial.id === current.id && initial.web === current.web && initial.renderer === current.renderer &&
    initial.origin === current.origin && current.ready === 'complete' && current.matches === true
}

// Windows 上启动壳的管道关闭时，GPU 和网络服务仍可能短暂持有资料锁。
// 只观察退出前由本实例报告的进程，信号 0 不会终止进程。
export async function waitForProcesses(processes, read) {
  const pending = new Map(processes.map(({ pid, type }) => [pid, type]))
  const deadline = performance.now() + 10000
  while (pending.size) {
    for (const pid of pending.keys()) {
      if (!Number.isSafeInteger(pid) || pid < 1 || pid === process.pid) throw Error('测试进程号无效')
      const state = read?.(pid)
      if (state === 'active') continue
      if (state === 'gone' || state === 'replaced') {
        pending.delete(pid)
        continue
      }
      try {
        process.kill(pid, 0)
      } catch (error) {
        if (error.code !== 'ESRCH') throw error
        pending.delete(pid)
      }
    }
    if (!pending.size) return
    if (performance.now() >= deadline)
      throw Error('应用退出后仍有进程存活 ' + JSON.stringify([...pending]))
    await delay(50)
  }
}

async function childProcesses(app) {
  if (process.platform !== 'win32' || !app.evaluate) return []
  let timer
  try {
    return await Promise.race([
      app.evaluate(({ app }) => app.getAppMetrics().map(({ pid, type, creationTime, serviceName }) => {
        const service = serviceName === 'network.mojom.NetworkService' ? 'Network'
          : serviceName === 'audio.mojom.AudioService' ? 'Audio'
          : serviceName === 'video_capture.mojom.VideoCaptureService' ? 'VideoCapture' : undefined
        return { pid, type: type === 'Utility' && service ? service : type, creationTime }
      })),
      new Promise(resolve => { timer = setTimeout(() => resolve([]), 1500) })
    ]) ?? []
  } catch {
    // 主进程可能正在自行退出，继续通过已安装的启动壳监听确认结果。
    return []
  } finally {
    clearTimeout(timer)
  }
}

// 先释放测试应用和 Vite，再处理本次新建的临时目录。Windows 文件锁释放可能晚于进程退出。
export async function temporaryProfile(prefix) {
  const path = await mkdtemp(join(tmpdir(), prefix))
  return {
    path,
    async [Symbol.asyncDispose]() {
      await rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
    }
  }
}

export function ownApplication(app, { beforeClose, afterClose, traceProcesses } = {}) {
  const child = app.process()
  const state = { contextClosed: false, pageClosed: false, crashed: false, exited: false }
  let monitor, finished, initial, surface
  const exited = new Promise(resolve => {
    const done = (code, signal) => {
      if (state.contextClosed && state.alive) console.log('已退出原测试进程', state.pid)
      state.exited = true
      resolve({ code, signal })
    }
    if (child.exitCode !== null || child.signalCode !== null) done(child.exitCode, child.signalCode)
    else {
      child.once('exit', () => { state.exited = true })
      // Windows 启动壳退出后，子进程可能还持有管道，等到管道也关闭才交接。
      child.once('close', done)
    }
  })
  app.context().once('close', () => { state.contextClosed = true })

  async function firstWindow() {
    const page = await app.firstWindow()
    page.once('crash', () => { state.crashed = true })
    page.once('close', () => { state.pageClosed = true })
    const win = await app.browserWindow(page)
    try {
      monitor = await win.evaluateHandle(w => {
        const web = w.webContents
        const status = { closing: false, crashed: false, navigated: false }
        w.on('close', () => { status.closing = true })
        web.on('render-process-gone', (_, d) => {
          status.crashed = true
          console.error('测试渲染进程退出', d.reason, d.exitCode)
        })
        web.on('did-start-navigation', e => {
          if (e.isMainFrame && !e.isSameDocument) status.navigated = true
        })
        const healthy = () => !status.closing && !status.crashed && !w.isDestroyed() &&
          !web.isDestroyed() && w.webContents === web && !web.isCrashed()
        return async ({ selector, first }) => {
          if (!healthy()) return null
          // 首次导航可能晚于 firstWindow。只在场景就绪后建立一次基线。
          if (first) status.navigated = false
          const renderer = web.getOSProcessId()
          const snapshot = await web.executeJavaScript(`({
            origin: performance.timeOrigin, ready: document.readyState,
            matches: !!document.querySelector(${JSON.stringify(selector)})
          })`)
          return {
            ...snapshot, id: w.id, pid: process.pid, web: web.id, renderer,
            sameDocument: !status.navigated,
            alive: healthy() && renderer > 0 && renderer === web.getOSProcessId()
          }
        }
      })
    } finally {
      await win.dispose()
    }
    return page
  }

  async function inspect(first) {
    let timer
    try {
      // 只限制独立诊断。卡住的渲染器不能靠仍有进程号通过核验。
      return await Promise.race([
        monitor.evaluate((read, input) => read(input), { selector: surface, first }).catch(() => null),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 2500) })
      ])
    } finally { clearTimeout(timer) }
  }

  async function rememberDocument(selector) {
    if (surface) throw Error('不能替换已记录的测试文档')
    surface = selector
    initial = await inspect(true)
  }

  async function disconnected(error) {
    // 协议请求被拒绝可能早于同一轮关闭通知。等待事件分发，不能仅凭异常文本重启。
    await nextTurn()
    if (!state.contextClosed || !state.pageClosed || state.crashed || state.exited || !monitor) return false
    const current = initial && await inspect(false)
    console.error('测试连接关闭', { ...state, initial, current })
    if (!initial?.alive || !initial.sameDocument || !initial.matches || !originalDocument(initial, current)) return false
    Object.assign(state, current)
    return lostWindowConnection(error, state)
  }

  async function verifyExit() {
    const { code, signal } = await exited
    if (code !== 0 || signal) throw Error('测试应用异常退出 ' + (signal ?? code))
  }

  async function shutdown(waits, failures) {
    if (state.exited) return verifyExit()
    await monitor?.dispose().catch(() => {})
    // 即使渲染端已断开，仍可从主进程取得本次实例的进程清单。退出请求会使这条连接也关闭。
    const processes = await childProcesses(app)
    waits.capture(processes)
    // 释放句柄、获取清单期间仍可能意外断开。等到真正要发起退出时才通知观察者。
    // 观察者只能同步记录，不能阻止正常退出或改写用于检查残留的清单。
    try { beforeClose?.(processes.map(item => ({ ...item })), waits.read, waits.diagnostics) }
    catch (error) { failures.push(error) }
    // 渲染端连接断开后 Playwright 的 close() 可能直接返回。先经主进程要求应用正常退出。
    if (state.contextClosed) {
      await app.evaluate(({ app }) => app.quit()).catch(error => {
        if (!state.exited) console.warn('等待主进程退出', error.message)
      })
    }
    // 退出命令可能已经送达但回执丢失。此时既不能重发，也不能越过管道和子进程检查去回收资料。
    try { await app.close() }
    catch (error) { failures.push(error) }
    try { await verifyExit() }
    catch (error) { failures.push(error) }
    await waitForProcesses(processes, waits.read)
  }
  async function stop() {
    // 两条控制连接都断开时无法确认正常退出。清理单独限时，失败后禁止重开。
    const clock = traceProcesses ? () => ({ wall: Date.now(), tick: performance.now() }) : undefined
    const waits = processWaits(undefined, clock)
    const failures = []
    let timer
    try {
      await Promise.race([
        shutdown(waits, failures),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('等待测试应用退出超时，进程 ' + child.pid)), 90000)
        })
      ])
    } catch (error) {
      failures.push(error)
    } finally {
      clearTimeout(timer)
      // 在释放查询句柄前取末次快照。超时时仍活跃的进程不能被记成身份未知。
      try { afterClose?.() }
      catch (error) { failures.push(error) }
      waits.dispose()
    }
    if (failures.length > 1) throw new AggregateError(failures, '关闭测试应用时发生多项错误')
    if (failures.length) throw failures[0]
  }
  function close() {
    return finished ??= stop()
  }
  return {
    firstWindow, rememberDocument, disconnected, close,
    async [Symbol.asyncDispose]() {
      // 保留原失败位置。即便退出本身是唯一错误也不能让回归误报通过。
      try { await close() }
      catch (error) {
        console.error('关闭测试应用失败', error)
        process.exitCode = 1
      }
    }
  }
}
