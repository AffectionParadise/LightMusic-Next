import assert from 'node:assert/strict'

// 仅记录位置与同步误差，不保留歌词。独立暂停和手动阅读期间不要求与播放页同帧。
function followFrames(checkDirection = false) {
  const positions = new Map()
  // 仅看当前行会漏掉前后行的反弹。逐帧比较同一节点在视口中的位置，排除换行时的节点更替。
  function motion(list, current) {
    const now = Number(document.timeline.currentTime)
    const view = list.getBoundingClientRect()
    const index = Number(current.dataset.index)
    for (let i = Math.max(0, index - 3); i <= Math.min(list.children.length - 1, index + 3); i++) {
      const row = list.children[i]
      const rect = row.getBoundingClientRect()
      const top = rect.top - view.top
      const prior = positions.get(row)
      if (prior !== undefined && rect.bottom > view.top && rect.top < view.bottom) {
        result.compared++
        result.backward = Math.max(result.backward, top - prior.top)
        // 样本每 160 毫秒前进一行。扣除两帧间可正常移动的距离，识别防裁切造成的瞬移。
        if (i === index && index === prior.index + 1) {
          result.changes++
          const excess = (prior.top - top) / rect.height - 2 * (now - prior.now) / 160
          result.jump = Math.max(result.jump, excess)
        }
      }
      positions.set(row, { top, now, index })
    }
  }
  const rows = new Set()
  let lastAnchor = -1, lastWord, lastProgress = 0
  const result = { checked: 0, mismatched: 0, words: 0, drift: 0, clipped: 0, animations: 0,
    backward: 0, compared: 0, jump: 0, changes: 0, reversals: 0, retreat: 0 }
  let id
  function sample() {
    const [page, preview] = ['.playpage', '.fx-screen'].map(name => document.querySelector(name + ' .lyric-scroll'))
    const a = page?.querySelector('.line[aria-current]')
    const b = preview?.querySelector('.line[aria-current]')
    if (a && checkDirection) {
      const anchor = Number(a.dataset.index)
      if (anchor < lastAnchor) result.reversals++
      lastAnchor = anchor
    }
    if (a && b) {
      if (checkDirection) {
        motion(page, a)
        motion(preview, b)
      }
      result.checked++
      rows.add(b.dataset.index)
      if (a.dataset.index !== b.dataset.index) result.mismatched++
      const x = a.querySelector('.singing .word[data-front]')
      const y = b.querySelector('.singing .word[data-front]')
      if (x && y) {
        result.words++
        const progress = node => parseFloat(node.style.getPropertyValue('--progress'))
        if (checkDirection && x === lastWord) result.retreat = Math.max(result.retreat, lastProgress - progress(x))
        lastWord = x
        lastProgress = progress(x)
        if (x.textContent !== y.textContent || Math.abs(progress(x) - progress(y)) > 0.5) result.drift++
        for (const [node, list] of [[x, page], [y, preview]]) {
          const box = node.getBoundingClientRect()
          const view = list.getBoundingClientRect()
          if (box.top < view.top - 2 || box.bottom > view.bottom + 2 ||
              box.left < view.left - 2 || box.right > view.right + 2) result.clipped++
        }
      }
      const springs = b.getAnimations().filter(animation =>
        animation.effect.getKeyframes().some(key => key.translate !== undefined))
      result.animations = Math.max(result.animations, springs.length)
    }
    id = requestAnimationFrame(sample)
  }
  sample()
  window.finishRegularCheck = () => {
    cancelAnimationFrame(id)
    delete window.finishRegularCheck
    return { ...result, rows: rows.size }
  }
}

async function dragProgress(w, fraction, cancel) {
  const rail = w.locator('.seek-rail input:visible').first()
  const bounds = await rail.boundingBox()
  assert.ok(bounds?.width > 50)
  const move = t => w.mouse.move(bounds.x + bounds.width * t, bounds.y + bounds.height / 2)
  const position = () => w.locator('#audio-system').evaluate(el => Number(el.dataset.clock))
  const before = await position()
  await move(0.42)
  await w.mouse.down()
  for (const t of [0.8, 0.2, 0.78, fraction]) await move(t)
  await w.locator('.playpage .lyric-scroll[data-scrubbing]').waitFor()
  await w.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const target = Number(await rail.inputValue())
  assert.ok(Math.abs(target - before) > 2)
  if (cancel) await w.keyboard.press('Escape')
  await w.mouse.up()
  await w.locator('.playpage .lyric-scroll:not([data-scrubbing])').waitFor()
  assert.ok(Math.abs(await position() - (cancel ? before : target)) < 0.5)
}

export async function verifyContinuity({ w, app, ids, play, send, seek, open, click, waitForLyrics, close, load }) {
  await play(ids[0])
  await send({ type: 'toggle' })
  await waitForLyrics(s => !s.playing)
  await dragProgress(w, 0.67, false)
  await dragProgress(w, 0.25, true)
  await send({ type: 'toggle' })
  await waitForLyrics(s => s.playing)
  await open()
  await click('暂停预览')
  const select = async id => {
    await send({ type: 'play', ids: [id], index: 0 })
    await waitForLyrics(s => s.playing && s.queue.find(q => q.key === s.current)?.id === id && s.lines.length)
  }
  await select(ids[1])
  const preview = w.locator('.fx-screen .lyric-scroll')
  await preview.waitFor()
  assert.equal(await w.locator('.fx-play').getAttribute('aria-label'), '继续预览')
  const row = () => preview.locator('[aria-current]').getAttribute('data-index')
  const frozen = await row()
  await seek(42.3)
  await w.waitForTimeout(320)
  assert.equal(await row(), frozen)
  await click('继续预览')
  await w.waitForFunction(() => document.querySelector('.fx-screen [aria-current]')?.dataset.index === '14')
  await w.evaluate(followFrames)
  for (const t of [78.2, 13.6, 25.8, 16.2, 54.3]) {
    await seek(t)
    await w.waitForTimeout(80)
  }
  await w.waitForTimeout(350)
  const seeks = await w.evaluate(() => window.finishRegularCheck())
  assert.ok(seeks.words > 0 && !seeks.mismatched && !seeks.drift, JSON.stringify(seeks))
  for (const id of [ids[0], ids[1], ids[0]]) {
    await send({ type: 'play', ids: [id], index: 0 })
    await w.waitForTimeout(90)
  }
  await select(ids[1])
  const panel = w.frameLocator('.fx-parameters iframe[data-ready]')
  const group = panel.locator('[data-settings-fold]').nth(1)
  await group.locator(':scope > button').click()
  const slider = group.locator('.st-row:has([data-regular="anchor"]) input[type="range"]')
  await slider.waitFor()
  await seek(60.15)
  await w.waitForTimeout(280)
  await w.evaluate(followFrames)
  // 在同一乐句连续输入相反方向的锚点，调参不能累加换行位移。
  await slider.evaluate(async el => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    for (const value of [20, 35, 58, 72, 38, 20, 29, 61, 72, 48, 23, 37, 59, 72]) {
      setter.call(el, String(value))
      el.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise(requestAnimationFrame)
    }
  })
  await w.waitForFunction(() =>
    document.querySelector('.fx-screen .words').style.getPropertyValue('--lr-anchor') === '72%')
  await w.waitForTimeout(150)
  const edits = await w.evaluate(() => window.finishRegularCheck())
  assert.ok(edits.words > 0 && !edits.mismatched && !edits.drift && !edits.clipped && edits.animations <= 1,
    JSON.stringify(edits))
  await close()
  // 让多句在一次弹簧时长内进入，验证小视口下仍有换行动画，且同一行仅有一次位移。
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main'))
    win.setContentSize(760, 560)
    win.webContents.setZoomFactor(2)
  })
  await load('dense', Array.from({ length: 48 }, (_, i) => {
    const start = 20 + i * 0.16
    const time = 'begin="' + start.toFixed(2) + 's" end="' + (start + 0.16).toFixed(2) + 's"'
    return '<p ' + time + '><span ' + time + '>第' + i + '行</span></p>'
  }).join(''))
  await open()
  await seek(21)
  await w.waitForTimeout(250)
  await w.evaluate(followFrames, true)
  await w.waitForTimeout(1300)
  const dense = await w.evaluate(() => window.finishRegularCheck())
  assert.ok(dense.rows >= 4 && dense.words > 0 && !dense.mismatched && !dense.drift &&
    !dense.clipped && dense.animations === 1, JSON.stringify(dense))
  assert.ok(dense.compared > 0 && dense.backward <= 2, JSON.stringify(dense))
  assert.ok(dense.changes >= 4 && dense.jump < 0.25, JSON.stringify(dense))
  // 暂停可恰逢换行。首个恢复采样重新计算输出延迟，不能短暂退回前一句。
  await send({ type: 'toggle' })
  await waitForLyrics(s => !s.playing)
  const current = w.locator('.playpage .lyric-scroll [aria-current]')
  const paused = Number(await current.getAttribute('data-index'))
  await w.evaluate(followFrames, true)
  await send({ type: 'toggle' })
  await waitForLyrics(s => s.playing)
  await w.waitForFunction(i =>
    Number(document.querySelector('.playpage .lyric-scroll [aria-current]')?.dataset.index) >= i + 2, paused)
  const resumed = await w.evaluate(() => window.finishRegularCheck())
  assert.equal(resumed.reversals, 0, JSON.stringify(resumed))
  await close()
  // 用同刻片头、密集短句和长音组合检查署名边界。中途反复换速，检查同一个字的进度。
  const cue = (from, to, text) => {
    const time = 'begin="' + from + 'ms" end="' + to + 'ms"'
    return '<p ' + time + '><span ' + time + '>' + text + '</span></p>'
  }
  await load('bridge', cue(0, 320, '标题') + cue(0, 320, '作词：甲') + cue(0, 320, '作曲：乙') +
    cue(320, 420, '编曲：丙') + cue(420, 480, '混音：丁') + cue(480, 790, '监制：戊') +
    cue(790, 1100, '（附注）') +
    '<p begin="1100ms" end="8000ms"><span begin="1100ms" end="6000ms">长</span>' +
    '<span begin="6000ms" end="6400ms">甲</span><span begin="6698ms" end="8000ms">乙</span></p>' +
    cue(8000, 8250, '作词：甲') +
    cue(8250, 8470, '作曲：乙') + cue(8470, 12500, '制作：丙'))
  await open()
  await seek(0)
  await w.waitForFunction(() => document.querySelectorAll('.playpage .line[data-credit]').length === 10)
  await w.waitForFunction(() => document.querySelector('.playpage .line[aria-current]')?.dataset.index === '7')
  await w.evaluate(followFrames, true)
  for (const speed of [2, 0.75, 1.25, 1, 2, 0.75, 1]) {
    await send({ type: 'settings', patch: { speed } })
    await w.waitForTimeout(185)
  }
  const changed = await w.evaluate(() => window.finishRegularCheck())
  assert.ok(changed.words > 5 && !changed.reversals && changed.retreat <= 0.05 &&
    !changed.mismatched && !changed.drift, JSON.stringify(changed))
  // 相邻字中间的休止不能被均分或拉长。分别核对播放页与预览的绝对进度，覆盖向前和向后定位。
  await send({ type: 'toggle' })
  await waitForLyrics(s => !s.playing)
  for (const [at, second, third] of [[6.2, 50, 0], [6.55, 100, 0], [7.349, 100, 50], [6.45, 100, 0]]) {
    await seek(at)
    await w.waitForFunction(([second, third]) =>
      ['.playpage', '.fx-screen'].every(scope => {
        const words = document.querySelectorAll(scope + ' .lyric-scroll [aria-current] [data-voice=lead] .word')
        const near = (i, value) => Math.abs(parseFloat(words[i].style.getPropertyValue('--progress')) - value) < 1
        return words.length === 3 && near(1, second) && near(2, third)
      }), [second, third])
  }
  console.log('PASS scrub, cancellation, switch, pause, rejoin, anchor and dense captions',
    JSON.stringify({ seeks, edits, dense, resumed, changed }))
}
