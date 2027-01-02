import { createInterface } from 'node:readline'
import { processWaits } from './electron-process.mjs'

// 记录事件发生时间，不把高负载下管道送达的延迟算入保存时间。只收固定阶段名，不打印应用日志。
export async function observeTrayExit(instance, main) {
  const marks = new Map()
  const mark = (key, time = Date.now()) => {
    if (!marks.has(key)) marks.set(key, time)
  }
  const proc = instance.process()
  const lines = proc.stderr && createInterface({ input: proc.stderr })
  const helpers = new Set()
  lines?.on('line', line => {
    const match = /^LM-TRAY-EXIT (\d+) ([a-z-]+)$/.exec(line)
    if (match) mark(match[2], Number(match[1]))
    const extra = /^LM-TRAY-HELPER (\d+)$/.exec(line)
    if (extra) {
      helpers.add(Number(extra[1]))
      marks.delete('children-gone')
      mark('assist-start')
    }
    if (line.startsWith('Waiting for the debugger to disconnect')) mark('inspector-wait-observed')
  })
  proc.once('exit', () => mark('launcher-exit'))
  instance.once('close', () => mark('connection-closed'))
  const windowState = await main.evaluate(win => {
    win.once('close', () => console.error('LM-TRAY-EXIT', Date.now(), 'main-close'))
    win.once('closed', () => console.error('LM-TRAY-EXIT', Date.now(), 'main-closed'))
    return { minimized: win.isMinimized(), visible: win.isVisible() }
  })
  const { browser, processes } = await instance.evaluate(({ app, ipcMain }) => {
    const note = phase => console.error('LM-TRAY-EXIT', Date.now(), phase)
    ipcMain.prependListener('tray-action', (_, action) => {
      if (action === 'quit') note('tray-action')
    })
    app.prependOnceListener('before-quit', () => note('before-quit'))
    app.on('before-quit', event => note(event.defaultPrevented ? 'save-pending' : 'quit-accepted'))
    // 最后启动的调度进程不在点击前的 Electron 快照里。只读记录，不将进程号写入测试结果。
    const extra = []
    const { channel } = process.getBuiltinModule('node:diagnostics_channel')
    channel('lightmusic:exit-assist').subscribe(({ pid }) => extra.push({ pid }))
    // 旧构建仍通过 Node 启动，保留同一套进程回收检查用于对照。
    channel('tracing:child_process.spawn:end')
      .subscribe(({ process: child }) => {
        if (child.spawnargs.some(arg => /[/\\]exitAssist\.js$/.test(arg))) extra.push(child)
      })
    app.once('will-quit', () => {
      note('will-quit')
      app.once('quit', () => {
        for (const child of extra) if (child.pid) console.error('LM-TRAY-HELPER', child.pid)
      })
    })
    app.once('quit', () => note('quit'))
    process.once('exit', () => note('node-exit'))
    return { browser: process.pid, processes: app.getAppMetrics().map(({ pid, type, creationTime, name }) =>
      ({ pid, type, creationTime, service: type === 'Utility' && ['Network Service', 'Audio Service', 'Video Capture'].includes(name)
        ? name : type })) }
  })
  const children = processes.filter(child => child.pid !== browser)
  const waits = processWaits()
  waits.capture(processes)
  const native = waits.read(browser) === 'active'
  let gap = 0, last = 0, started = 0
  return {
    windowState,
    begin() {
      started = Date.now()
      last = performance.now()
    },
    mark,
    quitting: () => marks.has('before-quit') || marks.has('quit'),
    childrenGone: () => !children.length && !helpers.size,
    // 资料解锁、子进程退出、应用进程退出是独立信号。进程号只用于采样，不向任何进程发退出请求。
    sample(locked, running) {
      const now = performance.now()
      gap = Math.max(gap, now - last)
      last = now
      if (locked) marks.set('last-locked', Date.now())
      else mark('profile-unlocked')
      // Windows 有时先停止按编号响应，再完成内核资源回收。保留两个时间点，在同一截止时间内核对。
      const alive = running(browser)
      if (!alive) mark('pid-gone')
      const browserState = waits.read(browser)
      if (browserState === 'gone') mark('native-gone')
      const pending = alive || browserState === 'active'
      if (pending) marks.set('last-active', Date.now())
      else mark('browser-gone')
      for (let i = children.length - 1; i >= 0; i--) {
        const { pid } = children[i]
        const state = waits.read(pid)
        if (state === 'active' || (state === 'unknown' && running(pid))) continue
        const [{ type, service }] = children.splice(i, 1)
        if (service !== type && !children.some(child => child.service === service)) mark('last-' + service)
        if (!children.some(child => child.type === type)) mark('last-' + type)
      }
      for (const pid of helpers) {
        // 助手可能先停止按编号响应，最后一个线程还在就绪队列。与其他服务共用原生等待和截止时间。
        waits.capture([{ pid, spawned: [started, marks.get('assist-start')] }])
        const state = waits.read(pid)
        if (state === 'active') continue
        if (state === 'unknown' && running(pid)) continue
        if (state === 'gone') mark('assist-native-gone')
        helpers.delete(pid)
      }
      if (!helpers.size && marks.has('assist-start')) mark('assist-gone')
      if (!children.length && !helpers.size) mark('children-gone')
      return pending
    },
    report(scenario) {
      lines?.close()
      waits.dispose()
      const ms = Object.fromEntries([...marks].map(([k, time]) => [k, time - started]))
      console.log('TRAY', JSON.stringify({ scenario, started, windowState, native, ms, maxPollGap: Math.round(gap),
        remaining: [...children.map(p => p.service), ...Array(helpers.size).fill('ExitAssist')] }))
    }
  }
}
