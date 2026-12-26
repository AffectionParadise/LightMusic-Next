import assert from 'node:assert/strict'

// All measurements are relative to the lyric viewport, not the display or album.
export async function testLyricViewport({ w, list, settings, seek, settle, send, snap }) {
  const measure = () =>
    list.evaluate((el) => {
      const clip = el.getBoundingClientRect()
      return [...el.querySelectorAll('.singing[data-voice="lead"] > div')].map((body) => {
        const box = body.getBoundingClientRect()
        return [box.top - clip.top, box.bottom - clip.top, clip.height]
      })
    })
  const check = (voices) => {
    assert.equal(voices.length, 2)
    for (const [top, bottom, height] of voices)
      assert(top >= 0 && bottom <= height, 'Clipped duet ' + JSON.stringify(voices))
  }
  for (const [fontSize, translation, reduce] of [
    [52, true, false], [52, true, true], [52, false, false], [28, true, false]
  ]) {
    await settings({ fontSize, translation, reduce })
    await seek(12)
    await settle()
    const voices = await measure()
    await snap('duet-' + [fontSize, translation, reduce].join('-'))
    console.log('Duet geometry', fontSize, translation, reduce, voices)
    check(voices)
    if (fontSize !== 52 || !translation) continue
    await seek(12.2)
    await seek(11.9)
    check(await measure())
    await seek(11.3)
    await settle()
    await list.evaluate((el) => {
      window.duetFrames = []
      function sample() {
        const clip = el.getBoundingClientRect()
        const voices = [...el.querySelectorAll('.singing[data-voice="lead"] > div')].map((voice) => {
          const box = voice.getBoundingClientRect()
          return [box.top - clip.top, box.bottom - clip.top, clip.height]
        })
        if (voices.length === 2) window.duetFrames.push(voices)
        if (Number(document.querySelector('#audio-system').dataset.clock) < 12.22)
          requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await send({ type: 'toggle' })
    await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) >= 12.25)
    await send({ type: 'toggle' })
    const frames = await w.evaluate(() => window.duetFrames)
    assert(frames.length > 0, 'Missing live handoff')
    for (const frame of frames) check(frame)
    console.log('PASS live duet', { reduce, frames: frames.length, first: frames[0] })
    await seek(43.5)
    await settle()
    const front = await list.evaluate(el => {
      const clip = el.getBoundingClientRect()
      const body = el.querySelector('.singing > div')
      const word = body.querySelector('.word[data-front]').getBoundingClientRect()
      return {
        visible: word.top >= clip.top && word.bottom <= clip.bottom,
        moving: [...body.querySelectorAll('.word')].filter(n => {
          const p = parseFloat(n.style.getPropertyValue('--progress'))
          return p > 0 && p < 100
        }).length
      }
    })
    assert.deepEqual(front, { visible: true, moving: 1 })
    await snap('lyric-front-' + reduce)
  }
}

export async function testLyricLayout({ w, app, list, resize, settings, seek, settle, send, snap }) {
  const old = await resize([1144, 718])
  await settings({ translation: true, romaji: false, simulateLyrics: true, language: 'en' })
  await send({ type: 'openLyrics' })
  await list.getByText('Window number seven').first().waitFor()
  await w.mouse.move(12, 12)
  await seek(8.8)
  await settle()
  const measure = () =>
    list.evaluate((el) => {
      const view = el.getBoundingClientRect()
      const lead = el.querySelector('.singing > div')
      const box = lead.getBoundingClientRect()
      const cover = document.querySelector('.album .cover')?.getBoundingClientRect()
      const next = lead.closest('.line').nextElementSibling.querySelector('.line-body').getBoundingClientRect()
      return {
        width: innerWidth, height: innerHeight, x: box.left, y: box.top + box.height / 2,
        cover: cover && [cover.x, cover.y, cover.width], gap: cover && box.x - cover.right,
        rows: Math.round(box.height / parseFloat(getComputedStyle(lead).lineHeight)),
        pitch: next.top - box.top,
        fits: box.top >= view.top && box.bottom <= view.bottom && el.scrollWidth <= el.clientWidth
      }
    })
  const paused = await measure()
  await send({ type: 'toggle' })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) >= 9.98)
  const playing = await measure()
  await snap('lyric-layout-playing')
  await send({ type: 'toggle' })
  console.log('English layout', playing)
  assert.equal(playing.rows, 2)
  assert(Math.abs(playing.x - paused.x) < 1 && playing.cover[2] > paused.cover[2])
  assert(playing.x / playing.width >= 0.5 && playing.x / playing.width <= 0.52)
  assert(playing.y / playing.height >= 0.29 && playing.y / playing.height <= 0.35)
  assert(Math.abs(playing.cover[0] - 126) < 10 && Math.abs(playing.cover[2] - 320) < 8)
  assert(Math.abs(playing.cover[1] - 140) < 20)
  assert(Math.abs(playing.gap - 140) < 12)
  assert(Math.abs(playing.pitch - 156) < 12)
  await seek(10)
  const next = list.locator('.line').nth(3).locator('.line-body')
  await next.click()
  await w.mouse.move(12, 12)
  await w.waitForTimeout(6000)
  assert.equal(await next.evaluate(el => getComputedStyle(el).opacity), '0.36')
  assert.equal(await w.evaluate(() => Number(document.querySelector('#audio-system').dataset.clock)), 10)
  assert.equal(await next.evaluate(el => getComputedStyle(el.parentElement.querySelector('.stamp')).opacity), '0')
  await snap('lyric-layout-click')
  await next.dblclick()
  await w.waitForFunction(() => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - 12) < 0.02)
  await w.mouse.move(12, 12)
  await seek(10)
  await settings({ simulateLyrics: false })
  await list.locator('.word').first().waitFor({ state: 'detached' })
  assert.equal((await measure()).rows, playing.rows)
  await settings({ simulateLyrics: true })
  await list.locator('.word').first().waitFor()
  await w.getByRole('button', { name: 'Lyric options', exact: true }).first().click()
  const status = w.locator('.lyric-availability')
  assert.match(await status.innerText(), /Line timing · simulated words/)
  assert.match(await status.innerText(), /Unavailable for this song · translation/)
  await w.keyboard.press('Escape')
  await settings({ followOS: false, appearanceMode: 'light' })
  await send({ type: 'picture', key: 'player', value: {
    source: 'solid', texture: 'solid', blur: 0, shade: 0, brightness: 100, saturation: 100,
    hue: 0, color: '#f6f6f0', motion: 'still', adaptive: false, fade: 0
  } })
  await w.locator('main.light').waitFor()
  await settle()
  await snap('lyric-layout-bright')
  assert((await measure()).fits)
  await w.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await list.focus()
  await w.keyboard.press('ArrowDown')
  assert(await next.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'))
  await w.keyboard.press('Home')
  await w.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' })
  await send({ type: 'picture', key: 'player' })
  await settings({ appearanceMode: 'theme' })
  const zoom = factor => app.evaluate(({ BrowserWindow }, scale) => {
    const win = BrowserWindow.getAllWindows().find(b => b.webContents.getURL().endsWith('#main'))
    win.webContents.setZoomFactor(scale)
  }, factor)
  try {
    for (const [width, height, scale] of [
      [1366, 768, 1], [1920, 1080, 1], [2560, 1440, 1], [1920, 1080, 1.5],
      [1920, 1080, 2], [844, 640, 1], [740, 550, 1], [868, 640, 1]
    ]) {
      await zoom(scale)
      await resize([width, height])
      await settle()
      const frame = await measure()
      console.log('Viewport', width, height, scale, frame.width, frame.height, frame.rows, frame.fits)
      assert(frame.fits, JSON.stringify(frame))
    }
  } finally {
    await zoom(1)
    await resize(old)
    await settings({ language: 'zh' })
  }
}
