import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { resolveConfig } from 'electron-vite'
import { join, resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { _electron as electron } from 'playwright'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { writeTone } from '../helpers/library-wave.mjs'

// 并行热更新测试各自启动 esbuild，避免每个实例都占满可用处理器。
process.env.GOMAXPROCS ??= '2'
const started = performance.now()
const { config } = await resolveConfig({}, 'serve', 'development')
const audioModule = '/src/audio/audio.ts'
await using temp = await temporaryProfile('轻音 开发 ')
let hold
const server = await createServer({
  ...config.renderer,
  plugins: [...config.renderer.plugins, {
    name: 'test-pending-audio-update',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = new URL(req.url, 'http://localhost')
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
  const app = await electron.launch({
    // 后台窗口不参与桌面激活，仍需处理首屏模块和真实的热更新。
    args: [resolve('.'), '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
    env
  })
  await using session = ownApplication(app)
  const w = await session.firstWindow()
  const opened = performance.now()
  const timings = () => ({
    warmupMs: Math.round(warmed - started), windowMs: Math.round(opened - warmed),
    firstScreenMs: Math.round(performance.now() - opened), totalMs: Math.round(performance.now() - started)
  })
  const diagnostics = []
  w.on('pageerror', e => diagnostics.push(e.message))
  w.on('console', m => {
    if (['warning', 'error'].includes(m.type()) || m.text().includes('Could not Fast Refresh'))
      diagnostics.push(m.text())
  })
  await w.getByText('添加歌曲文件', { exact: true }).waitFor({ timeout: 11000 }).catch(async error => {
    // 渲染器卡住时不再请求页面执行脚本，确保本次失败仍能进入退出检查。
    console.error('热更新首屏未就绪', { ...timings(), closed: w.isClosed(), diagnostics })
    throw error
  })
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
  }
  console.log('PASS: track and page changes')

  // 让 Vite 发送真实更新，不写工作区文件。应用组件应复用现有图，音频依赖更新应只有一张图继续发声。
  const dev = await w.context().newCDPSession(w)
  const graphs = new Set()
  dev.on('WebAudio.contextCreated', ({ context }) => graphs.add(context.contextId))
  dev.on('WebAudio.contextChanged', ({ context }) => {
    if (context.contextState === 'closed') graphs.delete(context.contextId)
  })
  dev.on('WebAudio.contextWillBeDestroyed', ({ contextId }) => graphs.delete(contextId))
  await dev.send('WebAudio.enable')
  assert.equal(graphs.size, 1)
  await w.evaluate(session => window.light.send({ type: 'seek', time: 12, session }), Number((await audio()).session))
  await w.waitForFunction(() => Number(document.querySelector('#audio-system')?.dataset.clock) >= 12.2)
  // 让音频模块在网络中等待，确认旧图持续发声，避免只检查更新后的最终进度而漏掉中途停顿。
  for (const name of ['/src/App.tsx', '/src/App.tsx', audioModule, audioModule]) {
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
        await w.waitForFunction(time => Number(document.querySelector('#audio-system')?.dataset.clock) > time + 0.4,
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
    await w.waitForFunction(time => Number(document.querySelector('#audio-system')?.dataset.clock) > time + 0.5,
      elapsed, { timeout: 5000 })
    const after = await audio()
    assert.equal(after.session, before.session)
    assert.equal(after.peak, before.peak)
    assert.equal(await w.evaluate(() => performance.timeOrigin), origin)
    assert.equal(graphs.size, 1)
    assert.ok(graphs.has(graph), '播放期间热更新不能关闭音频图')
    assert.deepEqual(diagnostics, [])
  }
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
