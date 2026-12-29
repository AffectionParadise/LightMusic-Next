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
  const sources = options.sources ?? [options.source ?? 0]
  if (sources.length === 0 || sources.some((source) => !(source >= 0 && source < HTDEMUCS_SOURCES.length)))
    throw new Error(
      `htdemucs sources must be indices into ${HTDEMUCS_SOURCES.join(', ')}, got ${sources.join(', ')}`
    )
  return sources
}
