import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { softwarePreview } from '../../src/folia/softwarePreview'
import { createFoliumHost } from '../../src/folia/foliumHost'

const config = {
  mode: 'mod:sandglint:sandglint', session: 1, paused: false, preview: true, staticMode: false, exporting: false
}

function setup(name = 'SwiftShader') {
  const host = createFoliumHost()
  host.configure(config)
  const sync = {}
  const gl = {
    getExtension: vi.fn(() => name ? { UNMASKED_RENDERER_WEBGL: 1 } : null),
    getParameter: vi.fn(() => name),
    fenceSync: vi.fn(() => sync),
    clientWaitSync: vi.fn(() => 0x911b),
    deleteSync: vi.fn(), isContextLost: vi.fn(() => false), flush: vi.fn(),
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117, TIMEOUT_EXPIRED: 0x911b
  } as const
  const budget = softwarePreview(gl, () => host.isPreview(config.mode))
  return { host, gl, budget, sync }
}

it('软件预览只检查已提交的帧，超时跳过、完成放行，重绘和退出释放旧栅栏', () => {
  const { gl, budget, sync } = setup()
  expect(budget.pixels(1040000)).toBe(384 * 384)
  expect(budget.pixels(40000)).toBe(40000)
  expect(budget.busy()).toBe(false)
  budget.presented()
  expect(budget.busy()).toBe(true)
  expect(gl.clientWaitSync).toHaveBeenCalledWith(sync, 0, 0)
  expect(gl.deleteSync).not.toHaveBeenCalled()
  gl.clientWaitSync.mockReturnValue(0x911c)
  expect(budget.busy()).toBe(false)
  budget.presented()
  budget.presented()
  budget.release()
  budget.release()
  expect(gl.deleteSync).toHaveBeenCalledTimes(3)
})

it('画布丢失后不再访问旧栅栏，等待失败也不会卡在旧帧', () => {
  const { gl, budget } = setup('llvmpipe')
  expect(setup('ANGLE (Microsoft Basic Render Driver)').budget.pixels(1040000)).toBe(384 * 384)
  budget.presented()
  gl.isContextLost.mockReturnValue(true)
  expect(budget.busy()).toBe(false)
  expect(gl.deleteSync).not.toHaveBeenCalled()
  gl.isContextLost.mockReturnValue(false)
  budget.presented()
  gl.clientWaitSync.mockReturnValue(0x911d)
  expect(budget.busy()).toBe(false)
  expect(gl.deleteSync).toHaveBeenCalledTimes(1)
})

it('不限制硬件、未知驱动、正常播放、静帧、导出、切换后的样式和已关闭的宿主', () => {
  for (const name of ['Apple M2', '']) {
    const { gl, budget } = setup(name)
    budget.presented()
    expect(gl.fenceSync).not.toHaveBeenCalled()
    expect(budget.pixels(1040000)).toBe(1040000)
  }
  const { host, budget, gl } = setup()
  budget.presented()
  for (const next of [{ preview: false }, { staticMode: true }, { exporting: true }, { mode: 'other' }]) {
    host.configure({ ...config, ...next })
    expect(budget.pixels(1040000)).toBe(1040000)
    expect(budget.busy()).toBe(false)
    budget.presented()
  }
  host.configure(config)
  host.close()
  budget.presented()
  expect(gl.fenceSync).toHaveBeenCalledTimes(1)
  expect(gl.deleteSync).toHaveBeenCalledTimes(1)
})

it('失真频道的软件预览按相同比例缩放两轴，小画布、硬件和离开预览后的画面不降采样', () => {
  const mode = 'mod:signal-channel:signal-channel'
  const { host, gl } = setup('llvmpipe')
  const preview = softwarePreview(gl, () => host.isPreview(mode))
  expect(preview.limited()).toBe(false)
  host.configure({ ...config, mode })
  expect(preview.limited()).toBe(true)
  expect(preview.scale(204, 160, 1.25)).toBe(1.25)
  for (const [w, h] of [[801, 451], [451, 801], [1040, 690]]) {
    const ratio = preview.scale(w, h, 1.75)
    expect(w * ratio * h * ratio).toBeCloseTo(384 * 384)
  }
  for (const next of [{ staticMode: true }, { exporting: true }, { preview: false }]) {
    host.configure({ ...config, mode, ...next })
    expect(preview.scale(801, 451, 1.75)).toBe(1.75)
    expect(preview.limited()).toBe(false)
  }
  expect(setup('Apple M2').budget.scale(801, 451, 2)).toBe(2)
  expect(setup('').budget.scale(801, 451, 2)).toBe(2)
})

it('适配实际社区渲染器，保留暂停和重绘通路并在释放时清理', async () => {
  const startup = '../../src/folia/visualizerStartup.mjs'
  const { adaptVisualizerStartup } = await import(startup)
  const path = 'third-party/folia/mods/community/sandglint/vendor/sandglint-engine.mjs'
  const code = adaptVisualizerStartup(readFileSync(path, 'utf8'), path)
  expect(code).toContain('playing && !dirty && !redraw && renderer.busy()')
  expect(code).toContain('preview.release(); clear()')
  expect(code).toContain('frame++; preview.presented()')
  expect(code).toContain('root.classList.add("is-on", "is-ready", "is-content", "is-painted")')
})
