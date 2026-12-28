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

type RegularValues = Record<keyof typeof regularFields, number> & Record<keyof typeof regularSwitches, boolean>
export type RegularAppearance = RegularValues & { manualContrast?: true }

export const regularDefaults: RegularAppearance = {
  ...Object.fromEntries(Object.entries(regularFields).map(([key, field]) => [key, field[4]])),
  ...Object.fromEntries(Object.keys(regularSwitches).map(key => [key, false]))
} as RegularValues

export const spaciousDefaults: RegularAppearance = {
  ...regularDefaults,
  spacious: true, smooth: true, soft: true, duet: true, compact: true, centered: true,
  anchor: 27, spacing: 152, fadeTop: 21, fadeBottom: 21, focus: 160,
  duration: 365, stagger: 15, contrast: 48, feather: 48
}

// 旧预设仍保存各自的基准值。手动使用相同数字也能生效，重新选预设才恢复自适应。
export function automaticContrast(look: RegularAppearance) {
  return !look.manualContrast && look.contrast === (look.spacious ? spaciousDefaults : regularDefaults).contrast
}

export function unsungOpacity(look: RegularAppearance, light: boolean) {
  return automaticContrast(look) ? light ? 70 : 60 : look.contrast
}

export function sameAppearance(a: RegularAppearance, b: RegularAppearance) {
  if (automaticContrast(a) !== automaticContrast(b)) return false
  return (Object.keys(regularDefaults) as (keyof RegularAppearance)[]).every(key => a[key] === b[key])
}

export function validRegularAppearance(input: unknown): input is RegularAppearance {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const fixed = Object.hasOwn(input, 'manualContrast')
  if (fixed && Reflect.get(input, 'manualContrast') !== true) return false
  if (Object.keys(input).length !== Object.keys(regularDefaults).length + Number(fixed)) return false
  return Object.entries(regularFields).every(([key, [, , min, max]]) => {
    const n = Reflect.get(input, key)
    return Object.hasOwn(input, key) && Number.isInteger(n) && n >= min && n <= max
  }) && Object.keys(regularSwitches).every(key => Object.hasOwn(input, key) && typeof Reflect.get(input, key) === 'boolean')
}
