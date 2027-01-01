import { chapterLoopEnd, type Mark, type PlaybackTools, type ToolCommand } from '../../../../shared/playbackTools'
import type { Send } from '../../lib/appContract'

// 本曲速度可能带小数。只改拍数时保留已有的缺省速度，不能把歌曲标签写成全局偏好。
export function practiceDefaults(bpm: number | undefined, fallback: number, input?: string) {
  const tagged = bpm != null && Number.isFinite(bpm) && bpm >= 20 && bpm <= 300 ? bpm : undefined
  const initial = tagged ?? fallback
  const current = input == null ? initial : Number(input)
  const valid = Number.isFinite(current) && current >= 20 && current <= 300
  return {
    initial: String(initial),
    valid,
    next: current === tagged ? fallback : valid && Number.isInteger(current) ? current : undefined
  }
}

export type PlaybackToolAction = (action: ToolCommand['action'], value?: number, label?: string) => void

// 在创建动作时绑定当前会话，避免迟到的控件回调对下一首曲目生效。
export function playbackActions(send: Send, session: number): PlaybackToolAction {
  return (action, value, label) => send({ type: 'playbackTools', session, action, value, label })
}

export function chapterLoopActive(
  tools: Pick<PlaybackTools, 'a' | 'b' | 'chapters'>,
  chapter: Mark,
  duration: number
) {
  return tools.a === chapter.time && tools.b != null &&
    tools.b === chapterLoopEnd(tools.chapters, chapter, duration)
}

export const fmt = (t?: number) => {
  if (t == null) return '—'
  return (
    [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':') +
    '.' +
    (Math.floor(t * 10) % 10)
  )
}

export type CaptionAnchor = { media: number; caption: number }

export type CaptionAlignment = {
  validCue: boolean
  scale: number
  offset: number
  canAlign: boolean
}

/** 根据两点校准输入计算倍率和偏移，界面只负责显示结果和发送命令。 */
export function captionAlignment(
  anchor: CaptionAnchor | undefined,
  target: string,
  time: number,
  subtitleOffset: number
): CaptionAlignment {
  const caption = Number(target)
  const validCue = target.trim() !== '' && Number.isFinite(caption) && caption >= 0 && caption <= 604800 &&
    Number.isFinite(time) && time >= 0
  if (!validCue || !anchor || !Number.isFinite(anchor.media) || anchor.media < 0 ||
      !Number.isFinite(anchor.caption) || anchor.caption < 0 || anchor.caption > 604800) {
    return { validCue, scale: 0, offset: 0, canAlign: false }
  }
  const scale = time > anchor.media + 0.5 ? (caption - anchor.caption) / (time - anchor.media) : 0
  const offset = anchor.caption - scale * anchor.media - subtitleOffset
  return { validCue, scale, offset, canAlign: scale >= 0.5 && scale <= 2 && Math.abs(offset) <= 600 }
}
