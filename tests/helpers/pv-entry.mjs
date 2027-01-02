import assert from 'node:assert/strict'

// 暂存这一次真实点击的消息，等用户把焦点交给查找框再送到宿主。只在临时参数帧里拦截。
async function holdEntry(panel) {
  return panel.evaluateHandle(() => {
    const Channel = window.MessageChannel
    const send = MessagePort.prototype.postMessage
    const channels = new WeakMap()
    let release, reply
    window.MessageChannel = class extends Channel {
      constructor() {
        super()
        channels.set(this.port2, this.port1)
      }
    }
    MessagePort.prototype.postMessage = function (value, ports) {
      if (!value?.pvEditor) return Reflect.apply(send, this, arguments)
      channels.get(ports[0]).addEventListener('message', e => { reply = e.data }, { once: true })
      release = () => send.call(this, value, ports)
    }
    return {
      get pending() { return !!release },
      get answer() { return reply },
      send() { release() },
      restore() {
        MessagePort.prototype.postMessage = send
        window.MessageChannel = Channel
      }
    }
  })
}

// 复现子页已获焦、宿主仍停在初始返回键的单次点击。只改变该点击期间子页读到的焦点，
// 在送出真实打开请求之前恢复读数，并核实宿主仍在原位置。
async function checkHostLag({ w, controls, edit, field, wire }) {
  wire.mark('entry-parent-lag')
  const back = w.locator('.fx-toolbar .fx-back')
  await back.click()
  await w.locator('[data-edit="mod:visualizer-kinetic:kinetic"]').click()
  await controls.locator('.lm-project-song').filter({ hasText: 'PV 0' }).waitFor()
  await using element = await w.locator('.fx-parameters iframe[data-ready]').elementHandle()
  const panel = await element.contentFrame()
  await using gate = await holdEntry(panel)
  try {
    await edit.evaluate(button => {
      button.addEventListener('mousedown', event => event.preventDefault(), { once: true, capture: true })
      button.addEventListener('click', () => {
        Object.defineProperty(document, 'activeElement', { configurable: true, get: () => button })
        Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true })
      }, { once: true, capture: true })
    })
    try {
      await edit.click()
      await panel.waitForFunction(handle => handle.pending, gate)
    } finally {
      await panel.evaluate(() => {
        delete document.activeElement
        delete document.hasFocus
      })
    }
    assert.ok(await back.evaluate(el => document.activeElement === el))
    await gate.evaluate(handle => handle.send())
    await field.waitFor()
    assert.equal(await field.count(), 1)
  } finally {
    await gate.evaluate(handle => handle.restore())
  }
  await w.locator('.pv-top .fx-back').click()
  await field.waitFor({ state: 'detached' })
  await using button = await edit.elementHandle()
  await panel.waitForFunction(el => document.hasFocus() && document.activeElement === el, button)
}

// 模拟子帧已经收到点击但文档焦点回报稍晚。仍由真实按钮负责发请求，宿主照常校验。
async function delayFocus(edit, mode) {
  return edit.evaluateHandle((button, mode) => {
    const send = MessagePort.prototype.postMessage
    const original = Object.getOwnPropertyDescriptor(document, 'hasFocus')
    const skipFocus = mode === 'no-default'
    const intercept = skipFocus || mode === 'backlog' || mode === 'cancel-confirmation'
    let timer, notice, delayed = false, reply, relay, originalPort, forward, confirmations = 0
    let allowed
    const sent = []
    function restoreFocus() {
      if (original) Object.defineProperty(document, 'hasFocus', original)
      else delete document.hasFocus
      delayed = false
    }
    function release() {
      restoreFocus()
      window.dispatchEvent(new Event('focus'))
    }
    function hold() {
      delayed = true
      Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false })
      if (mode === 'cancel') return
      // 提前的通知不能结束等待。状态更新时不一定再收到通知，另测超过旧截止点的回报。
      if (mode === 'before' || mode === 'split' || intercept) button.blur()
      if (mode === 'split') {
        // 宿主仍选中参数帧，子页需要先聚焦控件才会重新报告已获焦。
        Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => !delayed && document.activeElement === button })
        timer = setTimeout(() => { delayed = false }, 60)
        return
      }
      if (mode === 'passive') notice = setTimeout(() => button.blur(), 10)
      if (mode === 'early') notice = setTimeout(() => window.dispatchEvent(new Event('focus')), 10)
      timer = setTimeout(mode === 'early' ? restoreFocus : release, mode === 'late' ? 480 : 60)
    }
    // 仅阻止按下时的默认聚焦。点击、激活状态和宿主回执都来自实际窗口。
    const preventFocus = event => event.preventDefault()
    if (skipFocus) button.addEventListener('mousedown', preventFocus, { capture: true, once: true })
    else button.addEventListener('click', hold, { capture: true, once: true })
    MessagePort.prototype.postMessage = function (value, ports) {
      if (intercept && value?.checkEditorFocus) {
        // 保留真实回执。只有专门验证排队和取消的场景延后转交。
        const { port1, port2 } = new MessageChannel()
        relay = port1
        originalPort = ports[0]
        port1.onmessage = e => {
          confirmations++
          allowed = e.data
          forward = () => send.call(originalPort, e.data)
          if (skipFocus) forward()
          if (mode === 'backlog') reply = setTimeout(forward, 480)
        }
        return Reflect.apply(send, this, [value, [port2]])
      }
      if (value?.pvEditor) sent.push({ delayed, focused: document.activeElement === button })
      return Reflect.apply(send, this, arguments)
    }
    return {
      release,
      get delayed() { return delayed },
      get confirmations() { return confirmations },
      get allowed() { return allowed },
      reply() { forward() },
      restore() {
        clearTimeout(timer)
        clearTimeout(notice)
        clearTimeout(reply)
        relay?.close()
        originalPort?.close()
        restoreFocus()
        button.removeEventListener('mousedown', preventFocus, true)
        button.removeEventListener('click', hold, true)
        MessagePort.prototype.postMessage = send
        return sent
      }
    }
  }, mode)
}

export async function checkPvEntry({ w, controls, edit, field, open, wire }) {
  await controls.locator('.lm-project-song').filter({ hasText: 'PV 0' }).waitFor()
  await using element = await w.locator('.fx-parameters iframe[data-ready]').elementHandle()
  const panel = await element.contentFrame()
  await using button = await edit.elementHandle()
  const finder = w.locator('.fx-finder input')
  const atFinder = () => finder.evaluate(el => document.hasFocus() && document.activeElement === el)
  const back = w.locator('.fx-toolbar .fx-back')
  const atBack = () => back.evaluate(el => document.hasFocus() && document.activeElement === el)
  let sent
  // 首次自动聚焦和已进入参数页两种起点都应允许交接，每次点击只确认并打开一次。
  assert.ok(await atBack())
  for (const start of ['first', 'panel']) {
    wire.mark('entry-' + start + '-press')
    await using press = await delayFocus(edit, 'no-default')
    try {
      await open()
      assert.equal(await press.evaluate(handle => handle.confirmations), 1)
      assert.equal(await press.evaluate(handle => handle.allowed), true)
      assert.equal(await field.count(), 1)
    } finally {
      sent = await press.evaluate(handle => handle.restore())
    }
    assert.deepEqual(sent, [{ delayed: false, focused: true }])
    await w.locator('.pv-top .fx-back').click()
    await field.waitFor({ state: 'detached' })
    await panel.waitForFunction(el => document.hasFocus() && document.activeElement === el, button)
    await button.evaluate(el => el.blur())
  }
  // 用户主动选中的返回键不能再当成初始焦点。
  wire.mark('entry-back-selected')
  await back.focus()
  assert.ok(await atBack())
  await using selected = await delayFocus(edit, 'no-default')
  try {
    await edit.click()
    await panel.waitForFunction(handle => handle.confirmations === 1, selected)
    assert.equal(await selected.evaluate(handle => handle.allowed), false)
    assert.ok(await atBack())
    assert.equal(await field.count(), 0)
  } finally {
    sent = await selected.evaluate(handle => handle.restore())
  }
  assert.deepEqual(sent, [])
  // 打开消息本身也可能排队。用户已经选过查找框，即使又退回空白处，也不接收旧请求。
  for (const blur of [false, true]) {
    wire.mark(blur ? 'entry-request-after-blur' : 'entry-focus-moved')
    await using gate = await holdEntry(panel)
    try {
      await edit.click()
      await panel.waitForFunction(handle => handle.pending, gate)
      await finder.click()
      assert.ok(await atFinder())
      if (blur) await finder.evaluate(el => el.blur())
      await gate.evaluate(handle => handle.send())
      await panel.waitForFunction(handle => !!handle.answer, gate)
      assert.equal(await gate.evaluate(handle => handle.answer), 'rejected', '已离开的入口不应打开编辑器')
      if (blur) assert.ok(await w.evaluate(() => document.activeElement === document.body))
      else assert.ok(await atFinder())
      assert.equal(await field.count(), 0)
    } finally {
      await gate.evaluate(handle => handle.restore())
    }
  }
  // 已经转去查找时，即使迟到的焦点通知抵达，也不得发送上一轮的打开请求。
  wire.mark('entry-focus-cancelled')
  await using cancelled = await delayFocus(edit, 'cancel')
  try {
    await edit.click()
    assert.ok(await cancelled.evaluate(handle => handle.delayed))
    await finder.click()
    await cancelled.evaluate(handle => handle.release())
    await panel.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.ok(await atFinder())
    // 仅把焦点交回参数页，不能把前一次已取消的点击当作新操作。
    await element.evaluate(el => el.focus())
    await panel.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await field.count(), 0)
  } finally {
    sent = await cancelled.evaluate(handle => handle.restore())
  }
  assert.deepEqual(sent, [])
  // 宿主核准后回执仍在排队，此时用户已经转向查找框，旧许可不能把焦点抢走。
  wire.mark('entry-confirmation-cancelled')
  await using late = await delayFocus(edit, 'cancel-confirmation')
  try {
    await edit.click()
    await panel.waitForFunction(handle => handle.confirmations === 1, late)
    await finder.click()
    assert.ok(await atFinder())
    await late.evaluate(handle => handle.reply())
    await panel.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.ok(await atFinder())
    assert.equal(await field.count(), 0)
  } finally {
    sent = await late.evaluate(handle => handle.restore())
  }
  assert.deepEqual(sent, [])
  // 两条路径收到回执前都退回宿主主体，区别在于用户是否主动改选过查找框。
  for (const moved of [false, true]) {
    wire.mark(moved ? 'entry-chosen-then-body' : 'entry-passive-body')
    await using backToBody = await delayFocus(edit, 'cancel-confirmation')
    try {
      await edit.click()
      await panel.waitForFunction(handle => handle.confirmations === 1, backToBody)
      if (moved) {
        await finder.click()
        assert.ok(await atFinder())
        await finder.evaluate(el => el.blur())
      } else await element.evaluate(el => el.blur())
      assert.ok(await w.evaluate(() => document.hasFocus() && document.activeElement === document.body))
      // 只延迟第一份真实回执。交还前解除对子页焦点读数的模拟，让后续交接读取浏览器实际状态。
      await backToBody.evaluate(handle => {
        handle.release()
        handle.reply()
      })
      if (moved) {
        await panel.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
        assert.equal(await field.count(), 0)
      } else {
        await field.waitFor()
        assert.equal(await field.count(), 1)
        await w.locator('.pv-top .fx-back').click()
        await field.waitFor({ state: 'detached' })
        await panel.waitForFunction(el => document.hasFocus() && document.activeElement === el, button)
      }
    } finally {
      sent = await backToBody.evaluate(handle => handle.restore())
    }
    assert.deepEqual(sent, moved ? [] : [{ delayed: false, focused: true }])
  }
  for (const mode of ['backlog', 'before', 'split', 'early', 'late', 'passive', 'delayed']) {
    wire.mark('entry-' + mode + '-focus')
    await using probe = await delayFocus(edit, mode)
    try {
      await open()
      assert.equal(await field.count(), 1)
      if (mode === 'backlog') assert.equal(await probe.evaluate(handle => handle.confirmations), 1)
    } finally {
      sent = await probe.evaluate(handle => handle.restore())
    }
    assert.deepEqual(sent, [{ delayed: false, focused: true }], mode)
    await w.locator('.pv-top .fx-back').click()
    await field.waitFor({ state: 'detached' })
    // 失焦的子帧仍可能记得原按钮，同时确认宿主和参数文档已完成交接。
    await panel.waitForFunction(el => document.hasFocus() && document.activeElement === el, button)
    assert.ok(await element.evaluate(el => document.activeElement === el))
  }
  // 同一个 iframe 重载时，曲目、歌词与按钮入口都未切换。新端口仍需拿到首份工程。
  wire.mark('entry-frame-reload')
  await Promise.all([
    w.waitForEvent('framenavigated', frame => frame === panel),
    panel.evaluate(() => location.reload())
  ])
  await open()
  assert.equal(await field.count(), 1)
  wire.mark('entry-return-to-finder')
  await w.locator('.pv-top .fx-back').click()
  await field.waitFor({ state: 'detached' })
  await finder.click()
  assert.ok(await atFinder())
  await w.locator('.fx-screen iframe[data-stage-state=ready]').waitFor()
  await panel.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.ok(await atFinder(), '重建预览后不能抢回用户已经交给查找框的焦点')
  await checkHostLag({ w, controls, edit, field, wire })
  console.log('首击交接、主动返回与查找框保留焦点、失焦取消、提前与迟到通知只打开一次、关闭回焦和重载后重开通过')
}
