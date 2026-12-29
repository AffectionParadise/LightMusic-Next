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
  const validCue = target !== '' && Number.isFinite(caption) && caption >= 0 && caption <= 604800
  const scale = anchor && time > anchor.media + 0.5 ? (caption - anchor.caption) / (time - anchor.media) : 0
  const offset = anchor ? anchor.caption - scale * anchor.media - subtitleOffset : 0
  return { validCue, scale, offset, canAlign: validCue && scale >= 0.5 && scale <= 2 && Math.abs(offset) <= 600 }
}
