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
  const { stderr } = app.process()
  let localTime
  // 同一行可能分成多块。主进程生成标签，渲染器的普通控制台内容不能直接进入日志。
  if (stderr) createInterface({ input: stderr }).on('line', line => {
    const hit = /^PV-LIFETIME (\d+(?:\.\d+)?) (.+)$/.exec(line)
    if (!hit) return
    const [, time, event] = hit
    console.log('PV-LIFETIME', event)
    if (trace) wire.lifecycle(event, localTime?.(Number(time)))
  })
  await app.evaluate(({ app }) => {
    const note = (...args) => console.error('PV-LIFETIME', performance.now(), ...args)
    app.on('before-quit', () => note('before-quit'))
    app.on('will-quit', () => note('will-quit'))
    app.on('render-process-gone', (_, web, d) => note('renderer', web.id, d.reason, d.exitCode))
    app.on('child-process-gone', (_, d) => note('child', d.type, d.reason, d.exitCode))
  })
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
      const hit = /^PV-INPUT (eExtra|modeEasy|modePro|modeMobile) (keydown|keyup|mousedown|mouseup|click|change)( on| off)?$/.exec(message)
      if (hit) note('input ' + hit[1] + ' ' + hit[2] + (hit[3] ?? ''))
    })
  })
  for (const [emitter, event] of [[page.context(), 'context-closed'], [page, 'page-closed']]) {
    emitter.once('close', () => {
      console.log('PV-LIFETIME', event)
      wire.lifecycle(event)
    })
  }
}

// 每份编辑器文档只装一次观察器，随该文档卸载。不模拟操作，不拦截默认动作。
export async function observePvInput(frame) {
  await frame.evaluate(() => {
    const observe = event => {
      if (!event.isTrusted) return
      const target = event.target?.closest?.('#eExtra,#modeEasy,#modePro,#modeMobile')
      if (!target || (event.type.startsWith('key') && event.code !== 'Space')) return
      const state = event.type === 'change' && target.id === 'eExtra' ? (target.checked ? ' on' : ' off') : ''
      console.info('PV-INPUT ' + target.id + ' ' + event.type + state)
    }
    for (const type of ['keydown', 'keyup', 'mousedown', 'mouseup', 'click', 'change'])
      window.addEventListener(type, observe, { capture: true, passive: true })
  })
}
