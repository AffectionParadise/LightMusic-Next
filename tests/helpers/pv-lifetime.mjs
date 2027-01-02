import { createInterface } from 'node:readline'

// 首次失败后页面可能已经断开。先标记现场，再并行读取两侧，单个诊断失败不能覆盖原异常。
export async function diagnosePvFailure(wire, error, label, ...readers) {
  wire.mark('diagnosis')
  const evidence = await Promise.allSettled(readers.map(read => Promise.resolve().then(read)))
  console.log(label, ...evidence.map(row => row.status === 'fulfilled' ? row.value : '无法读取'))
  throw error
}

// 主进程管道和渲染控制连接独立传递。一次往返只能给出时间区间，不能假设去程和回程各占一半。
export function mainClock(samples) {
  const best = samples.reduce((a, b) => b.end - b.start < a.end - a.start ? b : a)
  return time => ({
    earliest: Math.floor(best.start + (time - best.remote)),
    latest: Math.ceil(best.end + (time - best.remote))
  })
}

export async function observePvApplication(app, wire, trace) {
  const launcher = app.process()
  const { stderr } = launcher
  let localTime
  if (trace) {
    // Windows 的启动壳、管道和 Electron 退出事件可能相隔很久，分开记录。
    launcher.once('exit', () => wire.lifecycle('launcher-exit'))
    launcher.once('close', () => wire.lifecycle('launcher-close'))
    stderr?.once('end', () => wire.lifecycle('stderr-end'))
    app.once('close', () => wire.lifecycle('application-closed'))
  }
  // 同一行可能分成多块。主进程生成标签，渲染器的普通控制台内容不能直接进入日志。
  if (stderr) createInterface({ input: stderr }).on('line', line => {
    const hit = /^PV-LIFETIME (\d+(?:\.\d+)?) (.+)$/.exec(line)
    if (!hit) return
    const [, time, event] = hit
    console.log('PV-LIFETIME', event)
    if (trace) wire.lifecycle(event, localTime?.(Number(time)))
  })
  await app.evaluate(({ app }, trace) => {
    const note = (...args) => console.error('PV-LIFETIME', performance.now(), ...args)
    if (trace) {
      // 首次退出通常被曲库保存拦下，保存完成后的再次退出才放行。
      app.prependOnceListener('before-quit', () => note('quit-intent'))
      app.on('before-quit', event => note(event.defaultPrevented ? 'quit-deferred' : 'quit-accepted'))
      app.prependOnceListener('will-quit', () => note('will-quit-start'))
      app.once('quit', (_, code) => note('quit', code))
      process.once('exit', code => note('process-exit', code))
    }
    app.on('before-quit', () => note('before-quit'))
    app.on('will-quit', () => note('will-quit'))
    app.on('render-process-gone', (_, web, d) => note('renderer', web.id, d.reason, d.exitCode))
    app.on('child-process-gone', (_, d) => note('child', d.type, d.reason, d.exitCode))
  }, trace)
  if (!trace) return
  if (!stderr) throw Error('未连接测试主进程的生命周期管道')
  const samples = []
  for (let i = 0; i < 3; i++) {
    const start = wire.elapsed()
    const remote = await app.evaluate(() => performance.now())
    samples.push({ start, remote, end: wire.elapsed() })
  }
  localTime = mainClock(samples)
}

export async function observePvWindow(win, page, wire) {
  await win.evaluate(b => {
    const note = event => console.error('PV-LIFETIME', performance.now(), event)
    for (const event of ['close', 'closed', 'unresponsive', 'responsive'])
      b.on(event, () => note('window ' + event))
    b.webContents.once('destroyed', () => note('web-destroyed'))
    // 主进程直接接收子帧的固定事件标签。渲染调试连接断开时仍有机会核验输入是否到达。
    b.webContents.on('console-message', ({ message }) => {
      const hit = /^PV-INPUT (eExtra|modeEasy|modePro|modeMobile|cutPickClose) (keydown|keyup|mousedown|mouseup|click|change)( on| off)?$/.exec(message)
      if (hit) note('input ' + hit[1] + ' ' + hit[2] + (hit[3] ?? ''))
      const entry = /^PV-ENTRY (mousedown|mouseup|click) (button|body|other) (focused|blurred) (active|inactive)$/.exec(message)
      if (entry) note('entry ' + entry.slice(1).join(' '))
      const host = /^PV-HOST (check|confirm|open|allowed|denied|rejected|mounted|removed) (frame|back|finder|body|other) (focused|blurred)$/.exec(message)
      if (host) note('host ' + host.slice(1).join(' '))
    })
  })
  for (const [emitter, event] of [[page.context(), 'context-closed'], [page, 'page-closed']]) {
    emitter.once('close', () => {
      console.log('PV-LIFETIME', event)
      wire.lifecycle(event)
    })
  }
}

// 只在临时测试宿主创建参数通道期间观察。不启动端口，不输出曲目、工程或协议标识。
// 参数页的焦点确认和打开请求共用通道，分别记录收到请求、实际答复和原生对话框挂载。
export async function observePvHost(page) {
  await page.evaluate(() => {
    const Channel = window.MessageChannel
    const record = action => {
      const active = document.activeElement
      const target = active === document.body ? 'body' : active?.matches('.fx-parameters iframe') ? 'frame'
        : active?.matches('.fx-back') ? 'back' : active?.matches('.fx-finder input') ? 'finder' : 'other'
      console.info('PV-HOST', action, target, document.hasFocus() ? 'focused' : 'blurred')
    }
    function receive({ data, ports }) {
      const reply = ports[0]
      if (!reply || (!data?.checkEditorFocus && !data?.confirmEditorFocus && !data?.pvEditor)) return
      record(data.checkEditorFocus ? 'check' : data.confirmEditorFocus ? 'confirm' : 'open')
      // 只在本次请求附带的独立回复口观察第一次发送，所有参数原样转发。
      const send = reply.postMessage
      reply.postMessage = function (result, ...rest) {
        delete reply.postMessage
        const value = Reflect.apply(send, this, [result, ...rest])
        if (result === 'rejected') record('rejected')
        if (typeof result === 'boolean') record(result ? 'allowed' : 'denied')
        return value
      }
    }
    class HostChannel extends Channel {
      constructor() {
        super()
        this.port1.addEventListener('message', receive)
      }
    }
    const observer = new MutationObserver(changes => {
      for (const { addedNodes, removedNodes } of changes) {
        for (const node of addedNodes) if (node.matches?.('dialog.pv-editor')) record('mounted')
        for (const node of removedNodes) if (node.matches?.('dialog.pv-editor')) record('removed')
      }
    })
    function restore() {
      if (window.MessageChannel === HostChannel) window.MessageChannel = Channel
    }
    // 宿主在参数帧的加载回调里同步建立私有通道。限制观察范围，重载后也能跟踪新端口。
    function loading({ target }) {
      if (!target.matches?.('.fx-parameters iframe') || window.MessageChannel !== Channel) return
      observer.observe(target.closest('.fx-workspace'), { childList: true })
      window.MessageChannel = HostChannel
      setTimeout(restore, 0)
    }
    document.addEventListener('load', loading, true)
    window.addEventListener('pagehide', () => {
      restore()
      document.removeEventListener('load', loading, true)
      observer.disconnect()
    }, { once: true })
  })
}

// 沿用原来的两帧布局等待。在参数帧记录交接当时的焦点，不能用超时十秒后仍被选中的按钮代替。
export async function preparePvEntry(edit, trace) {
  await edit.scrollIntoViewIfNeeded()
  await edit.evaluate(async (button, trace) => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    if (!trace) return
    const events = new AbortController()
    const record = event => {
      if (!event.isTrusted) return
      const target = document.activeElement === button ? 'button' : document.activeElement === document.body ? 'body' : 'other'
      console.info('PV-ENTRY', event.type, target, document.hasFocus() ? 'focused' : 'blurred',
        navigator.userActivation.isActive ? 'active' : 'inactive')
      if (event.type === 'click') events.abort()
    }
    for (const type of ['mousedown', 'mouseup', 'click'])
      button.addEventListener(type, record, { capture: true, passive: true, signal: events.signal })
  }, trace)
}

// 每份编辑器文档只装一次观察器，随该文档卸载。不模拟操作，不拦截默认动作。
export async function observePvInput(frame) {
  await frame.evaluate(() => {
    const observe = event => {
      if (!event.isTrusted) return
      const target = event.target?.closest?.('#eExtra,#modeEasy,#modePro,#modeMobile,#cutPickClose')
      if (!target || (event.type.startsWith('key') && event.code !== 'Space')) return
      const state = event.type === 'change' && target.id === 'eExtra' ? (target.checked ? ' on' : ' off') : ''
      console.info('PV-INPUT ' + target.id + ' ' + event.type + state)
    }
    for (const type of ['keydown', 'keyup', 'mousedown', 'mouseup', 'click', 'change'])
      window.addEventListener(type, observe, { capture: true, passive: true })
  })
}
