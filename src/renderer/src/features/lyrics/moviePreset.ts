import type { movieDefaults } from '../../../../shared/visualOptions'

type MovieDefaults = typeof movieDefaults

// 编码器检测只决定本次可导出的格式。失败临时回退且不把回退值偷偷写回预设。
export function moviePreset(draft: {
  codec: MovieDefaults['movieDefaultCodec']
  portrait: boolean
  size: MovieDefaults['movieDefaultSize']
  fps: number
  placement: MovieDefaults['movieDefaultPlacement']
}, proRes: boolean | undefined, vp9: boolean | undefined) {
  const available = draft.codec === 'prores' ? proRes : draft.codec === 'vp9' ? vp9 : true
  const codec = available === false ? 'qtrle' : draft.codec
  const patch: MovieDefaults = {
    movieDefaultCodec: codec,
    movieDefaultPortrait: draft.portrait,
    movieDefaultSize: draft.size,
    movieDefaultFps: draft.fps,
    movieDefaultPlacement: draft.placement
  }
  return { codec, patch, checking: available === undefined, fallback: available === false }
}

export function sameMoviePreset(current: MovieDefaults, draft: MovieDefaults) {
  return (Object.keys(draft) as (keyof MovieDefaults)[]).every(key => current[key] === draft[key])
}
