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
async function delayFocus(edit, waitForBlur = false) {
  return edit.evaluateHandle((button, waitForBlur) => {
    const send = MessagePort.prototype.postMessage
    const original = Object.getOwnPropertyDescriptor(document, 'hasFocus')
    let timer, delayed = false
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
      if (!waitForBlur) timer = setTimeout(release, 60)
    }
    button.addEventListener('click', hold, { capture: true, once: true })
    MessagePort.prototype.postMessage = function (value) {
      if (value?.pvEditor) sent.push({ delayed, focused: document.activeElement === button })
      return Reflect.apply(send, this, arguments)
    }
    return {
      release,
      get delayed() { return delayed },
      restore() {
        clearTimeout(timer)
        restoreFocus()
        button.removeEventListener('click', hold, true)
        MessagePort.prototype.postMessage = send
        return sent
      }
    }
  }, waitForBlur)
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
  await using cancelled = await delayFocus(edit, true)
  let sent
  try {
    await edit.click()
    assert.ok(await cancelled.evaluate(handle => handle.delayed))
    await finder.click()
    await cancelled.evaluate(handle => handle.release())
    assert.ok(await atFinder())
    assert.equal(await field.count(), 0)
  } finally {
    sent = await cancelled.evaluate(handle => handle.restore())
  }
  assert.deepEqual(sent, [])
  wire.mark('entry-delayed-focus')
  await using probe = await delayFocus(edit)
  try {
    await open()
    assert.equal(await field.count(), 1)
  } finally {
    sent = await probe.evaluate(handle => handle.restore())
  }
  assert.deepEqual(sent, [{ delayed: false, focused: true }])
  await w.locator('.pv-top .fx-back').click()
  await field.waitFor({ state: 'detached' })
  // 失焦的子帧仍可能记得原按钮，同时确认宿主和参数文档已完成交接。
  await panel.waitForFunction(el => document.hasFocus() && document.activeElement === el, button)
  assert.ok(await element.evaluate(el => document.activeElement === el))
  console.log('查找框保留焦点、失焦取消、延迟交接仅打开一次及关闭回焦通过')
}
