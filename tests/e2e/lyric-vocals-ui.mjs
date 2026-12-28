import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { rowSpring } from '../../src/core/motion.ts'
import { testLyricViewport, testLyricLayout } from './lyric-viewport.mjs'
import { measureWave, testMotionFrames } from './lyric-motion-frames.mjs'

export async function testVocalParts({ w, app, send, read, snap }) {
  const session = (await read()).session
  const settings = (patch) => send({ type: 'settings', patch })
  const list = w.locator('.lyric-scroll')
  const main = list.locator('.singing[data-voice="lead"]')
  const backing = list.locator('.backing-lyric.singing')
  const seek = async (time) => {
    await send({ type: 'seek', time, session })
    await w.waitForFunction(
      (t) => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - t) < 0.02,
      time
    )
    await w.waitForTimeout(80)
  }
  const settle = async () => {
    await w.waitForTimeout(1050)
  }
  const anchor = () =>
    list.evaluate((el) => {
      const row = el.querySelector('.line[aria-current="true"]')
      return (row.offsetTop + row.offsetHeight / 2 - el.scrollTop) / el.clientHeight
    })
  const samples = (row) =>
    row.locator('.word').evaluateAll((words) =>
      words.map((w) => {
        const s = getComputedStyle(w)
        return {
          text: w.textContent,
          p: Math.round(parseFloat(w.style.getPropertyValue('--progress'))),
          y: s.translate === 'none' ? 0 : parseFloat(s.translate.split(' ')[1]) || 0,
          blur: s.filter === 'none' ? 0 : parseFloat(s.filter.slice(5)),
          g: Number(s.getPropertyValue('--glow')),
          scale: s.scale === 'none' ? 1 : Number(s.scale),
          shadow: s.textShadow,
          clip: s.backgroundClip,
          size: s.backgroundSize,
          sweep: s.backgroundImage
        }
      })
    )
  const close = (a, b, epsilon = 0.02) => assert(Math.abs(a - b) < epsilon, a + ' vs ' + b)
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
  }, resolve('tests/fixtures/vocal-parts.ttml'))
  await settings({
    offset: 0,
    reduce: false,
    wordByWord: true,
    fontSize: 28,
    translation: true,
    deskMode: 'dual'
  })
  await send({ type: 'openLyrics' })
  await list.locator('[data-agent="A"]').first().waitFor()
  await w.mouse.move(15, 15)
  await seek(10.7)
  await settle()
  const sample = await samples(main)
  assert.deepEqual(
    sample.map((x) => x.p),
    [100, 100, 100, 50, 0]
  )
  assert.deepEqual(
    (await samples(backing)).map((x) => x.p),
    [25, 0]
  )
  assert.equal(sample.map((x) => x.text).join(''), '风掠过山海')
  assert.equal(await main.locator('p').innerText(), 'Wind over peaks and sea')
  assert.equal(await backing.locator('p').innerText(), 'Echo')
  assert.equal(await main.evaluate((el) => getComputedStyle(el).textAlign), 'left')
  assert.equal(await backing.evaluate((el) => getComputedStyle(el).textAlign), 'right')
  close(await anchor(), 0.46, 0.005)
  for (const [i, x] of sample.entries()) {
    close(x.y, [-0.068, -0.068, -0.068, -0.11051, -0.02652][i] * 33.6)
    close(x.blur, [0, 0, 0.6048, 0, 1.0416][i])
    close(x.g, i === 3 ? 1 : 0, 0.001)
    close(x.scale, i === 3 ? 1.052 : 1, 0.001)
    assert.equal(x.clip, 'text')
    assert.match(x.sweep, /linear-gradient/)
    if (i === 3) assert.match(x.sweep, /50% - 11\.424px.*50% \+ 11\.424px/)
    else assert.match(x.sweep, /22\.848px/)
  }
  assert.match(sample[3].shadow, /5\.04px/)
  assert.match(sample[3].shadow, /16\.128px/)
  const depths = await list.evaluate((el) =>
    [1, 2, 3, 4].map((d) => {
      const node = el.querySelector('.line[data-distance="' + d + '"] > .line-body')
      const style = getComputedStyle(node)
      return [Number(style.opacity), parseFloat(style.filter.slice(5))]
    })
  )
  for (const [i, [alpha, blur]] of depths.entries()) {
    close(alpha, [0.34, 0.33, 0.3, 0.28][i])
    close(blur, [1.6, 2.6208, 3.0912, 3.528][i])
  }
  assert.deepEqual(await list.locator('.line[data-ahead] > [data-voice=lead]').evaluate(node => {
    const css = getComputedStyle(node)
    return [css.opacity, css.filter, node.classList.contains('singing')]
  }), ['0.56', 'none', false])
  console.log(
    'PASS 10.700 lead + backing, two glow radii, per-word lift/scale/blur, four distance levels',
    depths
  )
  await snap('vocal-harmony')
  assert.match(await send({ type: 'lyricText', session }), /ttm:role="x-bg"/)
  await w.waitForTimeout(5000)
  assert.deepEqual(await samples(main), sample)
  for (const speed of [0.5, 2, 1]) {
    await settings({ speed })
    await seek(10.7)
    assert.deepEqual(
      (await samples(main)).map((x) => [x.p, x.y, x.g]),
      sample.map((x) => [x.p, x.y, x.g])
    )
  }
  console.log('PASS raw TTML, five-second pause and fixed frame at 0.5x, 2x and 1x')
  const top = await list.evaluate((el) => el.scrollTop)
  await seek(11.8)
  assert.equal(await backing.count(), 0)
  assert.equal(await main.count(), 1)
  close(await list.evaluate((el) => el.scrollTop), top, 1)
  await seek(12)
  await settle()
  assert.equal(await main.count(), 2)
  assert.deepEqual(await main.evaluateAll((els) => els.map((el) => getComputedStyle(el).textAlign)), [
    'left',
    'right'
  ])
  assert.equal((await samples(main.nth(1)))[0].p, 20)
  await snap('vocal-duet')
  await seek(12.1)
  assert.equal(await main.count(), 1)
  assert.equal(await main.getAttribute('data-agent'), 'B')
  await seek(10.7)
  assert.deepEqual(
    (await samples(main)).map((x) => x.p),
    sample.map((x) => x.p)
  )
  await settle()
  await backing.dblclick()
  await w.waitForFunction(
    () => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - 10.6) < 0.02
  )
  await w.mouse.move(15, 15)
  await settings({ offset: 0.5 })
  await seek(10.7)
  await list.focus()
  await w.keyboard.press('ArrowDown')
  assert(await backing.evaluate(el => el.matches(':focus-visible')))
  await w.keyboard.press('Space')
  await w.waitForFunction(
    () => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - 10.1) < 0.02
  )
  await main.locator('..').locator('.stamp').click()
  await w.waitForFunction(
    () => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - 8.5) < 0.02
  )
  await settings({ offset: 0 })
  await w.mouse.move(15, 15)
  await seek(10.7)
  console.log('PASS half-open boundaries, backward seek, independent backing seek and duet layout')
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await list.locator('..').locator('.low-motion').waitFor()
  assert((await samples(main)).every((x) => !x.g && !x.blur && !x.y && x.scale === 1))
  assert.equal((await samples(main))[3].p, 50)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await settings({ reduce: true, translation: false })
  await main.locator('p').waitFor({ state: 'detached' })
  assert.equal(await list.evaluate((el) => el.querySelectorAll('.line.now .word').length), 7)
  close(await anchor(), 0.46, 0.005)
  await settings({ reduce: false, translation: true })
  await seek(32.55)
  assert.match((await samples(main))[1].sweep, /270deg|to left/)
  for (const [time, expected] of [
    [0, 1],
    [3.62, 1],
    [3.81, 0.5],
    [4, null],
    [14.9, 1],
    [19.12, 1],
    [19.31, 0.5],
    [19.5, null]
  ]) {
    await seek(time)
    const dots = list.locator('.lyric-count')
    if (expected === null) assert.equal(await dots.count(), 0)
    else close(await dots.evaluate((el) => Number(getComputedStyle(el).opacity)), expected)
  }
  await seek(20)
  assert.deepEqual(
    (await samples(main.locator('p[data-track="sub"]'))).map((x) => x.p),
    [50, 0]
  )
  await seek(16)
  assert.equal(await list.locator('.lyric-count span').count(), 3)
  await seek(0)
  close(await anchor(), 0.46, 0.005)
  await seek(38.5)
  assert.equal(await main.locator('.word[data-segments]').textContent(), 'مرحبا')
  const resize = async (size) =>
    app.evaluate(({ BrowserWindow }, values) => {
      const win = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().endsWith('#main'))
      const old = win.getSize()
      win.setSize(...values)
      return old
    }, size)
  const old = await resize([740, 550])
  await testLyricViewport({ w, list, settings, seek, settle, send, snap })
  await seek(43.5)
  await settle()
  const slices = await samples(main)
  assert(slices.length > 1)
  assert(slices.some((x) => x.p === 100) && slices.some((x) => x.p === 0))
  assert(slices.filter((x) => x.p > 0 && x.p < 100).length <= 1)
  assert.equal(slices.at(-1).g, 0)
  assert.equal(slices.at(-1).y, 0)
  assert(slices.some((x) => x.g > 0))
  const layout = await main.evaluate((el) => {
    const viewport = el.closest('.lyric-scroll').getBoundingClientRect()
    const words = [...el.querySelectorAll('.word')]
    return {
      left: Math.min(...words.map((n) => n.getBoundingClientRect().left)) - viewport.left,
      right: viewport.right - Math.max(...words.map((n) => n.getBoundingClientRect().right)),
      rows: new Set(words.map((n) => n.offsetTop)).size,
      content: el.scrollWidth,
      width: el.clientWidth
    }
  })
  console.log('Narrow wrapped line', layout)
  await snap('vocal-wrap')
  assert(layout.rows > 1 && layout.left >= 0 && layout.right >= 0)
  close(await anchor(), 0.46, 0.007)
  await resize(old)
  await settle()
  console.log('PASS cursive joins, narrow layout, long wrapped sweep and resized anchor')
  await seek(47)
  close(await anchor(), 0.46, 0.005)
  const glyphs = main.locator('.sustained').first().locator('.lyric-glyph')
  const phase = () =>
    glyphs.evaluateAll((els) =>
      els.map((el) => {
        const s = getComputedStyle(el)
        return {
          g: Number(s.getPropertyValue('--glow')),
          y: parseFloat(s.translate.split(' ')[1]) || 0,
          scale: Number(s.scale) || 1,
          clip: s.backgroundClip
        }
      })
    )
  await seek(47.5)
  const raised = await phase()
  assert.equal(raised.length, 4)
  assert(raised.every((v) => v.clip === 'text'))
  assert(raised[0].y < raised[3].y && raised[0].scale > raised[3].scale)
  await seek(48.2)
  const shifted = await phase()
  assert(shifted[3].g > shifted[0].g && shifted[3].y < shifted[0].y)
  await seek(49)
  assert((await phase()).every((v) => !v.g && v.scale === 1 && v.y < 0))
  await seek(47.5)
  assert.deepEqual(await phase(), raised)
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await list.locator('..').locator('.low-motion').waitFor()
  assert((await phase()).every((v) => !v.g && !v.y && v.scale === 1))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('PASS sustained letters, later crest, release, seek replay and reduced motion')
  console.log(
    'PASS system and player motion settings, RTL sweep, bilingual reflow, bookends and instrumental'
  )
  await seek(10.7)
  const pending = app.waitForEvent('window', { timeout: 7000 })
  await send({ type: 'desktop' })
  const desk = await pending
  await desk.waitForURL(/#desktop$/)
  const second = desk.locator('.desk-view > .desk-lines .desk-partner')
  await second.waitFor({ timeout: 6000 })
  assert.equal((await samples(second))[0].p, 25)
  await seek(12)
  await desk.waitForFunction(
    () => document.querySelector('.desk-view > .desk-lines .desk-partner')?.textContent === '把夜色推开'
  )
  assert.equal((await samples(second))[0].p, 20)
  await seek(12.1)
  await second.waitFor({ state: 'detached', timeout: 4000 })
  await seek(20)
  const translated = desk.locator('.desk-view > .desk-lines .desk-sub')
  await translated.locator('.word').first().waitFor({ timeout: 5000 })
  assert.deepEqual(
    (await samples(translated)).map((x) => x.p),
    [50, 0]
  )
  await send({ type: 'desktop' })
  console.log('PASS timed translation on both surfaces, desktop harmony, duet and release')
  await seek(21.55)
  await settle()
  // 检查第一次变更，抢在 Chromium 后续合成提交完成待处理的 play() 之前。
  await list.evaluate(el => {
    const observer = new MutationObserver(() => {
      const wave = [...el.children].flatMap(row => row.getAnimations())
        .filter(a => a.effect.getTiming().duration === 820)
      if (!wave.length) return
      observer.disconnect()
      window.lyricStart = wave.map(a => [a.startTime, a.pending])
    })
    observer.observe(el, { subtree: true, attributeFilter: ['aria-current'] })
  })
  await send({ type: 'toggle' })
  await w.waitForFunction(() => document.querySelector('.line.now')?.textContent.includes('我在这里等'))
  const starts = await w.evaluate(() => {
    const result = window.lyricStart
    delete window.lyricStart
    return result
  })
  assert.ok(starts?.length > 4 && starts.every(([at, pending]) =>
    Number.isFinite(at) && at === starts[0][0] && !pending), JSON.stringify(starts))
  const wave = await list.evaluate((el) =>
    [...el.children].flatMap((row) =>
      row
        .getAnimations()
        .filter((a) => a.effect.getTiming().duration === 820)
        .map((a) => {
          const timing = a.effect.getTiming()
          const keys = a.effect.getKeyframes()
          const stops = timing.easing.slice('linear('.length, -1).split(',').map(s => 1 - parseFloat(s))
          return [timing.delay, keys.map(key => key.translate), stops]
        })
    )
  )
  await measureWave(list, 'advance')
  await send({ type: 'toggle' })
  assert(wave.length > 4, JSON.stringify(wave))
  assert.equal(rowSpring.length, 109)
  for (const [, keys, stops] of wave) {
    assert.equal(keys.length, 2)
    assert.ok(keys.every(Boolean))
    assert.equal(stops.length, rowSpring.length)
    for (const [i, value] of stops.entries())
      assert.ok(Math.abs(value - rowSpring[i]) < 0.00001, 'Changed spring displacement at ' + i)
  }
  assert.deepEqual([...new Set(wave.map((x) => x[0]))], [0, 48, 96, 144, 192])
  await seek(4.3)
  await settle()
  assert.equal(
    await list.evaluate(
      (el) =>
        el.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().duration === 820).length
    ),
    0
  )
  console.log('PASS live spring 820 ms, 109 samples, all cascade delays and seek cleanup')
  await testMotionFrames({ w, app, list, seek, settle, send, snap, resize })
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
  }, resolve('tests/fixtures/lyric-layout.lrc'))
  await testLyricLayout({ w, app, list, resize, settings, seek, settle, send, snap })
}
