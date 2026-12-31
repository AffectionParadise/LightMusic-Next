import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPreviewSession, measurePreview, previewColors } from '../helpers/taskbar-preview.mjs'

test('只有本次预览会话的最新点击可以继续取样', () => {
  const session = createPreviewSession()
  const first = session.click()
  assert.equal(first.phase, 'baseline')
  assert.ok(session.valid(first))
  const other = createPreviewSession()
  const next = other.click()
  assert.equal(other.valid(first), false)
  assert.equal(session.valid(next), false)
  const second = session.click()
  assert.equal(session.valid(first), false)
  assert.ok(session.valid(second))
  assert.ok(other.valid(next))
})

// 锁屏和挂起可能重叠。最后一个限制解除前，原来的悬停位置和新点击都不能用于取样。
for (const [phase, ...events] of [
  ['unlock', 'lock-screen', 'unlock-screen'],
  ['wake', 'suspend', 'resume'],
  ['wake', 'lock-screen', 'suspend', 'resume', 'unlock-screen'],
  ['wake', 'lock-screen', 'suspend', 'unlock-screen', 'resume'],
  ['wake', 'suspend', 'lock-screen', 'resume', 'unlock-screen'],
  ['wake', 'suspend', 'lock-screen', 'unlock-screen', 'resume']
]) {
  test('任务栏恢复顺序 ' + events.join(' → '), () => {
    const session = createPreviewSession()
    const before = session.click()
    for (const event of events.slice(0, -1)) {
      session.event(event)
      assert.equal(session.valid(before), false)
      assert.equal(session.click(), null)
    }
    session.event(events.at(-1))
    assert.equal(session.valid(before), false)
    const after = session.click()
    assert.equal(after.phase, phase)
    assert.ok(session.valid(after))
    for (const duplicate of ['unlock-screen', 'resume']) {
      session.event(duplicate)
      assert.ok(session.valid(after))
    }
    assert.equal(session.click().phase, phase)
  })
}

test('窗口还原仅作废原坐标，系统缩放变化后重新采集基线', () => {
  const session = createPreviewSession()
  session.event('lock-screen')
  session.event('unlock-screen')
  const unlocked = session.click()
  assert.equal(unlocked.phase, 'unlock')
  session.event('restore')
  assert.equal(session.valid(unlocked), false)
  const restored = session.click()
  assert.equal(restored.phase, 'unlock')
  session.event('scale')
  assert.equal(session.valid(restored), false)
  assert.equal(session.click().phase, 'baseline')
})

// 实际 DIB 的行宽有对齐填充，点击也可能偏到按钮一侧。
function bitmap(scale, offset, background, tiles, ink = 245) {
  const width = Math.round(128 * scale)
  const height = Math.round(26 * scale)
  const stride = width + 32
  const pixels = Buffer.alloc(stride * height * 4, background)
  for (const [index, value] of tiles.entries()) {
    const cx = Math.round(width / 2 + (offset + (index - 1) * 28) * scale)
    const cy = Math.floor(height / 2)
    for (let y = 0; y < height; y++) {
      for (let x = cx - 12 * scale; x < cx + 12 * scale; x++) {
        const icon = Math.abs(x - cx) < 5 * scale && Math.abs(y - cy) < 5 * scale
        const i = 4 * (y * stride + x)
        pixels.fill(icon ? ink : value, i, i + 3)
      }
    }
  }
  return { pixels, stride, width, height, scale }
}

function surface(...args) {
  const frame = bitmap(...args)
  return previewColors(frame, frame.width, frame.height, frame.scale)
}

test('五档缩放和偏心点击均能区分中键高亮、整体底板变化和三键同时变色', () => {
  for (const scale of [1, 1.25, 1.5, 1.75, 2]) {
    for (const dx of [-11, 0, 11]) {
      const normal = surface(scale, dx, 80, [106, 120, 106])
      assert.deepEqual(normal.delta, [26, 40, 26])
      assert.deepEqual(surface(scale, dx, 100, [126, 140, 126]).delta, normal.delta)
      assert.deepEqual(surface(scale, dx, 80, [5, 5, 5]).delta, [-75, -75, -75])
      assert.deepEqual(surface(scale, dx, 80, [230, 230, 230], 20).delta, [150, 150, 150])
    }
  }
})

test('遮挡、单色空帧和只有两枚图标不能计入完整取样', () => {
  assert.equal(surface(1.25, 0, 0, []), null)
  assert.equal(surface(1.5, 0, 80, [101, 102]), null)
  assert.equal(surface(1, 0, 80, [101, 102, 103], 100), null)
})

test('唤醒时任务栏暂缺、窗口替换、移动、缩放和读帧失败都不会复用旧设备上下文', () => {
  const region = { bar: 7, host: 9, explorer: 8, x: 108, y: 803, width: 160, height: 33, scale: 1.25 }
  const click = { x: 188, y: 819, scale: 1.25 }
  let opened = 0
  let closed = 0
  function probe() {
    opened++
    return {
      read(rect) {
        assert.deepEqual(rect, [108, 803, 160, 33])
        if (opened === 1) throw Error('BitBlt')
        return bitmap(1.25, 6, 79, [106, 120, 105])
      },
      close() {
        closed++
      }
    }
  }
  assert.equal(
    measurePreview(click, () => undefined, probe),
    undefined
  )
  assert.equal(opened, 0)
  assert.throws(() => measurePreview(click, () => region, probe), /BitBlt/)
  assert.equal(closed, 1)
  for (const change of [null, { bar: 11 }, { host: 12 }, { explorer: 13 }, { y: 810 }, { scale: 1.5 }]) {
    const positions = [region, change && { ...region, ...change }]
    assert.equal(
      measurePreview(click, () => positions.shift(), probe),
      undefined
    )
    assert.equal(opened, closed)
  }
  const result = measurePreview(click, () => ({ ...region, bar: 15 }), probe)
  assert.deepEqual(result.tiles, [106, 120, 105])
  assert.equal(closed, 8)
})
