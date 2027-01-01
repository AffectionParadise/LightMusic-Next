import { afterEach, expect, it, vi } from 'vitest'
import { pausedFrames, setSoftwarePlayback } from '../../src/folia/pixiPausedFrames'

afterEach(() => {
  setSoftwarePlayback(false)
  vi.unstubAllGlobals()
})

it('旧子帧先报脱离时重新核验新画布，不能将脱离或其他异常记作已绘制', async () => {
  const helper = '../helpers/folia-gpu.mjs'
  const { hasStageDraw } = await import(helper)
  const frameElement = vi.fn()
    .mockRejectedValueOnce(Error('frame.frameElement: Frame has been detached.'))
    .mockRejectedValueOnce(Error('读取文档失败'))
    .mockResolvedValue({ evaluate: () => true, dispose: vi.fn() })
  const child = {
    isDetached: () => false, frameElement,
    evaluate: vi.fn().mockRejectedValueOnce(Error('frame.evaluate: Execution context was destroyed, most likely because of a navigation'))
      .mockResolvedValue(true)
  }
  const host = { evaluate: () => false, childFrames: () => [child] }
  expect(await hasStageDraw(host)).toBe(false)
  await expect(hasStageDraw(host)).rejects.toThrow('读取文档失败')
  expect(await hasStageDraw(host)).toBe(false)
  expect(await hasStageDraw(host)).toBe(true)
})

function driver() {
  const callbacks = new Map<number, FrameRequestCallback>()
  let next = 0
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    callbacks.set(++next, cb)
    return next
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id))
  const tick = () => {
    const list = Array.from(callbacks.values())
    callbacks.clear()
    for (const callback of list) callback(0)
  }
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 0x9117 as const,
    TIMEOUT_EXPIRED: 0x911b as const,
    clientWaitSync: vi.fn(() => 0x911a),
    deleteSync: vi.fn(),
    fenceSync: vi.fn(() => ({} as WebGLSync)),
    flush: vi.fn()
  }
  const canvas = { isConnected: true, dataset: {} as DOMStringMap }
  const frames = pausedFrames()
  setSoftwarePlayback(true)
  return { frames, gl, canvas, tick, callbacks }
}

it('软件绘制合并同一帧定位，前一帧未完成时只等待，不堆积旧画面', () => {
  const { frames, gl, canvas, tick, callbacks } = driver()
  let time = 1
  const rendered: number[] = []
  const request = () => frames.request(canvas, gl, () => { rendered.push(time) })
  request()
  time = 3
  request()
  expect(callbacks.size).toBe(1)
  tick()
  expect(rendered).toEqual([3])
  expect(gl.flush).toHaveBeenCalledTimes(1)
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  time = 7
  request()
  tick()
  expect(gl.clientWaitSync).toHaveBeenCalledWith(gl.fenceSync.mock.results[0].value, 0, 0)
  expect(rendered).toEqual([3])
  expect(canvas.dataset.lmPending).toBe('')
  time = 2
  request()
  tick()
  expect(rendered).toEqual([3, 2])
  expect(canvas.dataset.lmPending).toBeUndefined()
  frames.cancel()
  expect(gl.deleteSync).toHaveBeenCalledTimes(2)
})

it('恢复、切换和卸载会取消未绘制的帧，释放一次同步对象', () => {
  const { frames, gl, canvas, tick, callbacks } = driver()
  const draw = vi.fn()
  frames.request(canvas, gl, draw)
  tick()
  frames.request(canvas, gl, draw)
  frames.cancel()
  frames.cancel()
  expect(callbacks.size).toBe(0)
  expect(gl.deleteSync).toHaveBeenCalledTimes(1)
  expect(canvas.dataset.lmPending).toBeUndefined()
  frames.request(canvas, gl, draw)
  canvas.isConnected = false
  tick()
  expect(draw).toHaveBeenCalledTimes(1)
})

it('没有同步扩展仍提交暂停帧，硬件和导出路径保持立即绘制', () => {
  const { frames, gl, canvas, tick, callbacks } = driver()
  const draw = vi.fn()
  frames.request(canvas, undefined, draw)
  tick()
  expect(draw).toHaveBeenCalledTimes(1)
  setSoftwarePlayback(false)
  frames.request(canvas, gl, draw)
  frames.request(canvas, gl, draw)
  expect(draw).toHaveBeenCalledTimes(3)
  expect(gl.fenceSync).not.toHaveBeenCalled()
  expect(callbacks.size).toBe(0)
})

it('WebGL2 上下文丢失后，只有恢复并重新绘制的可见画布通过舞台检查', async () => {
  const helper = '../helpers/folia-gpu.mjs'
  const { monitor, hasStageDraw } = await import(helper)
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 64, clientHeight: 32, closest: () => null, checkVisibility: () => true
  })
  class Context {
    canvas = canvas
    lost = false
    getExtension() { return null }
    isContextLost() { return this.lost }
    drawArrays() {}
  }
  vi.stubGlobal('window', {})
  vi.stubGlobal('WebGLRenderingContext', class {})
  vi.stubGlobal('WebGL2RenderingContext', Context)
  vi.stubGlobal('document', { getElementById: () => ({ querySelectorAll: () => [canvas] }) })
  const host = {
    evaluate: (fn: (main: boolean) => boolean, main: boolean) => fn(main),
    childFrames: () => []
  }
  monitor()
  const gl = new Context()
  gl.drawArrays()
  expect(await hasStageDraw(host)).toBe(true)
  gl.lost = true
  // 驱动已失效、丢失事件尚未送达时也不能沿用上一次有效绘制。
  expect.soft(await hasStageDraw(host)).toBe(false)
  canvas.dispatchEvent(new Event('webglcontextlost'))
  gl.drawArrays()
  expect.soft(await hasStageDraw(host)).toBe(false)
  gl.lost = false
  expect.soft(await hasStageDraw(host)).toBe(false)
  gl.drawArrays()
  expect(await hasStageDraw(host)).toBe(true)
})
