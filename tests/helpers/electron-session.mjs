// 测试驱动与 Electron 主进程、渲染器各有一条连接。Windows 上 process() 可能是启动壳。
// 只在渲染连接确实中断且同一原生窗口仍健康时允许隔离的歌词套件重新开始一次。
export function lostWindowConnection(error, state) {
  return error instanceof Error &&
    /^(?:page|frame|locator|elementHandle|browserContext|cdpSession)\.\w+: Target page, context or browser has been closed(?:\r?\n|$)/.test(error.message) &&
    state.contextClosed && state.pageClosed && !state.crashed && !state.exited &&
    state.sameDocument && state.alive
}

export function ownApplication(app) {
  const child = app.process()
  const state = { contextClosed: false, pageClosed: false, crashed: false, exited: false }
  let monitor, finished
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
        return () => ({
          id: w.id, pid: process.pid, web: web.id,
          sameDocument: !status.navigated && !w.isDestroyed() && w.webContents === web,
          alive: !status.closing && !status.crashed && !web.isDestroyed() && !web.isCrashed() && web.getOSProcessId() > 0
        })
      })
    } finally {
      await win.dispose()
    }
    return page
  }

  async function disconnected(error) {
    if (!state.contextClosed || !monitor || state.exited) return false
    const native = await monitor.evaluate(read => read()).catch(() => null)
    Object.assign(state, native)
    console.error('测试连接关闭', state)
    return lostWindowConnection(error, state)
  }

  async function verifyExit() {
    const { code, signal } = await exited
    if (code !== 0 || signal) throw Error('测试应用异常退出 ' + (signal ?? code))
  }

  async function shutdown() {
    if (state.exited) return verifyExit()
    await monitor?.dispose().catch(() => {})
    // 渲染端连接断开后 Playwright 的 close() 可能直接返回。先经主进程要求应用正常退出。
    if (state.contextClosed) {
      await app.evaluate(({ app }) => app.quit()).catch(error => {
        if (!state.exited) console.warn('等待主进程退出', error.message)
      })
    }
    await app.close()
    // 断连时 close 返回不代表进程结束。退出还会刷新曲库，必须收到启动进程的退出事件再开新资料。
    await verifyExit()
  }
  async function stop() {
    // 两条控制连接都断开时无法确认正常退出。清理单独限时，失败后禁止重开。
    let timer
    try {
      await Promise.race([
        shutdown(),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('等待测试应用退出超时，进程 ' + child.pid)), 90000)
        })
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  function close() {
    return finished ??= stop()
  }
  return {
    firstWindow, disconnected, close,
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
