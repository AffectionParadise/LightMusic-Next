import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setSoftwarePlayback } from '../../src/folia/pixiPausedFrames'
import {
  cachedSegments, deferMultisampling, huajianResources, initialMachiQuality,
  retireContext, ScenePacer, SoftwareFrames, shaderBatches, softwareSceneRatio, virtualMachiStart
} from '../../src/folia/retireContext'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  setSoftwarePlayback(false)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function graphics() {
  const loseContext = vi.fn()
  const gl = {
    isContextLost: vi.fn(() => false),
    fenceSync: vi.fn((): WebGLSync | null => ({} as WebGLSync)),
    flush: vi.fn(),
    isSync: vi.fn(() => false),
    deleteSync: vi.fn(),
    clientWaitSync: vi.fn(() => 1),
    TIMEOUT_EXPIRED: 0,
    WAIT_FAILED: -1,
    SYNC_GPU_COMMANDS_COMPLETE: 2,
    getExtension: vi.fn(() => ({ loseContext }))
  }
  return { gl, context: gl as unknown as WebGL2RenderingContext, loseContext }
}

it('keeps the outgoing Three context off the critical path until its commands complete', () => {
  const { gl, context, loseContext } = graphics()
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  retireContext(context)
  expect(gl.flush).toHaveBeenCalledOnce()
  expect(gl.clientWaitSync).not.toHaveBeenCalled()
  vi.advanceTimersByTime(64)
  expect(gl.clientWaitSync).toHaveBeenCalledWith(gl.fenceSync.mock.results[0].value, 0, 0)
  expect(loseContext).not.toHaveBeenCalled()
  vi.advanceTimersByTime(64)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  expect(loseContext).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('waits for shader linking before disposing a scene interrupted during warmup', () => {
  const { context, loseContext } = graphics()
  const isReady = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  const dispose = vi.fn()
  retireContext(context, { programs: [{ isReady }], dispose })
  vi.advanceTimersByTime(64)
  expect(dispose).not.toHaveBeenCalled()
  expect(loseContext).not.toHaveBeenCalled()
  vi.advanceTimersByTime(64)
  expect(dispose).toHaveBeenCalledOnce()
  expect(loseContext).not.toHaveBeenCalled()
  vi.advanceTimersByTime(64)
  expect(dispose).toHaveBeenCalledBefore(loseContext)
  expect(vi.getTimerCount()).toBe(0)
})

it('checks the GL commands submitted by the disposer without keeping the scene alive', () => {
  const { gl, context, loseContext } = graphics()
  const dispose = vi.fn(() => gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED))
  retireContext(context, { programs: [], dispose })
  vi.advanceTimersByTime(128)
  expect(dispose).toHaveBeenCalledOnce()
  expect(gl.fenceSync).toHaveBeenCalledTimes(2)
  expect(gl.flush).toHaveBeenCalledTimes(2)
  expect(loseContext).not.toHaveBeenCalled()
  vi.advanceTimersByTime(64)
  expect(gl.deleteSync).toHaveBeenCalledTimes(2)
  expect(dispose).toHaveBeenCalledOnce()
  expect(loseContext).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('does not start a second timeout or force loss when the deletion fence fails', () => {
  for (const failure of ['absent', 'failed', 'timeout', 'lost']) {
    const { gl, context, loseContext } = graphics()
    const dispose = vi.fn(() => {
      if (failure === 'absent') gl.fenceSync.mockReturnValueOnce(null)
      if (failure === 'failed') gl.clientWaitSync.mockReturnValue(gl.WAIT_FAILED)
      if (failure === 'timeout') gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
      if (failure === 'lost') gl.isContextLost.mockReturnValue(true)
    })
    const readyAt = performance.now() + 4000
    const isReady = () => performance.now() >= readyAt
    retireContext(context, { programs: [{ isReady }], dispose })
    vi.advanceTimersByTime(5200)
    expect(dispose).toHaveBeenCalledOnce()
    expect(loseContext).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  }
})

it('drops scene references once even when the driver stalls or loses the context', () => {
  for (const lost of [false, true]) {
    const { gl, context, loseContext } = graphics()
    const dispose = vi.fn()
    retireContext(context, { programs: [{ isReady: () => false }], dispose })
    gl.isContextLost.mockReturnValue(lost)
    vi.advanceTimersByTime(5200)
    expect(dispose).toHaveBeenCalledOnce()
    expect(loseContext).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  }
})

it('does not poll forever or force a loss when a driver stops responding', () => {
  const { gl, context, loseContext } = graphics()
  gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
  retireContext(context)
  vi.advanceTimersByTime(5200)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  expect(loseContext).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('stops waiting if the driver loses the canvas before teardown', () => {
  const { gl, context, loseContext } = graphics()
  retireContext(context)
  gl.isContextLost.mockReturnValue(true)
  vi.advanceTimersByTime(1000)
  expect(gl.clientWaitSync).not.toHaveBeenCalled()
  expect(loseContext).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('shares the Huajian precision probe and cancels disposal on fast re-entry', () => {
  const { context, loseContext } = graphics()
  const probe = vi.fn(() => context)
  const first = huajianResources(probe)
  const second = huajianResources(probe)
  first.dispose()
  first.dispose()
  vi.advanceTimersByTime(500)
  expect(probe).not.toHaveBeenCalled()
  second.dispose()
  vi.advanceTimersByTime(300)
  const third = huajianResources(probe)
  vi.advanceTimersByTime(500)
  expect(loseContext).not.toHaveBeenCalled()
  third.dispose()
  vi.advanceTimersByTime(401)
  expect(probe).toHaveBeenCalledOnce()
  expect(loseContext).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('releases the Huajian probe after failed startup or a throwing scene disposer', () => {
  const { context, loseContext } = graphics()
  const startup = huajianResources(() => context)
  startup.dispose()
  vi.advanceTimersByTime(400)
  expect(loseContext).toHaveBeenCalledOnce()
  const mounted = huajianResources(() => context)
  const destroy = vi.fn()
  mounted.defer(destroy)
  mounted.defer(() => { throw Error('failed scene teardown') })
  expect(() => mounted.dispose()).toThrow('failed scene teardown')
  mounted.dispose()
  vi.advanceTimersByTime(400)
  expect(destroy).toHaveBeenCalledOnce()
  expect(loseContext).toHaveBeenCalledTimes(2)
})

it('probes again after a context loss, a failed creation or expiry, but not for rapid switches', async () => {
  vi.resetModules()
  const { stageMode } = await import('../../src/folia/graphics')
  const { context, loseContext } = graphics()
  const getContext = vi.fn((): WebGL2RenderingContext | null => context)
  const target = new EventTarget()
  vi.stubGlobal('document', Object.assign(target, { createElement: () => ({ getContext }) }))
  expect(stageMode('partita')).toBe('partita')
  expect(getContext).not.toHaveBeenCalled()
  expect(stageMode('diorama')).toBe('diorama')
  expect(stageMode('diorama')).toBe('diorama')
  expect(getContext).toHaveBeenCalledOnce()
  target.dispatchEvent(new Event('webglcontextlost'))
  getContext.mockReturnValueOnce(null)
  expect(stageMode('diorama')).toBe('partita')
  expect(stageMode('diorama')).toBe('diorama')
  vi.advanceTimersByTime(10001)
  expect(stageMode('diorama')).toBe('diorama')
  expect(getContext).toHaveBeenCalledTimes(4)
  expect(loseContext).toHaveBeenCalledTimes(3)
})

it('只有当前嵌入场景可回报软件绘制能力，失效、切走和硬件路径仍走原探测', async () => {
  vi.resetModules()
  const { stageMode, embeddedContext } = await import('../../src/folia/graphics')
  const source = {} as Window
  const target = 'mod:lizi-552-rainpavilion:stage'
  const frame = { contentWindow: source, dataset: {} as Record<string,string>, checkVisibility: vi.fn(() => true) }
  const getContext = vi.fn(() => null)
  const doc = {
    querySelectorAll: () => [frame],
    querySelector: () => frame.dataset.lmGl2 === 'live' ? frame : null,
    createElement: () => ({ getContext })
  }
  vi.stubGlobal('document', doc)
  embeddedContext({ source: null, data: { lmEmbeddedGL2: true } })
  embeddedContext({ source: {} as Window, data: { lmEmbeddedGL2: true } })
  embeddedContext({ source, data: { lmEmbeddedGL2: 'true' } })
  expect(stageMode(target, true)).toBe('partita')
  embeddedContext({ source, data: { lmEmbeddedGL2: true } })
  expect(stageMode(target, true)).toBe(target)
  expect(getContext).toHaveBeenCalledOnce()
  expect(stageMode(target, false)).toBe('partita')
  expect(stageMode('diorama', true)).toBe('partita')
  frame.checkVisibility.mockReturnValueOnce(false)
  expect(stageMode(target, true)).toBe('partita')
  embeddedContext({ source, data: { lmEmbeddedGL2: false } })
  expect(stageMode(target, true)).toBe('partita')
})

it('uses a recent live Three canvas instead of allocating a second context for detection', async () => {
  vi.resetModules()
  const { prepareScene, stageMode, coldMachi, markMachiDrawn } = await import('../../src/folia/graphics')
  const { gl, context } = graphics()
  const canvas = { dataset: {} }
  Object.assign(gl, { canvas })
  const createElement = vi.fn(() => ({ getContext: () => null }))
  const target = new EventTarget()
  vi.stubGlobal('document', Object.assign(target, { createElement }))
  const renderer = {
    getContext: () => context,
    extensions: { has: vi.fn(() => false) },
    capabilities: { getMaxAnisotropy: vi.fn(() => 0) }
  }
  prepareScene(renderer, 'machi')
  expect(coldMachi('A')).toBe(true)
  markMachiDrawn('A')
  expect(coldMachi('A')).toBe(false)
  expect(coldMachi('B')).toBe(true)
  expect(renderer.extensions.has).toHaveBeenCalledWith('KHR_parallel_shader_compile')
  expect(renderer.capabilities.getMaxAnisotropy).toHaveBeenCalledOnce()
  expect(canvas.dataset).toEqual({ foliaScene: 'machi' })
  vi.advanceTimersByTime(9400)
  prepareScene(renderer, 'diorama')
  vi.advanceTimersByTime(9000)
  expect(stageMode('diorama')).toBe('diorama')
  expect(createElement).not.toHaveBeenCalled()
  target.dispatchEvent(new Event('webglcontextlost'))
  expect(coldMachi('A')).toBe(true)
  expect(stageMode('diorama')).toBe('partita')
  prepareScene(renderer, 'diorama')
  gl.isContextLost.mockReturnValue(true)
  prepareScene(renderer, 'machi')
  expect(renderer.capabilities.getMaxAnisotropy).toHaveBeenCalledTimes(3)
  expect(stageMode('diorama')).toBe('partita')
  expect(createElement).toHaveBeenCalledTimes(2)
})

it('checks a shared shader once and preserves full failure diagnostics even if a lookup throws', async () => {
  const { prepareUniforms } = await import('../../src/folia/graphics')
  const { gl, context } = graphics()
  const getProgramParameter = vi.fn(() => true)
  Object.assign(gl, { LINK_STATUS: 1, getProgramParameter })
  const renderer = { getContext: () => context, debug: { checkShaderErrors: true } }
  const getUniforms = vi.fn(() => renderer.debug.checkShaderErrors)
  const program = { program: {} as WebGLProgram, getUniforms }
  prepareUniforms(renderer, program)
  prepareUniforms(renderer, program)
  expect(getProgramParameter).toHaveBeenCalledExactlyOnceWith(program.program, 1)
  expect(getUniforms).toHaveReturnedWith(false)
  expect(renderer.debug.checkShaderErrors).toBe(true)
  getProgramParameter.mockReturnValueOnce(false)
  prepareUniforms(renderer, { ...program })
  expect(getUniforms).toHaveLastReturnedWith(true)
  const retry = { ...program }
  getUniforms.mockImplementationOnce(() => { throw Error('interrupted') })
  expect(() => prepareUniforms(renderer, retry)).toThrow('interrupted')
  expect(renderer.debug.checkShaderErrors).toBe(true)
  renderer.debug.checkShaderErrors = false
  prepareUniforms(renderer, retry)
  expect(renderer.debug.checkShaderErrors).toBe(false)
  gl.isContextLost.mockReturnValue(true)
  prepareUniforms(renderer, { ...program })
  expect(getUniforms).toHaveBeenCalledTimes(4)
})

it('only defers multisampling on rapid changes during adaptive playback', async () => {
  vi.resetModules()
  const { stageMode, browsingScenes } = await import('../../src/folia/graphics')
  const live = { tuning: { quality: { adaptive: true } } }
  stageMode('machi')
  expect(deferMultisampling(live, 4, browsingScenes())).toBe(false)
  vi.advanceTimersByTime(1000)
  stageMode('partita')
  stageMode('machi')
  expect(deferMultisampling(live, 4, browsingScenes())).toBe(true)
  expect(deferMultisampling(live, 0, true)).toBe(false)
  expect(deferMultisampling({ ...live, previewMode: true }, 4, true)).toBe(false)
  expect(deferMultisampling({ ...live, paused: true }, 4, true)).toBe(false)
  expect(deferMultisampling({ ...live, staticMode: true }, 4, true)).toBe(false)
  expect(deferMultisampling({ tuning: { quality: { adaptive: false } } }, 4, true)).toBe(false)
  vi.advanceTimersByTime(2000)
  expect(browsingScenes()).toBe(false)
})

it('reuses word splits only within the current Huajian mount and unchanged line', () => {
  const split = vi.fn((line: { fullText: string; wordSegments?: number[] }) => line.fullText.split(' '))
  const segment = cachedSegments(split)
  const line = { fullText: 'one two', wordSegments: [1] }
  expect(segment(line)).toEqual(['one', 'two'])
  expect(segment(line)).toBe(segment(line))
  expect(split).toHaveBeenCalledOnce()
  line.fullText = 'new text'
  expect(segment(line)).toEqual(['new', 'text'])
  line.wordSegments = [2]
  segment(line)
  cachedSegments(split)(line)
  expect(split).toHaveBeenCalledTimes(4)
})

it('limits adaptive startup to live virtual GPUs and respects manual quality', () => {
  const getParameter = vi.fn(() => 'ANGLE Metal Renderer: Apple Paravirtual device')
  const gl = { getParameter, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }) } as unknown as WebGL2RenderingContext
  const options = { tuning: { quality: { adaptive: true } } }
  expect(virtualMachiStart(gl, { ...options, paused: true })).toBe(false)
  expect(virtualMachiStart(gl, { ...options, staticMode: true })).toBe(false)
  expect(virtualMachiStart(gl, { ...options, previewMode: true })).toBe(false)
  expect(virtualMachiStart(gl, { tuning: { quality: { adaptive: false } } })).toBe(false)
  expect(getParameter).not.toHaveBeenCalled()
  expect(virtualMachiStart(gl, options)).toBe(true)
  getParameter.mockReturnValueOnce('ANGLE Metal Renderer: Apple M4')
  expect(virtualMachiStart(gl, options)).toBe(false)
  getParameter.mockReturnValueOnce('NVIDIA GeForce RTX')
  expect(virtualMachiStart(gl, options)).toBe(false)
  expect(virtualMachiStart({ getExtension: () => null } as unknown as WebGL2RenderingContext, options)).toBe(false)
})

it('defers shadow and reflection passes without changing resolution or saved Machi quality', () => {
  const original = Object.freeze({ shadowMapSize: 1024, reflectionScale: 0.3, pixelRatio: 0.75 })
  expect(initialMachiQuality(original, 7)).toEqual({ shadowMapSize: 0, reflectionScale: 0, pixelRatio: 0.75 })
  expect(initialMachiQuality(original, 0)).toBe(original)
})

it('restores normal Machi quality once and does not override an intervening user change', () => {
  const pacer = new ScenePacer()
  pacer.startWarmup(7)
  const start = performance.now()
  expect(pacer.finishWarmup(start + 1999, 7)).toBe(false)
  expect(pacer.finishWarmup(start + 2000, 7)).toBe(true)
  expect(pacer.finishWarmup(start + 3000, 7)).toBe(false)
  pacer.startWarmup(7)
  expect(pacer.finishWarmup(start + 10, 0)).toBe(false)
  expect(pacer.finishWarmup(start + 3000, 1)).toBe(false)
})

it('limits virtual Machi compilation by new programs, not by mesh count, and flushes only once', () => {
  const ids = [0, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  const submitted: number[] = []
  const finish = vi.fn()
  const next = shaderBatches(ids, () => new Set(submitted).size,
    (traverse) => traverse((id) => submitted.push(id)), finish)
  expect(next(false)).toBe(true)
  expect(submitted).toEqual(ids.slice(0, 7))
  expect(finish).not.toHaveBeenCalled()
  // 取消后，辅助程序的定时器均不得提交剩余项。
  vi.advanceTimersByTime(10000)
  expect(submitted).toHaveLength(7)
  expect(next(true)).toBe(true)
  expect(submitted).toEqual(ids)
  expect(next(false)).toBe(false)
  expect(finish).toHaveBeenCalledOnce()
})

it('prepares post processing once for a scene without visible materials', () => {
  const finish = vi.fn()
  const submit = vi.fn()
  const next = shaderBatches([], () => 0, submit, finish)
  expect(next(false)).toBe(true)
  expect(next(true)).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  expect(finish).toHaveBeenCalledOnce()
})

it('does not submit extra Machi frames when the GPU is busy and releases the fence on unmount', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  expect(pacer.ready(context, 0)).toBe(true)
  pacer.submitted(context, 0)
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  expect(pacer.ready(context, 33)).toBe(false)
  expect(gl.clientWaitSync).toHaveBeenCalledWith(gl.fenceSync.mock.results[0].value, 0, 0)
  expect(pacer.ready(context, 66)).toBe(true)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  pacer.submitted(context, 66)
  pacer.clear(context)
  pacer.clear(context)
  expect(gl.deleteSync).toHaveBeenCalledTimes(2)
})

it('allows a one-off refresh after a pause or seek clears a busy Machi frame', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
  pacer.submitted(context, 1)
  expect(pacer.ready(context, 30)).toBe(false)
  pacer.refresh(context)
  expect(gl.flush).not.toHaveBeenCalled()
  expect(pacer.ready(context, 31)).toBe(true)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  expect(gl.clientWaitSync).toHaveBeenCalledOnce()
})

it('町景低核软件绘制在重帧后交还时间给字幕，首绘与长时间暂停不附加等待', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  setSoftwarePlayback(true)
  pacer.submitted(context, 0, { dataset: {} })
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  expect(pacer.readyForScene(context, 90, 4)).toBe(false)
  expect(pacer.readyForScene(context, 280, 4)).toBe(true)
  pacer.submitted(context, 280)
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  expect(pacer.readyForScene(context, 320, 4)).toBe(false)
  pacer.refresh(context)
  expect(pacer.readyForScene(context, 700, 4)).toBe(false)
  expect(pacer.readyForScene(context, 799, 4)).toBe(false)
  expect(pacer.readyForScene(context, 800, 4)).toBe(true)
  pacer.submitted(context, 801)
  expect(pacer.readyForScene(context, 5555, 4)).toBe(true)
  expect(gl.deleteSync).toHaveBeenCalledTimes(3)
  pacer.submitted(context, 6000)
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  expect(pacer.readyForScene(context, 6050, 8)).toBe(false)
  pacer.refresh(context)
  expect(pacer.readyForScene(context, 6300, 8)).toBe(true)
})

it('低核场景遇到失效栅栏时立即恢复，不把驱动错误记作长帧', () => {
  setSoftwarePlayback(true)
  for (const failure of ['失效', '等待失败']) {
    const { gl, context } = graphics()
    const pacer = new ScenePacer()
    pacer.submitted(context, 10)
    gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
    expect(pacer.readyForScene(context, 210, 4)).toBe(false)
    if (failure === '等待失败') gl.clientWaitSync.mockReturnValueOnce(gl.WAIT_FAILED)
    else gl.isSync.mockReturnValueOnce(false)
    expect(pacer.readyForScene(context, 520, 4)).toBe(true)
    expect(gl.deleteSync).toHaveBeenCalledOnce()
    expect(pacer.readyForScene(context, 521, 4)).toBe(true)
  }
})

it('町景软件绘制期间连续定位不冲掉栅栏，最新画面只补交一次', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  setSoftwarePlayback(true)
  pacer.submitted(context, 1)
  expect(gl.flush).toHaveBeenCalledOnce()
  gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
  for (let i = 1; i <= 28; i++) {
    pacer.refresh(context)
    expect(pacer.ready(context, i * 10)).toBe(false)
  }
  expect(gl.deleteSync).not.toHaveBeenCalled()
  gl.clientWaitSync.mockReturnValueOnce(1)
  expect(pacer.ready(context, 301)).toBe(true)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  pacer.submitted(context, 302)
  pacer.refresh(context)
  pacer.clear(context)
  expect(gl.deleteSync).toHaveBeenCalledTimes(2)
})

it('町景软件首帧不在普通栅栏时限内提前就绪，切换、丢失与卸载清理等待标记', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  const canvas = { dataset: {} as DOMStringMap }
  gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
  pacer.submitted(context, 0, canvas)
  expect(canvas.dataset.lmPending).toBeUndefined()
  pacer.clear(context)
  setSoftwarePlayback(true)
  pacer.submitted(context, 1, canvas)
  pacer.refresh(context)
  expect(pacer.ready(context, 2200)).toBe(false)
  expect(canvas.dataset.lmPending).toBe('machi')
  gl.clientWaitSync.mockReturnValueOnce(1)
  expect(pacer.ready(context, 2300)).toBe(true)
  expect(canvas.dataset.lmPending).toBeUndefined()
  pacer.submitted(context, 2400, canvas)
  pacer.clear(context)
  expect(canvas.dataset.lmPending).toBeUndefined()
  pacer.submitted(context, 2500, canvas)
  gl.isContextLost.mockReturnValue(true)
  expect(pacer.ready(context, 2550)).toBe(false)
  expect(canvas.dataset.lmPending).toBeUndefined()
  expect(gl.deleteSync).toHaveBeenCalledTimes(3)
})

it('软件重帧结束时仅让出一次机会，短帧和空闲后的首次唤醒仍能立即绘制', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  setSoftwarePlayback(true)
  expect(softwareSceneRatio(0.5, 4)).toBe(0.375)
  expect(softwareSceneRatio(0.25, 2)).toBe(0.25)
  expect(softwareSceneRatio(0.5, 8)).toBe(0.5)
  pacer.submitted(context, 0)
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  expect(pacer.ready(context, 80)).toBe(false)
  expect(pacer.ready(context, 130)).toBe(false)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  expect(pacer.ready(context, 160)).toBe(true)
  pacer.submitted(context, 160)
  expect(pacer.ready(context, 3010)).toBe(true)
  pacer.submitted(context, 3010)
  gl.clientWaitSync.mockReturnValueOnce(gl.TIMEOUT_EXPIRED)
  expect(pacer.ready(context, 3030)).toBe(false)
  expect(pacer.ready(context, 3075)).toBe(true)
  setSoftwarePlayback(false)
  expect(softwareSceneRatio(2, 4)).toBe(2)
})

it('暂停定位期间忙碌的软件场景在栅栏完成后让出时间，换上下文和退出不延续等待', () => {
  const a = graphics(), b = graphics()
  const queue = new SoftwareFrames()
  setSoftwarePlayback(true)
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 })
  try {
    expect(queue.begin(a.context)).toBe(true)
    queue.end()
    a.gl.clientWaitSync.mockReturnValueOnce(a.gl.TIMEOUT_EXPIRED)
    expect(queue.begin(a.context, true)).toBe(false)
    vi.advanceTimersByTime(450)
    expect(queue.begin(a.context, true)).toBe(false)
    vi.advanceTimersByTime(99)
    expect(queue.begin(a.context, true)).toBe(false)
    vi.advanceTimersByTime(1)
    expect(queue.begin(a.context, true)).toBe(true)
    queue.end()
    a.gl.clientWaitSync.mockReturnValueOnce(a.gl.TIMEOUT_EXPIRED)
    expect(queue.begin(a.context, true)).toBe(false)
    vi.advanceTimersByTime(300)
    expect(queue.begin(a.context, true)).toBe(false)
    expect(queue.begin(b.context)).toBe(true)
    expect(a.gl.deleteSync).toHaveBeenCalledTimes(2)
  } finally {
    queue.dispose()
    vi.unstubAllGlobals()
  }
})

it('镜台与雾窗合并忙碌期间的补绘，切换上下文只清理原队列，硬件与导出不等待', () => {
  const a = graphics(), b = graphics()
  const queue = new SoftwareFrames()
  expect(queue.begin(a.context)).toBe(true)
  queue.end()
  expect(a.gl.fenceSync).not.toHaveBeenCalled()
  setSoftwarePlayback(true)
  expect(queue.begin(a.context)).toBe(true)
  queue.end()
  a.gl.clientWaitSync.mockReturnValue(a.gl.TIMEOUT_EXPIRED)
  a.gl.isSync.mockReturnValue(true)
  expect(queue.begin(a.context)).toBe(false)
  vi.advanceTimersByTime(800)
  expect(queue.begin(a.context)).toBe(false)
  expect(a.gl.fenceSync).toHaveBeenCalledOnce()
  expect(queue.begin(b.context)).toBe(true)
  expect(a.gl.deleteSync).toHaveBeenCalledOnce()
  expect(b.gl.deleteSync).not.toHaveBeenCalled()
  queue.end()
  setSoftwarePlayback(false)
  expect(queue.begin(b.context)).toBe(true)
  queue.dispose()
  expect(b.gl.deleteSync).toHaveBeenCalledOnce()
  setSoftwarePlayback(true)
  expect(queue.begin(b.context)).toBe(true)
  queue.end()
  b.gl.isContextLost.mockReturnValue(true)
  expect(queue.begin(b.context)).toBe(false)
  queue.dispose()
  expect(b.gl.deleteSync).toHaveBeenCalledOnce()
})

it('町景软件栅栏超过半秒仍有效时合并连续定位，驱动异常后恢复', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  setSoftwarePlayback(true)
  gl.isSync.mockReturnValue(true)
  gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
  pacer.submitted(context, 0)
  for (const time of [501, 1160, 2010]) {
    pacer.refresh(context)
    expect(pacer.ready(context, time)).toBe(false)
  }
  expect(gl.deleteSync).not.toHaveBeenCalled()
  gl.clientWaitSync.mockReturnValueOnce(gl.WAIT_FAILED)
  expect(pacer.ready(context, 2011)).toBe(true)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
})

it('町景软件后端可从失效的栅栏恢复，切回硬件后立即刷新', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  setSoftwarePlayback(true)
  gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
  pacer.submitted(context, 1)
  pacer.refresh(context)
  expect(pacer.ready(context, 501)).toBe(true)
  pacer.submitted(context, 502)
  setSoftwarePlayback(false)
  pacer.refresh(context)
  expect(pacer.ready(context, 503)).toBe(true)
  expect(gl.deleteSync).toHaveBeenCalledTimes(2)
})

it('recovers from a stale fence and does not access a lost Machi context', () => {
  const { gl, context } = graphics()
  const pacer = new ScenePacer()
  gl.clientWaitSync.mockReturnValue(gl.TIMEOUT_EXPIRED)
  pacer.submitted(context, 10)
  expect(pacer.ready(context, 510)).toBe(true)
  expect(gl.deleteSync).toHaveBeenCalledOnce()
  pacer.submitted(context, 510)
  gl.isContextLost.mockReturnValue(true)
  expect(pacer.ready(context, 520)).toBe(false)
  expect(pacer.ready(context, 530)).toBe(false)
  pacer.submitted(context, 530)
  expect(gl.fenceSync).toHaveBeenCalledTimes(2)
  expect(gl.clientWaitSync).toHaveBeenCalledOnce()
  expect(gl.deleteSync).toHaveBeenCalledOnce()
})
