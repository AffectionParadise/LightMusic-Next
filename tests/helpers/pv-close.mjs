import assert from 'node:assert/strict'

// 只延迟这一次工程提交，释放后由参数页照常写入本地存储并返回真实结果。
async function holdDraft(frame, text) {
  await frame.evaluate(lyrics => {
    const send = MessagePort.prototype.postMessage
    let resume
    function hold(value, ...rest) {
      if (!resume && value?.request?.project?.lyrics === lyrics) {
        resume = () => send.call(this, value, ...rest)
        return
      }
      return send.call(this, value, ...rest)
    }
    // 放行后参数页可能立即卸载编辑器。状态留在本次拦截函数，避免向消失的子帧再发句柄释放请求。
    hold.hasDraft = () => !!resume
    hold.releaseDraft = () => {
      MessagePort.prototype.postMessage = send
      resume?.()
    }
    MessagePort.prototype.postMessage = hold
  }, text)
}

// 仅中止临时资料中本模组的写事务，确认两种选择各自返回正确的工程版本。
export async function rejectDraft(inspector, field, text, decision) {
  const failure = await inspector.evaluateHandle(() => {
    const put = IDBObjectStore.prototype.put
    let count = 0
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (this.name === 'mods' && key === 'visualizer-kinetic:data') {
        count++
        this.transaction.abort()
      }
      return request
    }
    return () => {
      IDBObjectStore.prototype.put = put
      return count
    }
  })
  try {
    await field.fill(text)
    await field.press('Escape')
    await decision.waitFor()
  } finally {
    const aborted = await failure.evaluate(restore => restore())
    await failure.dispose()
    assert.ok(aborted > 0)
  }
}

export async function checkClose({ frame, w, open, field, answer, decision }) {
  const lyrics = frame.locator('#lyrics')
  await frame.locator('#modePro').click()
  const text = '临窗的灯火'
  await holdDraft(frame, text)
  let visible
  try {
    await lyrics.fill(text)
    await lyrics.press('Escape')
    const waiting = await frame.waitForFunction(() => MessagePort.prototype.postMessage.hasDraft() && window.J.busy())
    await waiting.dispose()
    // 使用真实键盘。旧版仍会显示新输入，但写完上一份草稿就直接关闭。
    await w.keyboard.press('x')
    visible = await lyrics.inputValue()
  } finally {
    await frame.evaluate(() => MessagePort.prototype.postMessage.releaseDraft())
  }
  await field.waitFor({ state: 'detached' })
  const again = await open()
  await again.locator('#modePro').click()
  const next = again.locator('#lyrics')
  const restored = await next.inputValue()
  console.log('关闭等待期间的输入、重新打开的草稿', visible, restored)
  assert.deepEqual([visible, restored], [text, text])

  const inspector = await (await w.locator('.fx-parameters iframe').elementHandle()).contentFrame()
  const retry = '夜色正浓'
  await rejectDraft(inspector, next, retry, decision)
  await answer('cancel')
  await again.waitForFunction(() => !window.J.busy() && !window.J.prompting())
  assert.ok(await next.evaluate(el => document.activeElement === el && !el.closest('[inert]')))
  await w.keyboard.press('End')
  await w.keyboard.press('x')
  assert.equal(await next.inputValue(), retry + 'x')
  await next.press('Escape')
  await field.waitFor({ state: 'detached' })
  const final = await open()
  assert.equal(await final.evaluate(() => window.J.ui.project.lyrics), retry + 'x')
  console.log('通过关闭时写入失败、继续编辑回焦及保存后重开')
  await final.locator('#modePro').click()
  await rejectDraft(inspector, final.locator('#lyrics'), '放弃本次修改', decision)
  await answer('confirm')
  await field.waitFor({ state: 'detached' })
  const restoredEditor = await open()
  assert.equal(await restoredEditor.evaluate(() => window.J.ui.project.lyrics), retry + 'x')
  console.log('通过写入失败后放弃修改、原地重开最后保存的草稿')
}
