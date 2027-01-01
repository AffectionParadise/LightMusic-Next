import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { resolveConfig } from 'electron-vite'
import { join, resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { _electron as electron } from 'playwright'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { launchDebugApplication } from '../helpers/debug-transport.mjs'
import { debugExit } from '../helpers/debug-exit.mjs'
import { capturePlayback, reportFirstScreen, watchAudioGraph } from '../helpers/hot-playback.mjs'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { writeTone } from '../helpers/library-wave.mjs'

// 并行热更新测试各自启动 esbuild，避免每个实例都占满可用处理器。
process.env.GOMAXPROCS ??= '2'
const stress = process.argv.includes('--stress')
// Windows 上静音的 Chromium 也会占用默认设备。常规热更新保留实时解码和音频图，使用空输出。
const device = process.argv.includes('--device-output')
using output = {
  args: process.platform === 'win32' && !device ? ['--disable-audio-output'] : [],
  [Symbol.dispose]: device ? await reserveAudioOutput() : () => {}
}
const started = performance.now()
let requests = 0, completed = 0, lastResponse
const { config } = await resolveConfig({}, 'serve', 'development')
const audioModule = '/src/audio/playbackEngine.ts'
await using temp = await temporaryProfile('轻音 开发 ')
let hold, firstScreen = false
// 默认从空本地曲库启动，次级页面不应再抢占首屏的模块请求。
const deferredViews = new Set([
  '/src/features/accounts/AccountPage.tsx', '/src/features/annual/AnnualReport.tsx',
  '/src/features/history/HistoryPage.tsx', '/src/features/catalogue/Discover.tsx',
  '/src/features/library/DownloadList.tsx', '/src/features/settings/Appearance.tsx'
])
const earlyViews = new Set()
const refreshedPages = new Set()
const server = await createServer({
  ...config.renderer,
  plugins: [...config.renderer.plugins, {
    name: 'test-pending-audio-update',
    transform(code, id) {
      if (stress && id.endsWith('/src/renderer/src/index.tsx'))
        return code + '\n;(' + reportFirstScreen.toString() + ')()'
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!firstScreen) {
          ++requests
          res.once('finish', () => {
            ++completed
            lastResponse = performance.now()
          })
        }
        const url = new URL(req.url, 'http://localhost')
        if (!firstScreen && deferredViews.has(url.pathname)) earlyViews.add(url.pathname)
        if (firstScreen && url.pathname.startsWith('/src/features/') && url.searchParams.has('t'))
          refreshedPages.add(url.pathname)
        if (!hold || url.pathname !== audioModule || !url.searchParams.has('t')) return next()
        hold.received.resolve()
        void hold.release.promise.then(() => next())
      })
    }
  }],
  configFile: false,
  cacheDir: join(temp.path, 'node_modules', '.vite'),
  root: resolve('src/renderer'),
  server: { ...config.renderer.server, host: '127.0.0.1', port: 0, fs: { allow: [resolve('.')] } }
})
const profile = join(temp.path, 'profile')
mkdirSync(profile)
writeFileSync(join(profile, 'library.json'), JSON.stringify({
  version: 1, data: {}, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }], prefs: {
    language: 'zh', autoCheckUpdates: false, hotSearch: false, suggest: false,
    onlineLyrics: false, output: 'browser', autoResume: false
  }
}))
try {
  await server.listen()
  // 并行实例各有全新的 Vite 缓存。等开发服务器预热完首屏模块，避免各组同时扫描、编译和启动 Electron。
  const client = server.environments.client
  await Promise.all(['/src/index.tsx', '/src/App.tsx'].map(url => client.warmupRequest(url)))
  await client.waitForRequestsIdle()
  const optimizer = client.depsOptimizer
  await optimizer?.scanProcessing
  if (optimizer) await Promise.all(optimizer.metadata.depInfoList.map(dep => dep.processing))
  // 依赖预构建完成后，Vite 仍需为浏览器解析首次请求的优化模块及其共享块。
  const pending = ['/@vite/client', '/@react-refresh']
  for (const [url, entry] of client.moduleGraph.urlToModuleMap) {
    if (!entry.transformResult && entry.id && optimizer?.isOptimizedDepFile(entry.id)) pending.push(url)
  }
  await Promise.all(pending.map(url => client.warmupRequest(url)))
  await client.waitForRequestsIdle()
  const warmed = performance.now()
  const env = {
    ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden',
    ELECTRON_RENDERER_URL: server.resolvedUrls.local[0]
  }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await launchDebugApplication(() => electron.launch({
    // 后台窗口不参与桌面激活，仍需处理首屏模块和真实的热更新。
    args: [resolve('.'), '--mute-audio', ...output.args, '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
    env
  }))
  using exitTiming = stress ? debugExit('开发') : undefined
  await using session = ownApplication(app, exitTiming)
  const w = await session.firstWindow()
  const opened = performance.now(), wallTime = Date.now()
  const timings = () => ({
    requests, completed, lastResponseMs: lastResponse && Math.round(lastResponse - opened),
    warmupMs: Math.round(warmed - started), windowMs: Math.round(opened - warmed),
    firstScreenMs: Math.round(performance.now() - opened), totalMs: Math.round(performance.now() - started)
  })
  const diagnostics = []
  w.on('pageerror', e => diagnostics.push(e.message))
  w.on('console', m => {
    if (stress && m.text().startsWith('lightmusic:visible ')) {
      const visible = Number(m.text().split(' ')[1])
      console.log('渲染端首屏 ms', { afterWindow: visible - wallTime, delivery: Date.now() - visible })
    }
    if (['warning', 'error'].includes(m.type()) || m.text().includes('Could not Fast Refresh'))
      diagnostics.push(m.text())
  })
  await w.getByText('添加歌曲文件', { exact: true }).waitFor({ timeout: 11000 }).catch(async error => {
    // 渲染器卡住时不再请求页面执行脚本，确保本次失败仍能进入退出检查。
    console.error('热更新首屏未就绪', { ...timings(), closed: w.isClosed(), diagnostics })
    throw error
  })
  firstScreen = true
  assert.deepEqual([...earlyViews], [])
  assert.deepEqual(await w.pageErrors(), [])
  const origin = await w.evaluate(() => performance.timeOrigin)
  console.log('PASS: dev server, preload, React', timings())
  const files = [440, 880].map(freq => {
    const file = join(temp.path, '调试-' + freq + '.wav')
    writeTone(file, freq, 60)
    return file
  })
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
  }, files)
  await w.getByText('添加歌曲文件', { exact: true }).click()
  await w.locator('[data-track]').nth(1).waitFor().catch(async error => {
    console.error('导入调试样本未完成', await w.evaluate(() => document.body.innerText.slice(-200)), diagnostics)
    throw error
  })
  await w.locator('[data-track]').first().dblclick()
  const playing = async (previous = '') => (await w.waitForFunction(last => {
    const data = document.querySelector('#audio-system')?.dataset
    return data && data.session !== last && Number(data.clock) > 0.2 && Number(data.peak) > 0
  }, previous)).dispose()
  // 每轮定位和热更新都会返回页面句柄，检查结束即释放，避免累积到窗口关闭。
  const waitClock = async (...args) => (await w.waitForFunction(...args)).dispose()
  const audio = () => w.locator('#audio-system').evaluate(el => ({ ...el.dataset }))
  await playing()
  for (let i = 0; i < 6; ++i) {
    const previous = await audio()
    await w.evaluate(() => window.light.send({ type: 'next' }))
    await playing(previous.session)
    assert.notEqual((await audio()).peak, previous.peak)
  }
  for (const view of ['我的收藏', '播放历史', '播放队列', '下载管理', '本地音乐']) {
    const button = w.locator('.nav[aria-label="' + view + '"]')
    await button.click()
    await w.locator('.nav[aria-current=page][aria-label="' + view + '"]').waitFor()
    if (view === '播放历史') await w.locator('.hist-page').waitFor()
    if (view === '下载管理') await w.locator('.dl-empty').waitFor()
  }
  console.log('PASS: track and page changes')

  // 让 Vite 发送真实更新，不写工作区文件。应用组件应复用现有图，音频依赖更新应只有一张图继续发声。
  await using tracker = await watchAudioGraph(w)
  const { dev, graphs } = tracker
  await dev.send('WebAudio.enable')
  assert.equal(graphs.size, 1)
  await w.evaluate(session => window.light.send({ type: 'seek', time: 12, session }), Number((await audio()).session))
  await waitClock(() => Number(document.querySelector('#audio-system')?.dataset.clock) >= 12.2)
  // 让音频模块在网络中等待，确认旧图持续发声，避免只检查更新后的最终进度而漏掉中途停顿。
  const trace = stress ? await capturePlayback(w, dev, graphs) : undefined
  async function update(name) {
    const entry = await client.moduleGraph.getModuleByUrl(name)
    assert.ok(entry)
    const before = await audio()
    const [graph] = graphs
    const updated = w.waitForEvent('console', message =>
      message.text().includes('hot updated: ' + name))
    let elapsed = Number(before.clock)
    if (name === audioModule) hold = { received: Promise.withResolvers(), release: Promise.withResolvers() }
    try {
      await client.reloadModule(entry)
      if (hold) {
        const timeout = setTimeout(() => hold.received.reject(Error('未收到音频模块更新请求')), 10000)
        try {
          await hold.received.promise
        } finally {
          clearTimeout(timeout)
        }
        const held = Number((await audio()).clock)
        await waitClock(time => Number(document.querySelector('#audio-system')?.dataset.clock) > time + 0.4,
          held, { timeout: 5000 })
        const during = await audio()
        assert.equal(during.peak, before.peak)
        assert.equal(during.session, before.session)
        assert.ok(graphs.has(graph))
        elapsed = Number(during.clock)
      }
    } finally {
      hold?.release.resolve()
      hold = undefined
    }
    await updated
    await waitClock(time => Number(document.querySelector('#audio-system')?.dataset.clock) > time + 0.5,
      elapsed, { timeout: 5000 })
    const after = await audio()
    assert.equal(after.session, before.session)
    assert.equal(after.peak, before.peak)
    assert.equal(await w.evaluate(() => performance.timeOrigin), origin)
    assert.equal(graphs.size, 1)
    assert.ok(graphs.has(graph), '播放期间热更新不能关闭音频图')
    assert.deepEqual(diagnostics, [])
  }
  const rounds = stress ? 20 : 1
  try {
    await trace?.record(0, graphs)
    for (let round = 1; round <= rounds; round++) {
      for (const name of ['/src/App.tsx', '/src/App.tsx', audioModule, audioModule]) await update(name)
      if (round < rounds) {
        const before = await audio()
        await w.evaluate(() => window.light.send({ type: 'next' }))
        await playing(before.session)
        const now = await audio()
        assert.notEqual(now.peak, before.peak)
        await w.evaluate(session => window.light.send({ type: 'seek', time: 12, session }), Number(now.session))
        await waitClock(() => Number(document.querySelector('#audio-system')?.dataset.clock) >= 12.2)
      }
      await trace?.record(round, graphs)
    }
  } catch (error) {
    trace?.report()
    throw error
  } finally {
    await trace?.stop()
  }
  // 第二轮更新主界面时，旧的引擎导入关系不能让无关页面重新实例化。
  assert.deepEqual([...refreshedPages], [])
  const [old] = graphs
  const warm = await audio()
  await w.evaluate(() => window.light.send({ type: 'next' }))
  await playing(warm.session)
  const previous = await audio()
  assert.notEqual(previous.peak, warm.peak)
  assert.ok(graphs.has(old), '热更新后仍应交给已预载的下一台')
  assert.equal(graphs.size, 1)
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { preload: false } }))
  await w.evaluate(() => window.light.send({ type: 'next' }))
  await playing(previous.session)
  assert.equal(graphs.size, 1)
  assert.ok(!graphs.has(old), '下一次冷启动必须使用更新后的引擎')
  assert.deepEqual(diagnostics, [])
  console.log('PASS: hot updates, playback clock, audio context ownership and console')
} finally {
  await server.close()
}
