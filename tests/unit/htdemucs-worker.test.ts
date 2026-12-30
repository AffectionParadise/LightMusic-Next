import { afterEach, expect, it, vi } from 'vitest'
import type { StemInput } from '../../src/shared/foliaAnalysis'
import { deferred } from '../helpers/deferred'

const create = vi.hoisted(() => vi.fn())
vi.mock('../../src/renderer/src/audio/htdemucs/runtime', () => ({
  HtdemucsWgsl: { create }, HTDEMUCS_SEGMENT: 172032
}))
vi.mock('../../src/renderer/src/audio/htdemucs/runtimeContract', () => ({
  parseHtdemucsWeights: () => ({ weights: new Uint8Array(4), manifest: {} })
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  create.mockReset()
})

async function worker() {
  const next = { destroy: vi.fn(), lost: new Promise(() => {}) }
  const replacement = { ...next, destroy: vi.fn() }
  const requestDevice = vi.fn(async () => replacement).mockResolvedValueOnce(next)
  const scope = { postMessage: vi.fn(), onmessage: (_e: { data: StemInput | null }) => {} }
  vi.stubGlobal('self', scope)
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ requestDevice }) } })
  await import('../../src/renderer/src/audio/htdemucs/foliaWorker')
  const frame = { pcm: new Int16Array(344064), samples: 1 }
  const load = () => scope.onmessage({ data: { ...frame, weights: new Uint8Array(4) } })
  const close = () => scope.onmessage({ data: null })
  return { next, replacement, scope, load, close, frame }
}

it('关闭时仍在建图，迟到设备和模型只销毁一次，不回复旧任务', async () => {
  const { next, scope, load, close } = await worker()
  const pending = deferred<unknown>()
  const model = { destroy: vi.fn(), run: vi.fn() }
  create.mockReturnValueOnce(pending.promise)
  load()
  await vi.waitFor(() => expect(create).toHaveBeenCalledOnce())
  close()
  pending.resolve(model)
  await vi.waitFor(() => expect(next.destroy).toHaveBeenCalledOnce())
  close()
  expect(model.destroy).toHaveBeenCalledOnce()
  expect(next.destroy).toHaveBeenCalledOnce()
  expect(model.run).not.toHaveBeenCalled()
  expect(scope.postMessage).not.toHaveBeenCalled()
})

it('新模型加载失败不能让后续分窗沿用旧模型', async () => {
  const { next, replacement, scope, load, close, frame } = await worker()
  const old = { destroy: vi.fn(), run: vi.fn().mockRejectedValue(Error('device lost')) }
  create.mockResolvedValueOnce(old).mockRejectedValueOnce(Error('invalid graph'))
  load()
  await vi.waitFor(() => expect(scope.postMessage).toHaveBeenCalledTimes(1))
  load()
  await vi.waitFor(() => expect(scope.postMessage).toHaveBeenCalledTimes(2))
  scope.onmessage({ data: frame })
  await vi.waitFor(() => expect(scope.postMessage).toHaveBeenCalledTimes(3))
  expect(old.run).toHaveBeenCalledOnce()
  expect(old.destroy).toHaveBeenCalledOnce()
  expect(next.destroy).toHaveBeenCalledOnce()
  expect(replacement.destroy).toHaveBeenCalledOnce()
  close()
})
