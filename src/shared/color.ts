// 输入为六位十六进制色值。主题校验和预览使用同一套亮度与混色计算。
export function brightness(color: string) {
  const channels = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

export function mix(a: string, b: string, weight: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => {
        const first = parseInt(a.slice(i, i + 2), 16)
        const last = parseInt(b.slice(i, i + 2), 16)
        return Math.round(first + (last - first) * weight)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}
