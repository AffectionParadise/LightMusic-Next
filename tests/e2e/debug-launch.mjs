// F5 冒烟测试运行两次，覆盖冷、热构建，并核对冷构建首次进入舞台时资源是否完整。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { pvProcessTimeline } from '../helpers/pv-shutdown.mjs'
import { ownApplication } from '../helpers/electron-session.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { checkRendererStartup, waitForRenderer, withSnapshot } from '../../scripts/debug-snapshot.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

// Windows 可能在文件刚出现时仍持有写锁。只重读本次独立资料，沿用同一个附加时限。
async function debuggerPort(path, signal) {
  for (;;) {
    signal.throwIfAborted()
    try {
      const [value, endpoint] = (await readFile(path, { encoding: 'utf8', signal })).split(/\r?\n/)
      const port = Number(value)
      if (endpoint && Number.isInteger(port) && port > 0 && port < 65536) return port
    } catch (error) {
      if (!['ENOENT', 'EBUSY'].includes(error.code)) throw error
    }
    await delay(25, undefined, { signal })
  }
}

async function testDebuggerWait(w, snapshot, port) {
  const client = await w.context().newCDPSession(w)
  try {
    await client.send('Page.enable')
    await client.send('Debugger.enable')
    const { targetInfo } = await client.send('Target.getTargetInfo')
    const check = (id = targetInfo.targetId) => checkRendererStartup(snapshot, port, id, AbortSignal.timeout(5000))
    assert.equal(await check(), 'responsive')
    // 模拟调试器建立子会话后没能发出配对的放行。错误目标不应解除本页等待。
    const waiting = client.send('Page.waitForDebugger')
    try {
      assert.equal(await check('deadbeef'), undefined)
      assert.equal(await check(), 'checked')
      assert.notEqual(await Promise.race([waiting, delay(3000, 'timeout', { ref: false })]), 'timeout')
    } finally {
      await client.send('Runtime.runIfWaitingForDebugger')
    }
    // 人工暂停必须由原调试会话自行继续。
    const paused = once(client, 'Debugger.paused', { signal: AbortSignal.timeout(3000) })
    await client.send('Debugger.pause')
    await paused
    let resumed = false
    client.once('Debugger.resumed', () => { resumed = true })
    try {
      assert.equal(await check(), 'checked')
      assert.equal(resumed, false)
    } finally {
      await client.send('Debugger.resume')
    }
    console.log('PASS snapshot attachment wait released, intentional pause preserved')
  } finally {
    await client.detach()
  }
}

using dir = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-f5-'))
const id = 'a'.repeat(64)
const path = join(dir.path, id + '.wav')
writeFileSync(path, guideWave())
writeFileSync(join(dir.path, id + '.lrc'), '[00:00.00]快照测试\n[00:18.00]舞台加载完成')
writeFileSync(
  join(dir.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: { [id]: { id, path, title: '快照测试', format: 'WAV', duration: 24, qualityChecked: true } },
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
    queue: [{ id, key: id }],
    current: id,
    prefs: {
      language: 'zh', autoCheckUpdates: false, hotSearch: false, suggest: false,
      autoResume: false, onlineLyrics: false, output: 'browser', style: 'sonnet'
    }
  })
)
process.env.LIGHTMUSIC_PROFILE = dir.path
process.env.LIGHTMUSIC_TEST_WINDOWS = 'hidden'
const launch = JSON.parse(readFileSync('.vscode/launch.json', 'utf8'))
const main = launch.configurations.find((item) => item.name === '快照主进程')
// Windows 调试器用平台配置整体替换 env。补查 Node.js 时仍须保留独立资料和渲染就绪信号。
const hot = launch.configurations.find((item) => item.name === 'LightMusic 主进程')
for (const [config, name] of [[main, 'LightMusic（快照）'], [hot, 'LightMusic（热更新）']]) {
  const { PATH, ...env } = config.windows.env
  const paths = PATH.split(';').map((path) => path.replaceAll('\\', '/'))
  assert.equal(paths[0], '${env:PATH}')
  assert.ok(paths.includes('${userHome}/.nvmd/bin'))
  assert.ok(paths.includes('${env:ProgramFiles}/nodejs'))
  assert.deepEqual(env, config.env)
  const compound = launch.compounds.find((item) => item.name === name)
  const ready = config.serverReadyAction
  const renderer = launch.configurations.find((item) => item.name === ready.name)
  assert.deepEqual(compound.configurations, [config.name])
  assert.equal(ready.action, 'startDebugging')
  assert.equal(ready.killOnServerStop, true)
  assert.ok(renderer.cascadeTerminateToConfigurations.includes(config.name))
  if (config === hot) {
    assert.equal(config.program, '${workspaceFolder}/scripts/debug-hot.mjs')
    assert.ok(config.args.includes('--remoteDebuggingPort=' + renderer.port))
    const pattern = new RegExp(ready.pattern)
    assert.match('LightMusic hot renderer ready ' + renderer.port, pattern)
    assert.doesNotMatch('DevTools listening on ws://127.0.0.1:' + renderer.port + '/devtools/browser/id', pattern)
    assert.doesNotMatch('LightMusic hot renderer ready ' + renderer.port + '1', pattern)
    assert.doesNotMatch('starting electron app...', pattern)
    assert.doesNotMatch('DevTools listening on ws://127.0.0.1:9323/devtools/browser/id', pattern)
  } else assert.ok(config.args.includes('--remote-debugging-port=' + renderer.port))
}
const ready = main.serverReadyAction
const start = Date.now()
await withSnapshot(
  async (snapshot, env) => {
    assert.equal(env.LIGHTMUSIC_PROFILE, dir.path)
    env.LIGHTMUSIC_DEBUG_RENDERER = main.env.LIGHTMUSIC_DEBUG_RENDERER
    const app = await electron.launch({ env, args: [snapshot, '--mute-audio'] })
    let closing, sample, timer
    const native = []
    const session = ownApplication(app, {
      beforeClose(processes, read) {
        if (!processes.length) return
        sample = pvProcessTimeline({
          elapsed: () => Date.now() - closing,
          lifecycle: (event, bounds) => native.push({ event, ...bounds })
        }, processes, read)
        sample()
        timer = setInterval(sample, 100)
        timer.unref()
      }
    })
    // 区分应用主动退出与原生进程回收。使用本次临时资料，不依赖正在关闭的调试连接。
    const timeline = join(dir.path, 'snapshot-close.log')
    let closed
    app.process().once('exit', () => { closed = Date.now() })
    try {
      const w = await app.firstWindow()
      await w.locator('main').waitFor()
      await app.evaluate(({ app }, file) => {
        const fs = process.getBuiltinModule('fs')
        for (const name of ['before-quit', 'will-quit', 'quit']) {
          app.once(name, () => fs.appendFileSync(file, name + ' ' + Date.now() + '\n'))
        }
      }, timeline)
      assert.equal(main.env.LIGHTMUSIC_DEBUG_RENDERER, '1')
      assert.ok(w.url().endsWith('#main'))
      // Playwright 使用系统分配的独立调试端口启动 Chromium。
      const deadline = AbortSignal.timeout(3000)
      const port = await debuggerPort(join(dir.path, 'DevToolsActivePort'), deadline)
      assert.ok(port > 0)
      assert.match('LightMusic snapshot renderer ready ' + port, new RegExp(ready.pattern))
      assert.ok(await waitForRenderer(snapshot, port, deadline))
      // 调试器在页面就绪后才附加，读取页面创建以来的消息，避免遗漏首次加载错误。
      assert.deepEqual(await w.pageErrors(), [])
      const diagnostics = (await w.consoleMessages())
        .filter((message) => ['warning', 'error'].includes(message.type()))
        .map((message) => message.text())
      assert.deepEqual(diagnostics, [])
      // 发现目标期间保持短命的真实封面工作线程存活，复现调试器附加线程的竞态。
      const asset = readdirSync(join(snapshot, 'out/renderer/assets'))
        .find((file) => /^stillArtwork\.worker-.*\.js$/.test(file))
      assert.ok(asset)
      const created = w.waitForEvent('worker', (worker) => worker.url().endsWith('/' + asset))
      const worker = await w.evaluateHandle((file) =>
        new Worker('./assets/' + file, { type: 'module' }), asset)
      await created
      try {
        assert.equal(await waitForRenderer(snapshot, port, AbortSignal.timeout(700)), false)
        // 动态背景会持续复用同一绘制线程。它存活期间也应能从调试工具栏切换到渲染进程。
        assert.equal(await waitForRenderer(snapshot, port, AbortSignal.timeout(5000)), true)
      } finally {
        await worker.evaluate((instance) => instance.terminate())
        await worker.dispose()
      }
      assert.ok(await waitForRenderer(snapshot, port, AbortSignal.timeout(3000)))
      // 其他快照里的早期标记或端口正确却文件网址不符的页面均不是有效目标。
      writeFileSync(join(dir.path, '.lightmusic-renderer-ready'), '')
      assert.equal(await waitForRenderer(dir.path, port, AbortSignal.timeout(450)), false)
      const cancelled = new AbortController()
      cancelled.abort()
      assert.equal(await waitForRenderer(snapshot, port, cancelled.signal), false)
      await testDebuggerWait(w, snapshot, port)
      // 仅发现调试目标不能证明界面仍可操作。用真实输入和逐帧轮询核对设置页能打开并退出。
      await w.getByRole('button', { name: '设置', exact: true }).first().click()
      await w.locator('.settings .dialog').waitFor()
      await w.keyboard.press('Escape')
      await w.locator('.settings').waitFor({ state: 'detached' })
      await w.waitForFunction(() => new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))
      }), null, { timeout: 3000 })
      console.log('PASS VS Code renderer target, stale snapshot cancellation and linked stop')
      const stage = join(snapshot, 'out/folia')
      console.log('main', Date.now() - start, 'ms', 'pending', existsSync(join(stage, '.building')))
      // 冷启动先打开播放页，再等待入口。暂停样本，避免编译耗时改变待核对的歌词。
      const send = (command) => w.evaluate((c) => window.light.send(c), command)
      const display = await w.evaluate(async () => (await window.light.initial()).prefs.foliaDisplay)
      await send({ type: 'settings', patch: { foliaDisplay: { ...display, upcoming: true } } })
      await send({ type: 'play', ids: [id] })
      await w.waitForFunction(() => Number(document.querySelector('#audio-system')?.dataset.clock) > 0)
      await send({ type: 'toggle' })
      await w.getByRole('button', { name: '打开播放页', exact: true }).click()
      const frame = w.frameLocator('main > iframe.folia[data-stage-state=ready]')
      const page = await app.evaluate(async ({ net }) => {
        const r = await net.fetch('light://folia/index.html')
        if (!r.ok) throw Error('stage ' + r.status)
        return await r.text()
      })
      assert.ok(page.includes('<script'))
      assert.equal(page, readFileSync(join(stage, 'index.html'), 'utf8'))
      assert.ok(!existsSync(join(stage, '.building')))
      const sonnet = frame.locator('#stage[data-mode=sonnet]')
      await sonnet.locator('canvas').first().waitFor()
      // 主舞台由画布渲染，下一句由同一文档中的独立字幕层显示。核验这一句和下一句，避免命中其他提示文字。
      const captions = frame.locator('.lm-captions[data-mode="sonnet"][data-original="快照测试"]')
      await captions.locator('[data-companion="next"]').filter({ hasText: /^舞台加载完成$/ }).waitFor()
      console.log('PASS Folia canvas and local lyrics on first open')
      console.log('stage', Date.now() - start, 'ms')
    } finally {
      closing = Date.now()
      try {
        await session.close()
      } finally {
        clearInterval(timer)
        sample?.(true)
        if (native.length) console.log('快照原生退出区间 ms', JSON.stringify(native))
      }
      const ended = Date.now()
      const events = readFileSync(timeline, 'utf8').trim().split('\n').map(line => line.split(' '))
      const times = Object.fromEntries(events.map(([name, at]) => [name, Number(at) - closing]))
      console.log('快照退出耗时 ms', { ...times, launcher: closed - closing, complete: ended - closing })
      assert.deepEqual(events.map(([name]) => name), ['before-quit', 'will-quit', 'quit'])
    }
  },
  { deferFolia: true }
)
