import { describe, expect, it } from 'vitest'
import {
  HTDEMUCS_SEGMENT,
  HTDEMUCS_SOURCES,
  parseHtdemucsWeights,
  validateHtdemucsCreateOptions,
  type HtdemucsWgslManifest
} from '../../src/renderer/src/audio/htdemucs/runtimeContract'

const manifest = (segment = HTDEMUCS_SEGMENT): HtdemucsWgslManifest => ({
  segment,
  tensors: {},
  bytes: 0
})

const device = (shaderF16: boolean) =>
  ({ features: new Set(shaderF16 ? ['shader-f16'] : []) }) as Pick<GPUDevice, 'features'>

describe('htdemucs 运行时契约', () => {
  it('规范默认分轨并保留显式多路选择', () => {
    expect(validateHtdemucsCreateOptions(device(false), manifest(), {})).toEqual([0])
    expect(validateHtdemucsCreateOptions(device(false), manifest(), { source: 2 })).toEqual([2])
    expect(validateHtdemucsCreateOptions(device(false), manifest(), { sources: [0, 3] })).toEqual([0, 3])
    expect(HTDEMUCS_SOURCES).toEqual(['drums', 'bass', 'other', 'vocals'])
  })

  it('在分配前拒绝错误清单、非法分轨和不支持的半精度', () => {
    expect(() => validateHtdemucsCreateOptions(device(false), manifest(1), {})).toThrow('172032')
    expect(() => validateHtdemucsCreateOptions(device(false), manifest(), { sources: [] })).toThrow(
      'sources'
    )
    expect(() => validateHtdemucsCreateOptions(device(false), manifest(), { sources: [4] })).toThrow(
      'sources'
    )
    expect(() => validateHtdemucsCreateOptions(device(false), manifest(), { f16: true })).toThrow(
      'shader-f16'
    )
    expect(validateHtdemucsCreateOptions(device(true), manifest(), { f16: true })).toEqual([0])
  })
})

it('拒绝小数索引和稀疏的分轨列表，分配前固定声源次序', () => {
  for (const sources of [[0.5], Array<number>(2), [Number.NaN]])
    expect(() => validateHtdemucsCreateOptions(device(false), manifest(), { sources })).toThrow('sources')
  const sources = [1, 3]
  const chosen = validateHtdemucsCreateOptions(device(false), manifest(), { sources })
  sources.reverse()
  expect(chosen).toEqual([1, 3])
})

it('按视图边界解析权重，拒绝截断、声明长度错误和越界张量', () => {
  function pack(size = 4, bytes = 16) {
    const tensors = { input: { byte_offset: 0, shape: [size], dtype: 'f32' } }
    const meta = new TextEncoder().encode(JSON.stringify({ ...manifest(), tensors, bytes }))
    const data = new Uint8Array(3 + 16 + meta.length + 16).subarray(3)
    data.set(meta, 16)
    new DataView(data.buffer, data.byteOffset).setBigUint64(data.length - 8, 16n, true)
    return data
  }
  const bytes = pack()
  const parsed = parseHtdemucsWeights(bytes)
  expect(parsed.weights.byteOffset).toBe(3)
  expect(parsed.weights.byteLength).toBe(16)
  expect(parsed.manifest.tensors.input.shape).toEqual([4])
  expect(() => parseHtdemucsWeights(bytes.subarray(0, 12))).toThrow('Invalid export')
  expect(() => parseHtdemucsWeights(pack(5))).toThrow('extent')
  expect(() => parseHtdemucsWeights(pack(1.5))).toThrow('tensor')
  expect(() => parseHtdemucsWeights(pack(4, 32))).toThrow('Incompatible')
})
