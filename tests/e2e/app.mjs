import { answerPrompt } from '../helpers/decision.mjs'
import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const packaged = process.argv.includes('--packaged')
const dir = mkdtempSync(join(tmpdir(), '轻音 E2E ')),
  profile = join(dir, 'profile')
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/screenshots')
mkdirSync(shots, { recursive: true })
function wav(name, freq) {
  const path = join(dir, name),
    n = 44100 * 18,
    b = Buffer.alloc(n * 2 + 44)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(44100, 24)
  b.writeUInt32LE(88200, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(2 * n, 40)
  for (let i = 0; i < n; i++)
    b.writeInt16LE(Math.round(2400 * Math.sin((i * freq * 2 * Math.PI) / 44100)), 44 + i * 2)
  writeFileSync(path + '.wav', b)
  writeFileSync(
    path + '.lrc',
    '[00:00.00]海风穿过早晨的窗\n[00:01.00]听见熟悉的旋律\n[00:03.00]光落在远处的山岗\n[00:06.00]云朵缓缓向前\n[00:09.00]潮水轻轻回响\n[00:13.00]等一朵花开\n[00:16.00]沿着海岸线出发'
  )
  return path + '.wav'
}
const paths = [wav('海岸线', 440), wav('暮色', 880)]
let app, w
async function launch() {
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({
    args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
    env,
    executablePath: packaged
      ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
      : undefined,
    timeout: 25000
  })
  app.process().stderr.on('data', (x) => {
    if (/Error|ERROR|WASAPI/.test(String(x))) console.log(String(x).slice(0, 300))
  })
  w = await app.firstWindow({ timeout: 15000 })
  w.setDefaultTimeout(9000)
  w.on('pageerror', (e) => console.log('page', e.message))
  w.on('console', (m) => {
    if (m.type() === 'error') console.log('console', m.text().slice(0, 220))
  })
  await w.waitForSelector('main')
}
const snap = async (name, page = w) =>
  page.screenshot({ path: join(shots, (packaged ? 'packaged-' : '') + name + '.png') })
const read = () => w.evaluate(() => window.light.initial())
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const peak = async (freq) =>
  w.waitForFunction((f) => Math.abs(+document.querySelector('#audio-system').dataset.peak - f) < 35, freq)
try {
  await launch()
  await snap('home')
  await w.getByText('首次使用指南', { exact: true }).click()
  await w.getByRole('dialog', { name: '首次使用指南' }).getByRole('heading', { name: '先选一首喜欢的歌' }).waitFor()
  await w
    .locator('.guide .dialog')
    .evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
  await snap('guide')
  await w.keyboard.press('Escape')
  await app.evaluate(({ dialog }, files) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files })
  }, paths)
  await click('添加歌曲文件')
  await w.locator('[data-track]').first().waitFor()
  await snap('library')
  await w.locator('[data-track]').first().dblclick()
  await peak(440)
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 1.1)
  await w.locator('.qs-player').waitFor()
  await w.getByRole('button', { name: '打开播放页', exact: true }).click()
  await w.locator('.line.now').waitFor()
  console.log('audio 440Hz, lyrics', await w.locator('.line.now').textContent())
  const styles = ['ground', 'above', 'line', 'curve', 'hill', 'wave', 'mirrorHill', 'mirrorWave']
  for (const spectrumType of styles) {
    await send({ type: 'settings', patch: { spectrumType } })
    // The analyser is attached when the canvas first intersects the window.
    // Wait for two paint frames and real pixels instead of assuming a fixed device refresh rate.
    await w.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )
    await w.waitForFunction(
      () => {
        const el = document.querySelector('canvas.bars')
        if (!el?.width || !el.height) return false
        const px = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
        for (let i = 3; i < px.length; i += 4) if (px[i] > 0) return true
        return false
      },
      null,
      { timeout: 4500 }
    )
    assert.equal((await read()).prefs.spectrumType, spectrumType)
  }
  await snap('spectrum')
  await send({ type: 'settings', patch: { spectrumType: 'ground' } })
  console.log('PASS 8 spectrum canvases')
  await click('暂停')
  await w.waitForTimeout(300)
  const t = (await read()).time
  await w.waitForTimeout(310)
  assert.ok(Math.abs((await read()).time - t) < 0.08)
  const bar = await w.locator('.progress input').boundingBox()
  console.log('duration', (await read()).duration, bar)
  await w.mouse.click(bar.x + 0.52 * bar.width, bar.y + bar.height / 2)
  await w.waitForFunction(() => +document.querySelector('#audio-system').dataset.clock > 8)
  assert.equal((await read()).playing, false)
  await w.waitForTimeout(2000)
  await snap('playback')
  const verifySquare = async (stack = false) => {
    const art = await w
      .locator(stack ? '.openSong .cover:visible' : '.playpage .album .cover:visible')
      .boundingBox()
    assert.ok(art && Math.abs(art.width - art.height) < 1)
  }
  await verifySquare()
  if (process.argv.includes('--layout')) {
    const layout = async (width, height, stack) => {
      await app.evaluate(
        ({ BrowserWindow }, size) =>
          BrowserWindow.getAllWindows()
            .find((win) => win.webContents.getURL().endsWith('#main'))
            .setContentSize(...size),
        [width, height]
      )
      await w.waitForFunction(
        (expected) => document.querySelector('.playpage').classList.contains('stack') === expected,
        stack
      )
      const range = await w.evaluate(async () => {
        const seek = document.querySelector('.playback-bar .progress')
        const start = performance.now()
        let edge = Infinity
        do {
          const rect = seek.getBoundingClientRect()
          edge = Math.min(edge, rect.x, innerWidth - rect.right)
          await new Promise(requestAnimationFrame)
        } while (performance.now() - start < 340)
        return edge
      })
      assert.ok(range >= 0, 'Progress outside ' + width + ' by ' + -range)
      await verifySquare(stack)
    }
    const [width, height, scale] = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
    await layout(820, 680, true)
    await snap('playback-narrow')
    await layout(850, 680, true)
    await layout(890, 700, false)
    await layout(850, 680, false)
    const targetWidth = Math.round(1700 / scale),
      targetHeight = Math.round(1063 / scale)
    if (targetWidth >= 900) {
      await layout(targetWidth, targetHeight, false)
      await snap('playback-compare')
    }
    await layout(width, height, false)
    console.log('PASS square album, stack hysteresis and two-column restore')
  }
  await click('下一首')
  await peak(880)
  console.log('audio 880Hz, pause and seek passed')
  await click('收藏')
  const windowPromise = app.waitForEvent('window', { timeout: 4000 })
  await click('歌词选项')
  await w.getByRole('menuitemcheckbox', { name: '桌面歌词', exact: true }).click()
  const desk = await windowPromise
  if (!desk) throw Error('missing desktop')
  await desk.waitForSelector('.desktop-line')
  await snap('desktop', desk)
  await w.getByRole('menuitemcheckbox', { name: '桌面歌词', exact: true }).click()
  await w.keyboard.press('Escape')
  await click('迷你模式')
  await w.waitForTimeout(600)
  const mini = app.windows().find((x) => x.url().endsWith('#mini'))
  assert.ok(mini)
  await mini.waitForSelector('.mini')
  await snap('mini', mini)
  await mini.locator('[data-tip="展开"]').click()
  await click('主题与配色')
  await w.locator('.themes').waitFor()
  await w.waitForTimeout(300)
  await snap('themes')
  await w.keyboard.press('Escape')
  await click('设置')
  await snap('settings')
  const nav = w.locator('.pref-grid nav button')
  const pages = await nav.evaluateAll((buttons) => buttons.map((button) => button.dataset.page))
  assert.equal(new Set(pages).size, pages.length)
  for (const id of [
    'appearance', 'lyrics', 'themes', 'mini', 'playback', 'output', 'sources', 'local',
    'downloads', 'general', 'search', 'network', 'engine', 'about', 'shortcuts', 'developer'
  ]) assert.ok(pages.includes(id), 'Missing settings page ' + id)
  await w.locator('.pref-grid nav').getByText('关于', { exact: true }).click()
  assert.equal(await w.locator('.about-links button').count(), 6)
  if (packaged)
    await app.evaluate(() => {
      const fetch = globalThis.fetch
      globalThis.fetch = async (url, ...args) => {
        if (/\/docs\/latest-(win|mac|linux)-(x64|arm64)\.json$/.test(String(url)))
          return new Response('invalid signature')
        return fetch(url, ...args)
      }
    })
  await w.getByText('检查更新', { exact: true }).click()
  await w.getByText(packaged ? '更新失败，当前安装未更改' : '仅支持正式分发版本更新').waitFor()
  await nav.nth(2).click()
  const background = join(dir, '背景图片.png')
  await w.screenshot({ path: background })
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, background)
  await w.getByText('从电脑选择图片').click()
  await w.waitForFunction(async () => !!(await window.light.initial()).scenes.home?.image)
  const custom = (await read()).scenes.home.image
  await send({ type: 'settings', patch: { cacheLimit: 320, keyMute: 'Ctrl+Shift+U', coverAccent: true } })
  await w.evaluate(async () => {
    const im = new Image()
    im.src = 'light://theme/' + (await window.light.initial()).scenes.home.image
    await im.decode()
  })
  await snap('background')
  await w.getByText('恢复默认', { exact: true }).first().click()
  await w.waitForFunction(async () => !(await window.light.initial()).scenes.home)
  await send({
    type: 'picture',
    key: 'dialog',
    value: {
      source: 'custom',
      image: custom,
      blur: 7,
      shade: 50,
      hue: 50,
      motion: 'still',
      saturation: 90,
      brightness: 105
    }
  })
  await w.getByText('完成', { exact: true }).last().click()
  console.log('PASS', pages.length, 'preference groups, update status, wallpaper load & reset')
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  assert.equal(await w.locator('[data-style]').count(), 59)
  assert.equal(await w.locator('[data-style="lyricify"]').count(), 1)
  const external = []
  w.on('request', (request) => {
    if (!/^https?:/.test(request.url())) return
    for (let frame = request.frame(); frame; frame = frame.parentFrame()) {
      if (frame.url().startsWith('light://folia/')) external.push(request.url())
    }
  })
  await w.locator('[data-style="sonnet"]').click()
  w.on('requestfailed', (request) => {
    if (request.url().startsWith('light://folia/'))
      console.log('Folia request failed', request.failure()?.errorText)
  })
  await w.frameLocator('iframe.folia').locator('canvas').first().waitFor({ timeout: 14000 })
  await w.waitForTimeout(500)
  await snap('folia')
  const frame = w.frames().find((x) => x.url() === 'light://folia/index.html')
  assert.ok(frame)
  assert.equal(await frame.evaluate(() => typeof window.light), 'undefined')
  assert.deepEqual(external, [])
  await frame.waitForSelector('canvas', { timeout: 4000 })
  console.log(
    'Folia',
    await frame.evaluate(() => [
      document.body.innerText.slice(0, 80),
      document.querySelectorAll('canvas').length,
      document.querySelector('#stage')?.childElementCount
    ])
  )
  if (process.argv.includes('--styles')) {
    const { styles } = (await import('../../src/shared/catalog.json', { with: { type: 'json' } })).default
    const report = []
    let pixelFontLoaded = false
    w.on('response', (response) => {
      if (response.url().includes('/fusion-pixel-10px-') && response.ok()) pixelFontLoaded = true
    })
    const hasStageContent = (r) =>
      Boolean(
        r.canvas.some(([w, h]) => w && h) ||
        r.text ||
        r.shadow ||
        r.nested.some((x) => x && (x.canvas || x.nodes))
      )
    let errors = []
    w.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().split('\n')[0].slice(0, 160))
    })
    await send({ type: 'settings', patch: { mode: 101 } })
    for (const style of styles.filter(({ id }) => id !== 'normal' && id !== 'lyricify')) {
      errors = []
      await send({ type: 'settings', patch: { style: style.id } })
      await w.waitForTimeout(style.id.includes('go-code') ? 2800 : 1250)
      const activeFrame = w.frames().find((x) => x.url() === 'light://folia/index.html')
      assert.ok(activeFrame)
      // A lazy renderer may still be mounting on a cold start. Keep the same
      // content and error assertions and give it a bounded number of frames.
      const inspectStage = async () => {
        const details = await activeFrame.evaluate(() => ({
          canvas: [...document.querySelectorAll('canvas')].map((c) => [c.width, c.height]),
          text: document.body.innerText.slice(0, 35),
          shadow: [...document.body.querySelectorAll('*')].reduce(
            (sum, x) => sum + (x.shadowRoot?.querySelectorAll('*').length || 0),
            0
          ),
          nodes: document.body.querySelectorAll('*').length
        }))
        const nested = await Promise.all(
          activeFrame.childFrames().map((child) =>
            child
              .evaluate(() => ({
                canvas: document.querySelectorAll('canvas').length,
                images: document.querySelectorAll('img,svg').length,
                nodes: document.body?.querySelectorAll('*').length
              }))
              .catch(() => null)
          )
        )
        return { id: style.id, ...details, nested, errors }
      }
      let entry = await inspectStage()
      const deadline = Date.now() + 5000
      while ((!hasStageContent(entry) || (style.id === 'tune' && (!pixelFontLoaded || !entry.canvas.length))) && !errors.length && Date.now() < deadline) {
        await w.waitForTimeout(150)
        entry = await inspectStage()
      }
      if (style.id === 'tune') {
        await snap('folia-tune')
        for (const [tuneScene, tuneCharacter] of [['room', 'folia'], ['snow', 'original']]) {
          await send({ type: 'settings', patch: { tuneScene, tuneCharacter, tuneKeywords: '潮水，山岗，旋律' } })
          await w.waitForTimeout(1200)
          const canvas = (await inspectStage()).canvas
          assert.ok(canvas.some(([width, height]) => width && height), tuneScene)
          if (process.env.LIGHTMUSIC_SHOTS) await snap('tune-' + tuneScene)
        }
        await send({ type: 'settings', patch: { tuneScene: 'auto', tuneCharacter: 'original' } })
        assert.ok(pixelFontLoaded, 'Tune loaded its local pixel font')
        assert.ok(entry.canvas.some(([width, height]) => width && height), 'Tune created a canvas')
      }
      report.push(entry)
      writeFileSync(
        process.env.LIGHTMUSIC_SHOTS ? join(shots, 'folia-check.json') : '.scratch/runs/reports/folia-check.json',
        JSON.stringify(report, null, 2)
      )
      if ([1, 18, 19, 20, 41].includes(report.length) || style.id.includes('go-code'))
        await snap('style-' + report.length)
    }
    console.log('Styles', report.length, 'errors', report.filter((r) => r.errors.length).length)
    assert.equal(report.length, 57)
    assert.deepEqual(external, [], 'Folia stages must load from the application')
    for (const r of report) {
      assert.equal(r.errors.length, 0, r.id)
      assert.ok(hasStageContent(r), r.id)
    }
  }
  await send({ type: 'settings', patch: { style: 'normal' } })
  await click('暂停')
  await w.waitForTimeout(260)
  const before = await read()
  const response = await send({ type: 'convert', id: before.queue[0].id })
  console.log('GStreamer conversion', response || 'OK')
  assert.equal(response, '')
  await app.close()
  app = null
  await launch()
  const after = await read()
  console.log('restore clock', before.time, after.time)
  assert.equal(after.scenes.dialog.image, custom)
  assert.equal(after.prefs.cacheLimit, 320)
  assert.equal(after.prefs.keyMute, 'Ctrl+Shift+U')
  assert.equal(after.prefs.coverAccent, true)
  assert.equal(after.current, before.current)
  assert.equal(after.queue.length, 2)
  assert.equal(after.lists[1].ids.length, 1)
  assert.equal(after.playing, false)
  assert.ok(Math.abs(after.time - before.time) < 0.35)
  await click('播放队列')
  const queueHasSelection = (selected) => {
    const rows = document.querySelectorAll('.queue-full .queue-list [role="row"]')
    return rows.length === 2 && [...rows].every((row) => row.getAttribute('aria-selected') === String(selected))
  }
  await w.keyboard.press('Control+a')
  await w.waitForFunction(queueHasSelection, true)
  await w.locator('.queue-full .queue-list').press('Control+i')
  await w.waitForFunction(queueHasSelection, false)
  await w.locator('.queue-trigger').first().click()
  const panel=w.locator('.queue-panel')
  await panel.getByRole('button',{name:'全部',exact:true}).click()
  await panel.getByRole('button',{name:'整理队列',exact:true}).click()
  await w.getByRole('menuitem',{name:'反选队列'}).click()
  await w.waitForFunction(()=>document.querySelectorAll('.queue-list [aria-selected=true]').length>0)
  await panel.getByRole('button',{name:'整理队列',exact:true}).click()
  await w.getByRole('menuitem',{name:'队列另存为歌单'}).click()
  await w.locator('input.name').fill('队列快照')
  await click('保存')
  await w.waitForFunction(async()=> (await window.light.initial()).lists.some(l=>l.title==='队列快照'))
  const copy=await read()
  assert.deepEqual(copy.lists.find(l=>l.title==='队列快照').ids,after.queue.map(x=>x.id))
  assert.equal(copy.session,after.session)
  console.log('PASS selection inversion and queue export without interrupting playback')
  if(!await panel.isVisible())await w.locator('.queue-trigger').first().click()
  await panel.getByRole('button',{name:'全部',exact:true}).click()
  const filter = panel.locator('.filter input')
  await filter.fill('暮')
  await panel.locator('[data-track="暮色"][data-hit]').waitFor()
  assert.equal(await panel.locator('[data-track]').count(), 2)
  await filter.press('Enter')
  assert.equal((await read()).current, after.current)
  const selectedBefore = after.session
  await send({ type: 'next' })
  await send({ type: 'next' })
  await send({ type: 'seek', session: selectedBefore, time: 16 })
  await peak(880)
  const last = await read()
  assert.equal(last.current, after.current)
  assert.ok(last.time < 10)
  console.log('PASS queue find, rapid skip and stale seek guard')
  const patch = async (values) => send({ type: 'settings', patch: values })
  await patch({ pitch: 12 })
  await peak(1760)
  await patch({ pitch: 0, fir: true, taps: [0] })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.peak) === 0)
  await patch({ fir: false, taps: [1] })
  await peak(880)
  await send({ type: 'saveEffect', id: 'Test EQ' })
  assert.ok((await read()).presets.some((p) => p.name === 'Test EQ'))
  console.log('PASS pitch octave and FIR mute + restore')
  if (process.argv.includes('--wasapi')) {
    await patch({ mute: true })
    await w.waitForTimeout(500)
    await w.evaluate(() => {
      window.outputLog = []
      window.light.onState((s) => window.outputLog.push([s.prefs.output, s.outputInfo, s.error]))
    })
    const endpoints = await w.evaluate(() => window.light.endpoints())
    console.log('Active Windows output devices', endpoints.length)
    await patch({
      output: 'shared',
      nativeDevice: endpoints[0]?.id || '',
      resampleQuality: 7,
      lowLatency: true
    })
    console.log('Output selected', (await read()).prefs.output)
    await w.waitForFunction(
      () => window.outputLog.some(([mode, info]) => !!info || mode === 'browser'),
      null,
      { timeout: 15500 }
    )
    const native = await read()
    console.log('Windows endpoint', native.outputInfo || native.error || 'shared fallback')
    await w.waitForTimeout(800)
    console.log('Output negotiation', await w.evaluate(() => window.outputLog.slice(-8)))
    assert.ok(native.outputInfo || native.prefs.output === 'browser')
    await patch({ output: 'browser', mute: false })
    await peak(880)
  }
  const japanese = wav('语言测试', 440)
  writeFileSync(japanese.slice(0, -4) + '.lrc', '[00:00]夜空の星が光る\n[00:05]音乐与梦想')
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, japanese)
  await send({ type: 'files' })
  const testId = (await read()).lists[0].ids.at(-1)
  const writing = send({
    type: 'tags',
    ids: [testId],
    patch: { title: '标签测试', artist: '测试歌手', album: '临时文件' }
  })
  await answerPrompt(w, 'edit')
  const info = await writing
  console.log('Tag result', info)
  assert.equal((await read()).tracks[testId].artist, '测试歌手')
  assert.ok(readdirSync(dir).some((name) => name.endsWith('.bak')))
  await patch({ romaji: true, script: 'tw' })
  await send({ type: 'play', ids: [testId] })
  await peak(440)
  await w.waitForFunction(
    async () => {
      const s = await window.light.initial()
      return s.lines[0]?.roman?.includes('hoshi') && s.lines[1]?.text === '音樂與夢想'
    },
    null,
    { timeout: 16000 }
  )
  console.log('PASS tag write-back, backup, Japanese pronunciation, traditional Chinese')
  console.log('PASS', packaged ? 'packaged' : 'development', 'restart', after.time)
} catch (e) {
  if (w && !w.isClosed()) {
    console.log(
      (
        await w
          .locator('body')
          .innerText({ timeout: 1000 })
          .catch(() => '')
      ).slice(0, 380)
    )
    await snap('failure').catch(() => {})
  }
  throw e
} finally {
  await app?.close()
}
