import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

export async function checkProjectState({ frame, w, app, en, shot, pick, waitFile, status, decision, answer }) {
  const el = id => frame.locator('#' + id)
  const message = (zh, english) => status.filter({ hasText: en ? english : zh }).waitFor()
  const win = await app.browserWindow(w)
  const compactSize = async () => {
    await win.evaluate(b => {
      b.setContentSize(690, 490)
      b.webContents.setZoomFactor(2)
    })
    await w.waitForFunction(() => Math.abs(innerWidth - 345) < 2)
  }
  const visibleStatus = () => status.locator('span').evaluate(node => {
    const r = node.getBoundingClientRect()
    return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && node.scrollHeight <= node.clientHeight + 1 &&
      node.scrollWidth <= node.clientWidth + 1 && r.right <= document.querySelector('.pv-top .pill').getBoundingClientRect().left
  })
  await el('modePro').click()
  const lyrics = el('lyrics')
  const first = '清晨\n风从树梢经过'
  const next = '清晨\n风从树梢经过\n远处亮起一盏灯'
  const path = await pick('immediate.jizura.json')
  await lyrics.fill('草稿\n风从树梢经过')
  await frame.waitForFunction(() => window.J.ui.plan.lines.length === 2)
  const row = frame.locator('#lineList .ln').first()
  await row.locator('.edit').click()
  const field = row.locator('.txt-edit')
  await field.fill('清晨')
  await field.evaluate(node => node.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', bubbles: true, isComposing: true
  })))
  assert.equal(await field.inputValue(), '清晨')
  await w.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s')
  await status.filter({ hasText: 'immediate.jizura.json' }).waitFor()
  const bytes = await waitFile(path)
  assert.equal(JSON.parse(bytes).lyrics, first)
  assert.ok(await row.evaluate(node => node.contains(document.activeElement)))

  // 只挂起文件选择的答复。发布时应保留点击时的内容，当前草稿仍应反映后续编辑。
  const delayed = await pick('delayed.jizura.json')
  const gate = await app.evaluateHandle(({ dialog }) => {
    const choice = dialog.showSaveDialog
    const pending = Promise.withResolvers()
    dialog.showSaveDialog = async () => {
      await pending.promise
      return choice()
    }
    return pending.resolve
  })
  try {
    await el('btnSave').click()
    await message('正在保存文件', 'Saving')
    await lyrics.fill(next)
    await lyrics.press('Tab')
    await frame.waitForFunction(() => window.J.ui.plan.lines.length === 3)
  } finally {
    await gate.evaluate(release => release())
    await gate.dispose()
  }
  assert.equal(JSON.parse(await waitFile(delayed)).lyrics, first)
  await message('工程文件有新改动', 'file has changes')
  assert.equal(await lyrics.inputValue(), next)

  // 以刚写好的普通文件充当父目录，让真实文件系统拒绝写入，不依赖磁盘余量或系统权限。
  await pick('immediate.jizura.json/unwritable.json')
  await el('btnSave').click()
  await message('无法写入文件', 'Unable to write')
  assert.ok(readFileSync(path).equals(bytes))
  assert.equal(await lyrics.inputValue(), next)
  await compactSize()
  assert.ok(await visibleStatus())
  await shot('zoom-project-write-error')
  await win.evaluate(b => {
    b.webContents.setZoomFactor(1)
    b.setContentSize(1192, 770)
  })
  await w.waitForFunction(() => Math.abs(innerWidth - 1192) < 2)
  console.log('通过改词后立即快捷键另存、迟到的文件选择和写入失败后的工程保护')

  const calls = await app.evaluateHandle(({ dialog }) => {
    let count = 0
    dialog.showSaveDialog = async () => {
      count++
      return { canceled: true }
    }
    return () => count
  })
  await lyrics.fill('')
  await lyrics.press('Tab')
  await frame.waitForFunction(() => !window.J.ui.plan.lines.length)
  await w.locator('.pv-top button.primary').click()
  await decision.getByRole('heading', { name: en ? 'Export without lyrics?' : '导出没有歌词的画面？', exact: true }).waitFor()
  await shot('project-empty')
  await answer('cancel')
  await decision.waitFor({ state: 'hidden' })
  await frame.waitForFunction(() => !window.J.prompting())
  assert.equal(await calls.evaluate(read => read()), 0)
  assert.ok(await frame.evaluate(() => !window.J.ui.exporting))
  await w.locator('.pv-top button.primary').click()
  await answer('confirm')
  await message('已取消保存', 'Save cancelled')
  assert.equal(await calls.evaluate(read => read()), 1)
  await calls.dispose()
  await lyrics.fill(next)
  await lyrics.press('Tab')
  await frame.waitForFunction(() => window.J.ui.plan.lines.length === 3)
  await el('btnTap').click()
  await frame.waitForFunction(() => window.J.ui.tap && !window.J.ui.tap.counting)
  await el('tapBtn').click()
  assert.equal(await frame.evaluate(() => window.J.ui.tap.i), 1)
  await el('tapStop').click()
  assert.ok(await frame.evaluate(() => !window.J.ui.tap && document.activeElement.id === 'btnTap'))
  console.log('通过空歌词导出取消、恢复歌词后同步和结束回焦')

  const movie = await pick('stopped.mp4')
  await el('modeMobile').click()
  await compactSize()
  await w.locator('.pv-top button.primary').click()
  await status.filter({ hasText: /\d+%/ }).waitFor()
  assert.ok(await visibleStatus())
  await shot('zoom-project-progress')
  await w.locator('.pv-top button:not(.primary).pill').click()
  await answer('confirm')
  await frame.waitForFunction(() => !window.J.ui.exporting && !window.J.busy())
  assert.ok(!existsSync(movie))
  console.log('通过 200% 写入失败提示、导出进度和停止操作')
}
