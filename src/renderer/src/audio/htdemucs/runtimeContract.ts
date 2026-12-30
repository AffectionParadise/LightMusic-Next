/// <reference types="@webgpu/types" />

export const HTDEMUCS_SEGMENT = 172032
/** 按计算图顺序排列的声源。 */
export const HTDEMUCS_SOURCES = ['drums', 'bass', 'other', 'vocals'] as const

export interface HtdemucsWgslManifest {
  segment: number
  /** 仅半精度导出中原本就以半精度存储的张量标记为 f16。 */
  tensors: Record<string, { byte_offset: number; shape: number[]; dtype: 'f32' | 'f16' }>
  bytes: number
}

export interface HtdemucsCreateOptions {
  source?: number
  sources?: number[]
  f16?: boolean
}

/** 在分配 GPU 缓冲区前校验模型清单、分轨选择和设备能力。 */
export function validateHtdemucsCreateOptions(
  device: Pick<GPUDevice, 'features'>,
  manifest: HtdemucsWgslManifest,
  options: HtdemucsCreateOptions
) {
  if (manifest.segment !== HTDEMUCS_SEGMENT)
    throw new Error(
      `htdemucs weights are for a ${manifest.segment}-sample segment, not ${HTDEMUCS_SEGMENT}`
    )
  if (options.f16 && !device.features.has('shader-f16'))
    throw new Error('htdemucs f16 needs a device opened with shader-f16')
  const sources = Array.from(options.sources ?? [options.source ?? 0])
  if (sources.length === 0 || sources.some((source) => !Number.isInteger(source) || source < 0 || source >= HTDEMUCS_SOURCES.length))
    throw new Error(
      `htdemucs sources must be indices into ${HTDEMUCS_SOURCES.join(', ')}, got ${sources.join(', ')}`
    )
  return sources
}

// 伴奏和节拍分析读取同一份模型。尾部偏移相对当前视图，不能把清单或相邻数据上传为权重。
export function parseHtdemucsWeights(bytes: Uint8Array) {
  const end = bytes.byteLength - 16
  if (end <= 0) throw Error('Invalid export')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const offset = Number(view.getBigUint64(end + 8, true))
  if (!Number.isSafeInteger(offset) || offset <= 0 || offset >= end || offset % 4) throw Error('Invalid export')
  const manifest: HtdemucsWgslManifest = JSON.parse(new TextDecoder().decode(bytes.subarray(offset, end)))
  if (manifest?.bytes !== offset || manifest.segment !== HTDEMUCS_SEGMENT ||
      !manifest.tensors || typeof manifest.tensors !== 'object' || Array.isArray(manifest.tensors))
    throw Error('Incompatible model')
  for (const tensor of Object.values(manifest.tensors)) {
    if (!tensor || !Array.isArray(tensor.shape) || !tensor.shape.length ||
        !tensor.shape.every(n => Number.isSafeInteger(n) && n > 0) ||
        (tensor.dtype !== 'f16' && tensor.dtype !== 'f32') ||
        !Number.isSafeInteger(tensor.byte_offset) || tensor.byte_offset < 0 || tensor.byte_offset % 4)
      throw Error('Invalid tensor')
    const size = tensor.shape.reduce((n, dim) => n * dim, tensor.dtype === 'f16' ? 2 : 4)
    if (tensor.byte_offset + size > offset) throw Error('Invalid tensor extent')
  }
  return { weights: bytes.subarray(0, offset), manifest }
}
