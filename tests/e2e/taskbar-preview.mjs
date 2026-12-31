import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { createPreviewSession } from '../helpers/taskbar-preview.mjs'
import { readPreview } from '../helpers/taskbar-preview-windows.mjs'

const steps = {
  baseline: '常规',
  unlock: '解锁后',
  wake: '睡眠唤醒后'
}

// 只监听实测窗口收到的资源管理器命令。测试不移动指针，不控制电源，也不自动切歌。
async function observe({ BrowserWindow, screen, powerMonitor }, win) {
  const events = []
  win.takePreviewEvents = () => events.splice(0)
  const record = (name, fields) =>
    events.push({ name, time: Date.now(), scale: screen.getPrimaryDisplay().scaleFactor, ...fields })
  const off = []
  for (const name of ['lock-screen', 'unlock-screen', 'suspend', 'resume']) {
    const handler = () => record(name)
    powerMonitor.on(name, handler)
    off.push(() => powerMonitor.off(name, handler))
  }
  const metrics = (_, display, changed) => {
    if (changed.includes('scaleFactor') && display.id === screen.getPrimaryDisplay().id) record('scale')
  }
  screen.on('display-metrics-changed', metrics)
  win.once('closed', () => {
    screen.off('display-metrics-changed', metrics)
    for (const stop of off) stop()
  })
  win.on('restore', () => record('restore'))
  const title = '轻音 · 唤醒实测'
  win.setAppDetails({
    appId: 'org.lightmusic.preview.' + process.pid,
    relaunchCommand: process.execPath,
    relaunchDisplayName: title
  })
  const register = win.setThumbarButtons.bind(win)
  win.setThumbarButtons = (buttons) => {
    const result = register(
      buttons.map((button, index) => ({
        ...button,
        click() {
          if (index === 1) record('click', screen.dipToScreenPoint(screen.getCursorScreenPoint()))
          else record('other')
          button.click()
        }
      }))
    )
    record('registered', { label: buttons[1].tooltip, result })
    return result
  }
  win.setTitle(title)
  win.minimize()
  const board = new BrowserWindow({
    show: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: false,
    width: 412,
    height: 106,
    x: 16,
    y: 26,
    frame: false,
    backgroundColor: '#152333',
    webPreferences: { sandbox: true, contextIsolation: true }
  })
  await board.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        '<body style="margin:12px 18px;background:#152333;color:#f3f9ff;font:15px/1.7 Microsoft YaHei;white-space:pre-line"></body>'
      )
  )
  board.setIgnoreMouseEvents(true)
  board.showInactive()
  return board
}

export async function samplePreview({ app, win, settings }) {
  const board = await app.evaluateHandle(observe, win)
  const session = createPreviewSession()
  const complete = new Set()
  let sample
  let scale = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().scaleFactor)
  async function show(note) {
    const done = Object.keys(steps)
      .map((key) => (complete.has(key) ? '✓ ' : '○ ') + steps[key])
      .join('   ')
    const text = '轻音 · 唤醒实测   ' + Math.round(100 * scale) + '%\n' + done + '\n' + note
    await board.evaluate(
      (panel, text) =>
        panel.webContents.executeJavaScript('document.body.textContent=' + JSON.stringify(text)),
      text
    )
  }
  try {
    await settings({ language: 'en' })
    await settings({ language: 'zh' })
    await show('点任务栏预览中键一次，保持悬停 2 秒。')
    console.log('READY', scale)
    const deadline = Date.now() + 10 * 60_000
    while (Date.now() < deadline && complete.size < 3) {
      const events = await win.evaluate((win) => win.takePreviewEvents())
      for (const event of events) {
        const { name, time } = event
        console.log(new Date(time).toISOString(), name, event.scale, event.label ?? '', event.result ?? '')
        if (event.scale !== scale) {
          scale = event.scale
          complete.clear()
          session.event('scale')
          await show('缩放已变化，请重新取样。')
        }
        if (name === 'click') {
          const ticket = session.click()
          sample = ticket && { ticket, event, frames: [], missing: 0, unreadable: 0 }
        } else if (name !== 'registered') session.event(name === 'other' ? 'restore' : name)
      }
      if (sample && !session.valid(sample.ticket)) sample = undefined
      if (sample) {
        const { ticket, frames, event } = sample
        const elapsed = Date.now() - event.time
        if (elapsed > 1800) {
          console.log('INCOMPLETE', ticket.phase, frames.length, sample.missing, sample.unreadable)
          sample = undefined
          await show('未采满，请重新点预览中键一次并停留 2 秒。')
        } else {
          let colors
          try {
            colors = readPreview(event)
          } catch (error) {
            console.warn('FRAME ERROR', ticket.phase, elapsed, error.message)
          }
          if (colors == null) {
            // 预览暂时不可见和图标对比度不足要分开记录，不能把缺帧当作颜色稳定。
            if (colors === null) sample.unreadable++
            else sample.missing++
          } else {
            frames.push({ ms: Date.now() - event.time, ...colors })
            if (frames.length === 1) console.log('FIRST', ticket.phase, JSON.stringify(frames[0]))
            if (frames.length === 24) {
              console.log(
                'SAMPLE',
                scale,
                ticket.phase,
                JSON.stringify({
                  missing: sample.missing,
                  unreadable: sample.unreadable,
                  frames
                })
              )
              complete.add(ticket.phase)
              sample = undefined
              await show('取样完成，请按聊天提示进行下一步。')
            }
          }
        }
      }
      await wait(sample ? 24 : 32)
    }
    assert.deepEqual([...complete].sort(), ['baseline', 'unlock', 'wake'], '未完成全部真实电源场景')
    console.log('COLLECTED preview samples', scale)
  } finally {
    await board.evaluate((panel) => panel.destroy())
  }
}
