export const barStyles = ['frosted', 'liquid', 'aurora', 'solid'] as const
export type BarStyle = (typeof barStyles)[number]

export const scenes = ['home', 'player', 'visual', 'dialog', 'mini'] as const
export type Scene = (typeof scenes)[number]
// Stable values also used by the main process IPC validator. "tide" is the
// original Electron identifier for Java's BREATHE motion.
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

// BackgroundPreset.apply from LightMusic 3.1. Preserve the chosen source, not
// the previous recipe's filters, when switching between built-in styles.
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
  return saved ? { ...advanced, ...saved } : { ...light, blur: state.prefs.blur, shade: state.prefs.shade }
}
