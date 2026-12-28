// Playwright 会开启 CDP 网络缓冲。测进程内存时移除此观察器，只在独立诊断对照中显式启用。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import electron from 'electron'

export function nativeCycle(ids, env, options) {
  const dir = env.LIGHTMUSIC_PROFILE
  assert.ok(dir && env.LIGHTMUSIC_TEST_WINDOWS === 'hidden')
  const entry = join(dir, 'native.mjs')
  const file = join(dir, 'metrics.ndjson')
  writeFileSync(join(dir, 'fixture.mjs'), "import { app } from 'electron'\napp.setAppPath(" + JSON.stringify(resolve('.')) + ')')
  writeFileSync(entry, [
    "import './fixture.mjs'",
    'import ' + JSON.stringify(pathToFileURL(resolve('out/main/index.js')).href),
    "import { app, BrowserWindow } from 'electron'",
    "import { appendFileSync, existsSync } from 'node:fs'",
    "import { setTimeout as delay } from 'node:timers/promises'",
    'const record = row => appendFileSync(' + JSON.stringify(file) + ', JSON.stringify(row) + "\\n")',
    'const interrupt = process.env.LIGHTMUSIC_PERF_BUILD_MARKER',
    'const interrupted = Symbol()',
    'const checkBuild = () => { if (interrupt && existsSync(interrupt)) throw interrupted }',
    'void (' + measure.toString() + ')({ app, BrowserWindow, delay, record, checkBuild }, ' +
      JSON.stringify(ids) + ', ' + JSON.stringify(options) + ').then(() => record({ ok: true }), ' +
      'e => record(e === interrupted ? { interrupted: true } : { ok: false, step: e.message })).finally(() => app.quit())'
  ].join('\n'))
  // 真实解码器和 Web Audio 时钟独立于其他争用 Windows 端点的测试。禁止用模拟播放头替代。
  const args = [entry, '--mute-audio', '--disable-audio-output']
  if (options.heapProbe) args.push('--enable-precise-memory-info')
  execFileSync(electron, args, {
    env, windowsHide: true, timeout: 320000, stdio: 'ignore'
  })
  const rows = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  const status = rows.pop()
  if (status.interrupted) {
    console.log('INTERRUPTED ' + JSON.stringify(rows.at(-1) ?? null))
    return
  }
  assert.ok(status.ok, status.step)
  for (const row of rows) console.log(JSON.stringify(row))
  console.log('PASS native memory cycle')
}

async function measure({ app, BrowserWindow, delay, record, checkBuild }, ids, { diagnostic, repeat, clockGated, heapProbe }) {
  await app.whenReady()
  async function until(name, check, limit = 8000) {
    const deadline = Date.now() + limit
    do {
      if (await check()) return
      await delay(40)
    } while (Date.now() < deadline)
    throw Error(name)
  }
  const contents = hash => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith(hash))?.webContents
  const ready = async (hash, selector) => {
    const view = contents(hash)
    return view && !view.isLoading() && view.executeJavaScript('!!document.querySelector(' + JSON.stringify(selector) + ')')
  }
  const rows = '.local-music [data-track]'
  await until('main', () => ready('#main', rows), 25000)
  const wc = contents('#main')
  const mainPid = wc.getOSProcessId()
  let mediaFailure
  // 失败诊断仅记录已知类别，禁止记录来源或路径。
  wc.ipc.on('report', (_, _session, event, message) => {
    if (event !== 'failed') return
    mediaFailure = ['媒体缓冲超时', '来源未提供完整音频', '无法播放当前媒体', '音频转码失败',
      '转码后的音频无法读取', '无法播放，请检查文件或音源可用性'].includes(message) ? message : 'other'
  })
  const execute = code => wc.executeJavaScript(code)
  const send = command => execute('window.light.send(' + JSON.stringify(command) + ')')
  const heapUsage = () => execute('({used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize,' +
    'nodes:document.querySelectorAll("*").length})')
  const sample = (stage, n, heap) => {
    if (wc.getOSProcessId() !== mainPid) throw Error('Main renderer restarted')
    const windows = BrowserWindow.getAllWindows().length
    const memory = app.getAppMetrics().map(({ type, pid, memory }) => [
      pid === mainPid ? 'MainRenderer' : type,
      memory.privateBytes == null ? null : Math.round(memory.privateBytes / 1024)
    ])
    record({ stage, n, windows, memory, heap, time: Date.now() })
    checkBuild()
    return windows
  }
  const rest = async (stage, seconds) => {
    for (let i = 5; i <= seconds; i += 5) {
      await delay(5000)
      if (await execute('window.light.initial().then(s => s.playing)')) throw Error('unexpected playback')
      sample(stage, i, heapProbe ? await heapUsage() : undefined)
    }
  }
  await rest('start', diagnostic ? 5 : 60)
  if (diagnostic) {
    wc.debugger.attach()
    await wc.debugger.sendCommand('Network.enable')
  } else {
    for (let i = 1; i <= 30; ++i) {
      for (const [label, selector] of [['专辑', '.music-card'], ['单曲', rows]]) {
        await execute('[...document.querySelectorAll(".music-tabs button")].find(b => b.textContent.trim() === ' +
          JSON.stringify(label) + ').click()')
        await until(label, () => ready('#main', selector))
      }
      if (i % 5 === 0) sample('browse', i)
    }
    // 条带 DOM 可能早于预加载所等的两次绘制出现。首次切回主窗口前核对真实就绪信号。
    let warm, miniView
    const created = (_, win) => {
      const view = win.webContents
      view.ipc.once('mini-ready', event => {
        if (event.senderFrame === view.mainFrame) miniView = view
      })
    }
    app.on('browser-window-created', created)
    for (let i = 1; i <= 30; ++i) {
      for (const mini of [true, false]) {
        await send({ type: 'mini' })
        await until('mini', () => execute('window.light.initial().then(s => s.mini === ' + mini + ')'))
        if (mini && i === 1) {
          await until('strip', () => miniView && contents('#mini') === miniView && ready('#mini', '.mini-strip'))
            .catch(async error => {
              const view = contents('#mini')
              const strip = view && !view.isLoading() && await ready('#mini', '.mini-strip')
              throw Error(error.message + ' ' + JSON.stringify({
                view: !!view, loading: view?.isLoading(), strip, acknowledged: !!miniView,
                windows: BrowserWindow.getAllWindows().length, compositing: app.getGPUFeatureStatus().gpu_compositing
              }))
            })
          app.off('browser-window-created', created)
        }
        await delay(200)
      }
      if (i % 5 === 0) {
        const windows = sample('mini', i)
        warm ??= windows
        if (windows !== warm || !miniView || miniView.isDestroyed() || contents('#mini') !== miniView)
          throw Error('mini ' + i + ' windows ' + warm + ' -> ' + windows + ', same strip ' +
            (contents('#mini') === miniView))
      }
    }
  }
  // 配对测量保留原采样法。时钟控制的对照组避免每次轮询都通过桥复制状态。
  let clockSession, position
  const clock = (_, data) => {
    clockSession = data.session
    position = data.time
  }
  if (clockGated) wc.ipc.on('clock', clock)
  async function play(i, stage) {
    const index = (i - 1) % ids.length
    const before = await execute('window.light.initial().then(s => s.session)')
    mediaFailure = undefined
    clockSession = undefined
    const began = Date.now()
    const result = await send({ type: 'play', ids, index })
    const commandMs = Date.now() - began
    let reads = 0
    const read = () => execute('window.light.initial().then(s => ({ playing: s.playing, time: s.time, ' +
      'changed: s.session !== ' + JSON.stringify(before) + ', failed: !!s.error, ' +
      'selected: s.queue.find(e => e.key === s.current)?.id === ' + JSON.stringify(ids[index]) + ' }))')
    await until(stage + ' ' + i, async () => {
      if (clockGated && (clockSession === undefined || clockSession === before || position <= 0.2)) return false
      const state = await read()
      reads++
      return state.playing && state.time > 0.2 && state.time < 3 && state.changed && state.selected
    }).catch(async error => {
      const state = await read()
      throw Error(error.message + ' ' + JSON.stringify({ commandMs, reply: !!result, reads, state, mediaFailure }))
    })
    if (i % 5 === 0) sample(stage, i, heapProbe ? await heapUsage() : undefined)
  }
  // 第二组比较同一首暂停曲目和同一已预热渲染进程。
  for (const stage of repeat ? ['play', 'replay'] : ['play']) {
    for (let i = 1; i <= (diagnostic ? 50 : 100); ++i) await play(i, stage)
    await send({ type: 'toggle' })
    await until('pause', () => execute('window.light.initial().then(s => !s.playing)'))
    await rest(stage === 'play' ? 'end' : 'replayEnd', diagnostic ? 10 : 60)
  }
  if (clockGated) wc.ipc.off('clock', clock)
  if (heapProbe) {
    // 两次自然暂停期间均不触发回收。堆诊断与网络实验分开，标明强制采样。
    wc.debugger.attach()
    const inspect = async stage => sample(stage, 1, {
      ...await wc.debugger.sendCommand('Runtime.getHeapUsage'),
      ...await wc.debugger.sendCommand('Memory.getDOMCounters')
    })
    await inspect('beforeGC')
    await wc.debugger.sendCommand('HeapProfiler.collectGarbage')
    await delay(10000)
    await inspect('afterGC')
    wc.debugger.detach()
  }
  if (diagnostic) {
    await wc.debugger.sendCommand('Network.disable')
    await rest('networkOff', 15)
    wc.debugger.detach()
    await rest('detached', 10)
  }
}
