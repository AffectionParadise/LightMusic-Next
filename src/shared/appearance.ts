export const barStyles = ['frosted', 'liquid', 'aurora', 'solid'] as const
export type BarStyle = (typeof barStyles)[number]
export const cardMaterials = ['classic', ...barStyles] as const
export type CardMaterial = (typeof cardMaterials)[number]

export const scenes = ['home', 'player', 'visual', 'dialog', 'mini'] as const
export type Scene = (typeof scenes)[number]
// 主进程 IPC 校验也依赖这些稳定值，tide 是 Electron 最初对应 Java BREATHE 动效的标识。
export const textures = [
  'original',
  'solid',
  'linear',
  'radial',
  'soft',
  'fluid',
  'cloud',
  'fbm',
  'aurora',
  'mesh',
  'vinyl'
] as const
export const motions = ['still', 'rotate', 'tide', 'drift', 'flow', 'audio', 'parallax'] as const
export const textureNames = [
  '原图',
  '主色',
  '线性渐变',
  '径向渐变',
  '柔光',
  '流体',
  '云雾',
  '迷幻纹理',
  '极光',
  '网格渐变',
  '黑胶'
]
export const motionNames = ['静止', '缓慢旋转', '呼吸缩放', '平缓漂移', '流动', '音乐律动', '鼠标视差']
export const linkStyles = ['glow', 'pulse', 'blend'] as const
export const linkResponses = ['smooth', 'balanced', 'fast'] as const
export const advanced = {
  texture: 'original' as (typeof textures)[number],
  color: '#304766',
  adaptive: true,
  contrast: 0,
  temperature: 0,
  vignette: 0,
  grain: 0,
  zoom: 100,
  speed: 100,
  strength: 65,
  spectrumLink: false,
  linkStyle: 'blend' as (typeof linkStyles)[number],
  linkResponse: 'balanced' as (typeof linkResponses)[number],
  linkAmount: 55,
  fade: 800,
  fps: 24
}
export type Picture = {
  image?: string
  source: string
  blur: number
  shade: number
  hue: number
  motion: (typeof motions)[number]
  saturation: number
  brightness: number
} & Partial<typeof advanced>

// 旧版音乐律动自带联动。其他运动可叠加，明确选择静止时不采样。
export function linkedPicture(p: Picture) {
  return p.motion === 'audio' || (p.motion !== 'still' && p.spectrumLink === true)
}

export function togglePictureLink(p: Picture, enabled: boolean): Partial<Picture> {
  if (enabled && p.motion === 'still') return { motion: 'audio', spectrumLink: false }
  if (!enabled && p.motion === 'audio') return { motion: 'still', spectrumLink: false }
  return { spectrumLink: enabled }
}
export const picture: Picture = {
  source: 'theme',
  blur: 14,
  shade: 48,
  hue: 0,
  motion: 'still',
  saturation: 100,
  brightness: 100
}
export const designs: Picture[] = [
  picture,
  { ...picture, source: 'solid', blur: 0 },
  { ...picture, source: 'cover', blur: 42, shade: 62 },
  { ...picture, source: 'cover', motion: 'drift', blur: 25 },
  { ...picture, source: 'gradient', motion: 'tide', shade: 35 },
  { ...picture, saturation: 0, blur: 6 },
  { ...picture, brightness: 135, blur: 25, shade: 52 },
  { ...picture, hue: 210, motion: 'drift', shade: 55 }
]
export const pictureNames = [
  ['默认', '纯色', '封面', '浮光', '渐变', '黑白', '晨雾', '暮光'],
  ['Default', 'Solid', 'Cover', 'Drift', 'Gradient', 'Mono', 'Mist', 'Dusk']
]

// 沿用轻音 3.1 的 BackgroundPreset.apply。切换内置风格时保留所选来源，清除上一方案滤镜。
export const recipes = [
  [
    '原景',
    'Original',
    { texture: 'original', motion: 'still', blur: 0, zoom: 100, grain: 0, vignette: 0, saturation: 100 }
  ],
  ['柔雾', 'Mist', { texture: 'soft', motion: 'drift', blur: 66, saturation: 88, contrast: -12 }],
  ['流光', 'Liquid', {}],
  [
    '极夜',
    'Night',
    { texture: 'aurora', motion: 'flow', blur: 10, brightness: 74, temperature: -25, vignette: 42 }
  ],
  ['晨曦', 'Dawn', { texture: 'mesh', motion: 'flow', brightness: 114, temperature: 32, saturation: 114 }],
  ['律动', 'Rhythm', { texture: 'vinyl', motion: 'audio', blur: 0, vignette: 32, strength: 80 }],
  ['星云', 'Nebula', { texture: 'fbm', motion: 'flow', blur: 4, contrast: 12, saturation: 135 }],
  ['纯净', 'Pure', { texture: 'solid', motion: 'still', blur: 0, grain: 0, vignette: 0, saturation: 100 }]
] as const
export const light = {
  ...picture,
  ...advanced,
  source: 'cover',
  texture: 'fluid',
  motion: 'flow',
  blur: 45,
  shade: 0,
  saturation: 112,
  vignette: 15,
  grain: 0,
  zoom: 105
} satisfies Picture
export function recipe(base: Picture, index: number): Picture {
  return {
    ...light,
    ...recipes[index][2],
    source: base.source,
    image: base.image,
    color: base.color ?? advanced.color
  }
}
export function scenePicture(
  state: { scenes: Partial<Record<Scene, Picture>>; prefs: { blur: number; shade: number } },
  key: Scene
) {
  const saved = state.scenes[key] ?? state.scenes.home
  if (!saved) return { ...light, blur: state.prefs.blur, shade: state.prefs.shade }
  // 导入的个人预设可能早于联动字段，或包含其他版本已经移除的档位。
  const style = { ...advanced, ...saved }
  style.spectrumLink = style.spectrumLink === true
  if (!linkStyles.includes(style.linkStyle)) style.linkStyle = advanced.linkStyle
  if (!linkResponses.includes(style.linkResponse)) style.linkResponse = advanced.linkResponse
  if (!Number.isFinite(style.linkAmount) || style.linkAmount < 0 || style.linkAmount > 100)
    style.linkAmount = advanced.linkAmount
  return style
}
