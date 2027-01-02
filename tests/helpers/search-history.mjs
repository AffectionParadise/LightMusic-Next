import assert from 'node:assert/strict'
import { listChecks } from './list-return.mjs'

// 用当前帧的返回键和历史图标比较中心。反向时必须从半途接续，不能重新播放整个入场。
async function traceHandoff(root) {
  const icon = root.querySelector('.history-symbol')
  const list = root.querySelector('.history-chips')
  const heading = root.querySelector('.search-caption')
  // 入场的 translate 结束时 offsetParent 会变。直接比较视觉坐标，保留分数缩放的精度。
  const geometry = () => {
    const title = heading.getBoundingClientRect()
    const box = list.getBoundingClientRect()
    return [box.x, box.y, list.clientWidth, list.clientHeight, title.x, title.y, title.width]
  }
  const fixed = geometry()
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
  let drift = 0, error = 0, jumps = 0
  const steps = []
  for (const [toEnd, target] of [[true, .36], [false, .12], [true, 1], [false, 0], [true, 1]]) {
    list.scrollTop = toEnd ? list.scrollHeight : 0
    const start = performance.now()
    const samples = []
    while (performance.now() - start < 2000) {
      await frame()
      const back = root.querySelector('.back-to-top')
      const fade = back ? Number(getComputedStyle(back.parentElement).opacity) : 0
      samples.push(fade)
      error = Math.max(error, Math.abs(fade + Number(getComputedStyle(icon).opacity) - 1))
      if (geometry().some((value, i) => Math.abs(value - fixed[i]) > .5)) jumps++
      if (back) {
        const a = icon.getBoundingClientRect()
        const b = back.getBoundingClientRect()
        drift = Math.max(drift, Math.abs(a.left + a.right - b.left - b.right) / 2,
          Math.abs(a.top + a.bottom - b.top - b.bottom) / 2)
      }
      if (toEnd ? fade >= target : target ? fade <= target : !back) break
    }
    steps.push(samples)
  }
  return { steps, drift, error, jumps, y: list.scrollTop }
}

async function checkLastRows(panel, list) {
  const rows = list.locator('.lookup-chip')
  const initial = await list.evaluate(el => {
    const gap = parseFloat(getComputedStyle(el).rowGap)
    return {
      capacity: Math.round((el.clientHeight + gap) / (el.firstElementChild.offsetHeight + gap)),
      width: el.clientWidth
    }
  })
  const remove = async () => {
    const count = await rows.count()
    await rows.last().locator('.lookup-remove').click()
    await rows.nth(count - 1).waitFor({ state: 'detached' })
    await rows.last().locator('.lookup-remove:focus').waitFor()
    assert.equal(await rows.count(), count - 1)
  }
  // 逐条删到仅有一行可滚动。触底仍须能回顶，再删一条时行尾不能随滚动条横移。
  for (let n = await rows.count(); n > initial.capacity + 1; n--) await remove()
  const back = panel.locator('.back-to-top')
  await back.waitFor()
  await remove()
  await back.waitFor({ state: 'detached' })
  assert.equal(await list.evaluate(el => el.clientWidth), initial.width)
  const watch = await list.evaluateHandle(el => {
    const values = [el.clientHeight]
    let id
    function tick() {
      values.push(el.clientHeight)
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(id)
      return values
    }
  })
  await remove()
  await list.evaluate(el => Promise.all(el.getAnimations().filter(a => a.timeline === document.timeline).map(a => a.finished)))
  const heights = await watch.evaluate(stop => stop())
  await watch.dispose()
  assert.ok(heights.some(h => h < heights[0] && h > heights.at(-1)), '未采到中间行高 ' + heights)
  assert.ok(heights.every((h, i) => !i || h <= heights[i - 1]), '收起时反向跳动 ' + heights)
}

// 窄窗首页会新增外层滚动。检查同一条记录的真实命中，不能只看 DOM 焦点。
async function checkResize(w, win, panel, list) {
  const { resize, frame } = listChecks(w, win)
  const previous = await win.evaluate(b => [...b.getContentSize(), b.webContents.getZoomFactor()])
  const keys = list.locator('.lookup-remove')
  const current = keys.nth(Math.floor(await keys.count() / 2))
  await current.focus()
  await frame()
  try {
    for (const zoom of [1.5, 1.75, 2]) {
      await resize(690, 490, zoom)
      await w.waitForFunction(z => Math.abs(innerHeight - 490 / z) < 4, zoom)
      await frame()
      const position = await current.evaluate(button => {
        const list = button.closest('.history-chips')
        const item = button.closest('.lookup-chip').getBoundingClientRect()
        const box = list.getBoundingClientRect()
        const key = button.getBoundingClientRect()
        const hit = document.elementFromPoint(key.x + key.width / 2, key.y + key.height / 2)
        const gap = parseFloat(getComputedStyle(list).rowGap)
        const rows = (box.height + gap) / (item.height + gap)
        return {
          focused: document.activeElement === button,
          visible: item.top >= box.top - 1 && item.bottom <= box.bottom + 1 && button.contains(hit),
          partial: Math.abs(rows - Math.round(rows)) * (item.height + gap)
        }
      })
      assert.ok(position.focused && position.visible && position.partial < 1, JSON.stringify({ zoom, position }))
    }
  } finally {
    await resize(...previous)
  }
  const first = list.locator('.lookup-keyword').first()
  await first.focus()
  await frame()
  await first.hover()
  for (const delta of [179, 142, -104, 430]) await w.mouse.wheel(0, delta)
  const back = panel.locator('.back-to-top')
  await back.waitFor()
  // 保留键盘焦点并主动滚离，底栏重新测量后不能把第一行带回视口。
  if (await panel.evaluate(el => el.matches('.lookup-recent'))) {
    await w.waitForFunction(() => document.querySelector('.history-chips')?.scrollTop > 100)
    try {
      await resize(890, 660, 1.25)
      await w.waitForFunction(() => Math.abs(innerHeight - 528) < 4)
      await frame()
      await frame()
      assert.ok(await first.evaluate(el => el === document.activeElement && el.closest('.history-chips').scrollTop > 0))
    } finally {
      await resize(...previous)
    }
  }
  await back.hover()
  for (const delta of [-220, -65, 87, -6000]) await w.mouse.wheel(0, delta)
  await back.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.querySelector('.history-chips')?.scrollTop === 0)
  // 不移动鼠标。按钮退场后，同一格历史图标仍须接得住反向滚轮。
  await w.mouse.wheel(0, 210)
  await back.waitFor()
  await w.mouse.wheel(0, -6000)
  await back.waitFor({ state: 'detached' })
  assert.equal(await list.evaluate(el => el.scrollTop), 0)
}

export async function checkHistoryActions(w, win, popup) {
  const panel = w.locator(popup ? '.lookup-recent' : '.search-start .history-block')
  const list = panel.locator('.history-chips')
  const clear = panel.locator('.search-caption button')
  const input = w.locator('.lookup-field input')
  const value = await input.inputValue()
  if (popup) {
    await w.locator('.lookup-history').press('ArrowDown')
    await panel.locator('.lookup-keyword:focus').waitFor()
  }
  await panel.evaluate(async el => {
    const settling = []
    for (let node = el; node; node = node.parentElement)
      for (const a of node.getAnimations())
        if (a.timeline === document.timeline && a.playState === 'running' && Number.isFinite(a.effect.getTiming().iterations))
          settling.push(a.finished)
    await Promise.allSettled(settling)
  })
  await checkResize(w, win, panel, list)
  await panel.locator('.back-to-top').waitFor({ state: 'detached' })
  const { steps, drift, error, jumps, y } = await panel.evaluate(traceHandoff)
  assert.ok(y > 0 && drift < 1 && error < .08 && jumps === 0, JSON.stringify({ drift, error, jumps, y }))
  assert.ok(steps[0].at(-1) > 0 && steps[0].at(-1) < 1 && steps[1].at(-1) < steps[0].at(-1), JSON.stringify(steps))
  assert.deepEqual(steps.slice(2).map(step => step.at(-1)), [1, 0, 1])
  const previous = await list.locator('.lookup-keyword').allTextContents()
  await clear.click()
  const cancel = w.locator('dialog.decision[open] [data-answer=cancel]:focus')
  await cancel.waitFor()
  if (popup) await w.keyboard.press('Escape')
  else await cancel.click()
  await clear.and(w.locator(':focus')).waitFor()
  assert.deepEqual(await list.locator('.lookup-keyword').allTextContents(), previous)
  assert.equal(await list.evaluate(el => el.scrollTop), y)
  if (popup) await checkLastRows(panel, list)
  await clear.click()
  await cancel.waitFor()
  await w.locator('dialog.decision[open] [data-answer=confirm]').click()
  await panel.waitFor({ state: 'detached' })
  await input.and(w.locator(':focus')).waitFor()
  await w.locator('.lookup-history').waitFor({ state: 'detached' })
  assert.equal(await input.inputValue(), value)
  assert.equal(await w.locator('.history-block, .lookup-history').count(), 0)
  console.log('PASS', popup ? '菜单' : '首页', '历史图标交接、取消与清空焦点', { drift, error, jumps })
}
