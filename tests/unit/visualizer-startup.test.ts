import { expect, it } from 'vitest'

const startup = '../../src/folia/visualizerStartup.mjs'
const patch = '../../src/folia/visualizerPatch.mjs'

it('启动补丁只接受唯一锚点并按原文写入替换内容', async () => {
  const { once } = await import(patch)
  expect(once('a[draw]b', '[draw]', '$&$1')).toBe('a$&$1b')
  for (const [source, anchor] of [['', 'x'], ['draw', ''], ['drawdraw', 'draw'], ['aaa', 'aa']]) {
    expect(() => once(source, anchor, 'next')).toThrow('Folia renderer changed')
  }
})

it('启动路由保留无关模组，对失配的压缩库和月面引擎拒绝打半份补丁', async () => {
  const { adaptVisualizerStartup } = await import(startup)
  expect(adaptVisualizerStartup('untouched', 'third-party/folia/mods/other/client.mjs')).toBeUndefined()
  for (const file of [
    'third-party/folia/mods/community/huajian/vendor/pixi.min.mjs',
    'third-party/folia/mods/community/moonfall/vendor/moonfall-engine.mjs',
    'third-party/folia/mods/visualizer52hz/vendor/pixi.min.mjs'
  ]) {
    expect(() => adaptVisualizerStartup('', file.replaceAll('/', '\\')), file).toThrow()
  }
})
