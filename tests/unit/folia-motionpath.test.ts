import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const startup = '../../src/folia/visualizerStartup.mjs'
const file = 'third-party/folia/mods/lizi/lizi-629-motionpath/stage.mjs'

// 从实际内嵌文档取出尺寸事件、启动定时器和帧循环。用独立时钟分开任务和绘制机会。
async function motion(fail = false) {
  const { adaptVisualizerStartup } = await import(startup)
  const source = adaptVisualizerStartup(readFileSync(file, 'utf8'), file.replaceAll('/', '\\'))
  const html: string = JSON.parse(source.slice(source.indexOf('export default ') + 15).trim().replace(/;$/, ''))
  const flags = html.match(/var GL_OK = false[^;]*;/)?.[0]
  const resize = html.match(/addEventListener\("resize", function \(\) \{[\s\S]*?\n\}\);/)?.[0]
  const loop = html.slice(html.indexOf('function tick(now)'), html.lastIndexOf('})();'))
  expect(flags && resize && loop).toBeTruthy()
  const effects: string[] = []
  let tick: (time: number) => void
  let timer: () => void
  let onResize: () => void
  let width = 0
  const noop = () => {}
  runInNewContext(`${flags}
    ${resize}
    function initGL() {
      trace('init');
      if (fail) throw Error('WebGL');
      resizeGL();
      GL_OK = true;
    }
    ${loop}`, {
    fail, trace: (value: string) => effects.push(value),
    addEventListener: (_: string, callback: () => void) => { onResize = callback },
    setTimeout: (callback: () => void) => { timer = callback },
    requestAnimationFrame: (callback: (time: number) => void) => {
      if (callback.name === 'tick') tick = callback
      else callback(0)
    },
    T: 0, S: { t: 0, playing: true, frames: 0 }, lastNow: 0, curIdx: -1, idxAt: () => -1,
    performance: { now: () => 0 }, bgShow: true,
    measure: () => { width++ },
    resizeGL: () => effects.push('size ' + width),
    renderGL: () => effects.push('draw'),
    updateFallback: () => effects.push('text'),
    applyFallbackBg: () => effects.push('background'),
    errLog: (error: Error) => effects.push(error.message),
    updateCamera: noop, updateAmbient: noop, updateGrowers: noop, updateLine: noop,
    updateRetired: noop, updateIdle: noop, updateHud: noop
  })
  return { effects, tick: (time: number) => tick(time), timer: () => timer(), resize: () => onResize() }
}

it('运动路径首次创建缓冲和批量缩放时同帧提交画面', async () => {
  const model = await motion()
  model.tick(16)
  model.timer()
  model.resize()
  expect(model.effects.splice(0)).toEqual(['background'])
  model.tick(220)
  expect(model.effects.splice(0)).toEqual(['init', 'size 1', 'draw'])
  for (let i = 0; i < 4; i++) model.resize()
  expect(model.effects).toEqual([])
  model.tick(420)
  model.tick(437)
  expect(model.effects).toEqual(['size 5', 'draw', 'draw'])
})

it('运动路径初始化失败后仍可用文字后备和背景重排', async () => {
  const model = await motion(true)
  model.timer()
  model.tick(73)
  model.resize()
  model.tick(90)
  expect(model.effects).toEqual(['init', 'WebGL', 'text', 'background'])
})
