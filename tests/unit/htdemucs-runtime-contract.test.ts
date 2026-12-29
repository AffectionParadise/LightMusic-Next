import { describe, expect, it } from 'vitest'
import {
  HTDEMUCS_SEGMENT,
  HTDEMUCS_SOURCES,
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
