// 检查器、设置搜索、IPC 和持久化共用此定义。滑块按显示单位保存整数，禁止持久化不可信 CSS。
export const regularFields = {
  weight: ['主歌词字重', 'Main weight', 400, 900, 700, ''],
  tracking: ['字间距', 'Letter spacing', -40, 120, -12, '‰ em'],
  leading: ['行高', 'Line height', 115, 200, 132, '%'],
  spacing: ['歌词行距', 'Line spacing', 40, 220, 100, '%'],
  secondary: ['副歌词字号比例', 'Secondary size', 40, 100, 59, '%'],
  secondaryGap: ['副歌词间距', 'Secondary gap', 0, 120, 32, '% em'],
  column: ['歌词栏宽度', 'Column width', 60, 100, 100, '%'],
  anchor: ['当前行位置', 'Current line position', 20, 72, 46, '%'],
  fadeTop: ['顶部淡出范围', 'Top fade', 0, 40, 24, '%'],
  fadeBottom: ['底部淡出范围', 'Bottom fade', 0, 40, 26, '%'],
  blur: ['背景行模糊', 'Inactive line blur', 0, 200, 100, '%'],
  opacity: ['背景行亮度', 'Inactive line opacity', 25, 250, 100, '%'],
  scale: ['背景行缩放', 'Inactive line scale', 75, 100, 94, '%'],
  shift: ['聚焦上移', 'Focus lift', 0, 150, 55, '‰ em'],
  focus: ['聚焦过渡时长', 'Focus duration', 0, 1000, 540, 'ms'],
  duration: ['换行时长', 'Scroll duration', 0, 1600, 820, 'ms'],
  stagger: ['相邻行延迟', 'Row stagger', 0, 100, 48, 'ms'],
  contrast: ['未唱文字亮度', 'Unsung opacity', 15, 90, 38, '%'],
  feather: ['高亮羽化', 'Highlight feather', 0, 150, 68, '% em'],
  lift: ['逐字上浮幅度', 'Word lift', 0, 180, 100, '%'],
  halo: ['逐字辉光', 'Word glow', 0, 180, 100, '%'],
  magnify: ['逐字放大幅度', 'Word enlargement', 0, 180, 100, '%'],
  sustain: ['长音判定时长', 'Sustain threshold', 300, 3000, 1000, 'ms'],
  duetAnchor: ['对唱行位置', 'Duet line position', 20, 72, 45, '%'],
  duetSpacing: ['对唱行距', 'Duet spacing', 10, 100, 25, '% em'],
  duetDuration: ['对唱换行时长', 'Duet transition', 0, 1400, 610, 'ms'],
  hold: ['对唱交接停留', 'Duet handoff hold', 0, 600, 300, 'ms']
} as const

export const regularSwitches = {
  spacious: ['宽屏舒展布局', 'Spacious columns'],
  smooth: ['平滑换行', 'Gliding scroll'],
  soft: ['轻柔长音', 'Gentle sustained notes'],
  duet: ['识别对唱标签', 'Recognize duet tags'],
  compact: ['紧凑间奏', 'Compact interludes'],
  centered: ['跟随按钮居中', 'Center return button']
} as const

type AppearanceValues = Record<keyof typeof regularFields, number> &
  Record<keyof typeof regularSwitches, boolean>

// 使用内置预设时随配置保留最近一套自定义参数。快照只有实际数值，不能层层嵌套。
export type RegularAppearance = AppearanceValues & { custom?: AppearanceValues }

export const regularDefaults: RegularAppearance = {
  ...Object.fromEntries(Object.entries(regularFields).map(([key, field]) => [key, field[4]])),
  ...Object.fromEntries(Object.keys(regularSwitches).map(key => [key, false]))
} as AppearanceValues

export const spaciousDefaults: RegularAppearance = {
  ...regularDefaults,
  spacious: true, smooth: true, soft: true, duet: true, compact: true, centered: true,
  anchor: 27, spacing: 152, fadeTop: 21, fadeBottom: 21, focus: 160,
  duration: 365, stagger: 15, contrast: 48, feather: 48
}

export function sameAppearance(a: RegularAppearance, b: RegularAppearance) {
  return (Object.keys(regularDefaults) as (keyof AppearanceValues)[]).every(key => a[key] === b[key])
}

// 快捷入口和参数面板按同一组进阶值识别预设，字号、对齐等通用选项独立保存。
export function regularPreset(look: RegularAppearance) {
  return sameAppearance(look, regularDefaults) ? 'classic' : sameAppearance(look, spaciousDefaults) ? 'spacious' : 'custom'
}

export function regularPresetLabel(preset: ReturnType<typeof regularPreset>, en: boolean) {
  if (preset === 'classic') return en ? 'Classic' : '经典'
  if (preset === 'spacious') return en ? 'Spacious' : '舒展'
  return en ? 'Custom' : '自定义'
}

export function selectRegularPreset(look: RegularAppearance, preset: ReturnType<typeof regularPreset>): RegularAppearance {
  const { custom, ...active } = look
  const saved = regularPreset(active) === 'custom' ? active : custom
  if (preset === 'custom') return saved ?? look
  const base = preset === 'classic' ? regularDefaults : spaciousDefaults
  return saved ? { ...base, custom: saved } : base
}

export function validRegularAppearance(input: unknown): input is RegularAppearance {
  if (!input || typeof input !== 'object' || !Object.hasOwn(input, 'custom')) return validValues(input)
  const { custom, ...active } = input as Record<string, unknown>
  return validValues(active) && validValues(custom)
}

function validValues(input: unknown): input is AppearanceValues {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  // 兼容曾保存手动亮度标记的样式。渲染仍只取原有的 contrast，避免丢弃同组的其他设置。
  const fixed = Object.hasOwn(input, 'manualContrast')
  if (fixed && Reflect.get(input, 'manualContrast') !== true) return false
  if (Object.keys(input).length !== Object.keys(regularDefaults).length + Number(fixed)) return false
  return Object.entries(regularFields).every(([key, [, , min, max]]) => {
    const n = Reflect.get(input, key)
    return Object.hasOwn(input, key) && Number.isInteger(n) && n >= min && n <= max
  }) && Object.keys(regularSwitches).every(key => Object.hasOwn(input, key) && typeof Reflect.get(input, key) === 'boolean')
}
