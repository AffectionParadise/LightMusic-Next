import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

const startup = '../../src/folia/visualizerStartup.mjs'
const modules = [
  ['node_modules/pixi.js/lib/rendering/renderers/gl/shader/program/getMaxFragmentPrecision.mjs',
    'let maxFragmentPrecision', 'export {', 'getMaxFragmentPrecision'],
  ['third-party/folia/mods/visualizer52hz/vendor/pixi.min.mjs', 'let _s;', 'function qp(', 'Kp'],
  ['third-party/folia/mods/community/huajian/vendor/pixi.min.mjs', 'let _s;', 'function qp(', 'Kp'],
  ['third-party/folia/mods/community/wenflash/vendor/wenflash-engine.mjs', 'let sc;', 'function Pw(', 'kw']
]

it.each(modules)('精度探针在查询后释放，重复请求直接使用缓存 %s', async (file, from, to, fn) => {
  const { adaptVisualizerStartup } = await import(startup)
  const code = adaptVisualizerStartup(readFileSync(file, 'utf8'), file)
  const start = code.indexOf(from)
  const end = code.indexOf(to, start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  for (const precision of [0, 23]) {
    const loseContext = vi.fn()
    const getTestContext = vi.fn(() => ({
      getShaderPrecisionFormat: () => ({ precision }),
      getExtension: (name: string) => name === 'WEBGL_lose_context' && { loseContext }
    }))
    const adapter = { get: () => ({ createCanvas: () => ({ getContext: getTestContext }) }) }
    const query = runInNewContext(code.slice(start, end) + '\n' + fn, {
      getTestContext, j: adapter, qe: adapter
    })
    expect(query()).toBe(precision ? 'highp' : 'mediump')
    expect(query()).toBe(precision ? 'highp' : 'mediump')
    expect(getTestContext).toHaveBeenCalledTimes(1)
    expect(loseContext).toHaveBeenCalledTimes(1)
  }
})
