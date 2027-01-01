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

// 模拟子帧已经收到点击但文档焦点回报稍晚。仍由真实按钮负责发请求，宿主照常校验。
async function delayFocus(edit, mode) {
  return edit.evaluateHandle((button, mode) => {
    const send = MessagePort.prototype.postMessage
    const original = Object.getOwnPropertyDescriptor(document, 'hasFocus')
    const intercept = mode === 'backlog' || mode === 'cancel-confirmation'
    let timer, notice, delayed = false, reply, relay, originalPort, forward, confirmations = 0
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
    button.addEventListener('click', hold, { capture: true, once: true })
    MessagePort.prototype.postMessage = function (value, ports) {
      if (intercept && value?.checkEditorFocus) {
        // 只延后宿主真实返回的焦点确认，保留原始点击、打开请求和编辑器就绪时限。
        const { port1, port2 } = new MessageChannel()
        relay = port1
        originalPort = ports[0]
        port1.onmessage = e => {
          confirmations++
          forward = () => send.call(originalPort, e.data)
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
      reply() { forward() },
      restore() {
        clearTimeout(timer)
        clearTimeout(notice)
        clearTimeout(reply)
        relay?.close()
        originalPort?.close()
        restoreFocus()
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
  wire.mark('entry-focus-moved')
  await using gate = await holdEntry(panel)
  try {
    await edit.click()
    await panel.waitForFunction(handle => handle.pending, gate)
    await finder.click()
    assert.ok(await atFinder())
    await gate.evaluate(handle => handle.send())
    await panel.waitForFunction(handle => !!handle.answer, gate)
    assert.equal(await gate.evaluate(handle => handle.answer), 'rejected')
    assert.ok(await atFinder())
    assert.equal(await field.count(), 0)
  } finally {
    await gate.evaluate(handle => handle.restore())
  }
  // 已经转去查找时，即使迟到的焦点通知抵达，也不得发送上一轮的打开请求。
  wire.mark('entry-focus-cancelled')
  await using cancelled = await delayFocus(edit, 'cancel')
  let sent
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
  await w.locator('.pv-top .fx-back').click()
  await field.waitFor({ state: 'detached' })
  console.log('查找框保留焦点、失焦取消、提前与迟到通知只打开一次、关闭回焦和重载后重开通过')
}
