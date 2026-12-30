import { afterEach, expect, it, vi } from 'vitest'
import { HtdemucsWgsl, HTDEMUCS_SEGMENT } from '../../src/renderer/src/audio/htdemucs/runtime'
import * as graph from '../../src/renderer/src/audio/htdemucs/runtimeGraph'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function deviceFixture() {
  vi.stubGlobal('GPUBufferUsage', { MAP_READ: 1, COPY_DST: 2, STORAGE: 4, COPY_SRC: 8, QUERY_RESOLVE: 16 })
  vi.stubGlobal('GPUMapMode', { READ: 1 })
  const buffers: ReturnType<typeof vi.fn>[] = []
  const query = { destroy: vi.fn() }
  const device = {
    features: new Set(['timestamp-query']),
    pushErrorScope: vi.fn(),
    popErrorScope: vi.fn(async (): Promise<null | { message: string }> => null),
    queue: { writeBuffer: vi.fn(), submit: vi.fn(), onSubmittedWorkDone: vi.fn(async () => {}) },
    createQuerySet: () => query,
    createBuffer: () => {
      const destroy = vi.fn()
      buffers.push(destroy)
      return { destroy, size: 4, mapAsync: async () => { throw Error('mapping') } }
    },
    createCommandEncoder: () => ({
      beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }),
      copyBufferToBuffer() {}, resolveQuerySet() {}, finish() { return {} }
    })
  }
  const create = () => HtdemucsWgsl.create(device as unknown as GPUDevice, new Uint8Array(4), {
    bytes: 4, segment: HTDEMUCS_SEGMENT, tensors: {}
  })
  function tinyGraph() {
    vi.spyOn(graph, 'buildHtdemucsGraph').mockImplementation((device, _weights, _manifest, _sources, _mode, owned) => {
      const mixBuffer = device.createBuffer({ size: 4, usage: GPUBufferUsage.STORAGE })
      owned.push(mixBuffer)
      return { mixBuffer, graphKey: 'tiny', steps: [
        { kind: 'dispatch', label: 'tiny', pipeline: {} as GPUComputePipeline, group: {} as GPUBindGroup, count: [1, 1, 1] },
        { kind: 'stage', name: 'out', buffer: mixBuffer, floats: 1 }
      ] }
    })
  }
  return { device, create, buffers, query, tinyGraph }
}

it.each(['write', 'scope', 'queue'])('建图或上传失败时平衡校验作用域并回收已分配缓冲 %s', async phase => {
  const { device, create, buffers, tinyGraph } = deviceFixture()
  if (phase === 'write') device.queue.writeBuffer.mockImplementationOnce(() => { throw Error(phase) })
  else {
    tinyGraph()
    if (phase === 'scope') device.popErrorScope.mockResolvedValueOnce({ message: phase })
    if (phase === 'queue') device.queue.onSubmittedWorkDone.mockRejectedValueOnce(Error(phase))
  }
  await expect(create()).rejects.toThrow(phase)
  expect(device.pushErrorScope).toHaveBeenCalledExactlyOnceWith('validation')
  expect(device.popErrorScope).toHaveBeenCalledOnce()
  expect(buffers).toHaveLength(1)
  expect(buffers[0]).toHaveBeenCalledOnce()
})

it.each(['submit', 'mapping'])('分片执行失败只回收当次资源，常驻权重在销毁时释放 %s', async phase => {
  const { device, create, buffers, query, tinyGraph } = deviceFixture()
  tinyGraph()
  const model = await create()
  const samples = new Float32Array(HTDEMUCS_SEGMENT)
  if (phase === 'submit') device.queue.submit.mockImplementationOnce(() => { throw Error(phase) })
  await expect(model.run(samples, samples, { slice: 'paced' })).rejects.toThrow(phase)
  expect(query.destroy).toHaveBeenCalledOnce()
  expect(buffers).toHaveLength(4)
  expect(buffers[0]).not.toHaveBeenCalled()
  for (const release of buffers.slice(1)) expect(release).toHaveBeenCalledOnce()
  model.destroy()
  model.destroy()
  expect(model.bytes).toBe(0)
  expect(buffers[0]).toHaveBeenCalledOnce()
  await expect(model.run(samples, samples)).rejects.toThrow('destroyed')
})
