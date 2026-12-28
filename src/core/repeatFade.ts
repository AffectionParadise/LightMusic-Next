import { isSingleRepeat } from './queue'
import type { MixFeatures } from './mixAnalysis'
import type { State } from '../shared/model'

function quietSeconds(powers: number[]) {
  const threshold = Math.min(1e-4, Math.max(...powers) * 0.0025)
  const quiet = powers.findIndex(power => power >= threshold)
  // 忽略编解码填充，并为解码器延迟差异留余量。
  return quiet >= 8 ? Math.min(6, (quiet - 2) / 10) : 0
}

// 仅测已验证双声道解码的末 16 秒。淡出须同时低于绝对门限、较本曲明显衰减且两声道随后都无重音，
// 排除整体偏轻的录音。
export function quietOutro(pcm: Int16Array, rate: number) {
  const block = 2 * Math.round(rate / 10)
  if (block <= 0 || pcm.length < block * 120) return 0
  const powers: number[] = []
  for (let end = pcm.length; end >= block && powers.length < 160; end -= block) {
    let energy = 0
    for (let i = end - block; i < end; i++) energy += pcm[i] * pcm[i]
    powers.push(energy / block / 32768 ** 2)
  }
  return quietSeconds(powers)
}

// AutoMix 已测得 100 毫秒分箱，仅在错过计划衔接时供固定渐变使用，不移动节拍网格。
export function mixFallbackOffset({ duration, levels, tail }: Pick<MixFeatures, 'duration' | 'levels' | 'tail'>) {
  if (duration < 12 || Math.abs(levels.length / 10 - duration) > 0.11) return 0
  const powers = levels.slice(-160).reverse().map(db => 10 ** (db / 10))
  return Math.min(quietSeconds(powers), Math.max(0, duration - tail))
}

// 渲染端调度时钟和主进程前进保护共用此偏移，禁止拉长选定的增益渐变或跳过前奏。
export function repeatFadeOffset(s: Pick<State, 'prefs' | 'current' | 'nextKey' | 'session' | 'duration' | 'repeatFade' | 'autoMix'>) {
  if (!isSingleRepeat(s) || s.prefs.speed !== 1) return 0
  const smart = s.prefs.transition === 'automix' && s.autoMix?.plan?.kind !== 'gapless'
  const owner = smart ? s.autoMix : s.prefs.transition === 'crossfade' ? s.repeatFade : undefined
  const fade = smart ? s.autoMix?.fallbackFade : s.repeatFade
  if (!owner || !fade || owner.session !== s.session || owner.key !== s.current ||
    Math.abs(fade.duration - s.duration) > 1) return 0
  return Math.max(0, Math.min(fade.offset, s.duration / 2 - s.prefs.crossfadeSeconds))
}
