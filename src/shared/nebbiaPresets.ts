// The preset order follows Folia 0.8.6 nebbia/entry.tsx.
const groups = {
  appear: [
    [['write', 'fade'], '自动', 'Auto'],
    [['write'], '手写', 'Write'],
    [['fade'], '渐显', 'Fade in'],
    [['fade', 'breath'], '呼吸', 'Breathe']
  ],
  fade: [
    [['fog'], '回雾', 'Fog'],
    [['fingers'], '指痕', 'Fingerprints'],
    [['fog', 'fingers'], '混合', 'Mix']
  ]
} as const
export function nebbiaPreset(key: keyof typeof groups, raw: unknown, en: boolean) {
  const presets = groups[key]
  const current = raw === undefined ? presets[0][0] : raw
  const index = presets.findIndex(([items]) => Array.isArray(current) &&
    items.length === current.length && items.every((item, i) => item === current[i]))
  return {
    label: presets[index]?.[en ? 2 : 1] ?? (en ? 'Custom' : '自定义'),
    next: presets[(index + 1) % presets.length][0]
  }
}
