import type { HelpSection } from './keys'

export const sceneHelp = {
  scene: [
    '先选要编辑的界面。未单独设置的场景沿用主界面背景。',
    'Select the view to edit. Scenes without overrides inherit the main background.'
  ],
  recipes: [
    '将一组背景参数应用到当前场景。可以继续微调，并在下方保存为个人预设。',
    'Apply a group of background settings to this scene. Fine-tune it and save your own preset below.'
  ],
  source: [
    '决定背景使用的图像或颜色。选择封面时，背景会随播放歌曲变化。',
    'Choose the image or color for the backdrop. Cover art follows the current track.'
  ],
  color: ['指定纯色背景的底色。', 'Choose the base color for a solid background.'],
  texture: [
    '选择如何处理背景素材。原图保留细节，取色与渐变强调色彩。',
    'Choose how the source is rendered. Original preserves detail, while sampled colors and gradients emphasize the palette.'
  ],
  motion: [
    '选择基础运动。音乐律动仅跟随音频，其他动态效果可叠加频谱联动。选择静止会关闭联动。',
    'Audio follows the music alone. Other motion styles can also react to sound. Still turns the link off.'
  ],
  spectrumLink: [
    '按场景使用当前播放的频谱，隐藏频谱条也能生效。静止时开启会切到音乐律动，关闭后恢复静止。暂停、静音片段或缺少数据时平滑回落。',
    'Uses playback audio even when the spectrum is hidden. Enabling it on Still selects Audio. Turning it off restores Still. The effect settles during pauses, silence or missing data.'
  ],
  linkStyle: [
    '柔光只改变边缘色光。律动只用低频带动轻微缩放和纹理流速。融合同时使用两者。需要稳定画面时选择柔光。',
    'Glow changes only edge light. Pulse uses bass for a subtle zoom and texture speed. Blend combines both. Choose Glow to avoid extra movement.'
  ],
  linkAmount: [
    '只调整声音带来的变化，不改变音量和频谱样式。设为零停止联动，保留原有基础运动。',
    'Adjust how strongly sound affects the background. Zero stops the response without changing base motion, volume or spectrum style.'
  ],
  linkResponse: [
    '舒缓适合阅读歌词，灵敏更快跟随鼓点。所有档位都限制变化速度，避免单次尖峰引发闪烁。',
    'Gentle suits reading lyrics. Quick follows beats sooner. All modes limit sudden changes to soften isolated peaks.'
  ],
  adaptive: [
    '根据画面亮度调整文字与背景的对比度，需要同时启用全局可读性选项。',
    'Adapt contrast to the scene brightness. The global readability setting must also be on.'
  ],
  saturation: [
    '100 保留原色，调低趋近灰度，调高让色彩更鲜艳。',
    '100 keeps the original colors. Lower values approach grayscale, higher values intensify colors.'
  ],
  hue: [
    '沿色环旋转背景颜色。0 和 360 度均保留原来的色相。',
    'Rotate background colors around the color wheel. Both 0 and 360 degrees keep the original hue.'
  ],
  brightness: [
    '100 为原始亮度。调低让背景更暗，调高让暗部更明亮。',
    '100 keeps the original brightness. Lower it to darken the image or raise it to brighten shadows.'
  ],
  contrast: [
    '增加明暗差异可突出层次，降低差异能让背景更柔和。',
    'Increase the difference between light and dark areas or reduce it for a softer image.'
  ],
  temperature: [
    '改变背景的冷暖倾向。以 0 为中性，便于和当前主题配色协调。',
    'Shift the image toward cooler or warmer tones to match the theme. Zero is neutral.'
  ],
  vignette: [
    '压暗画面边缘，将视线引向中央。0 关闭暗角。',
    'Darken the edges to draw attention to the center. Zero removes the vignette.'
  ],
  grain: [
    '叠加细微颗粒，缓解大面积渐变过于平滑的观感。0 关闭颗粒。',
    'Add fine grain to smooth gradients. Set to zero for a clean image.'
  ],
  zoom: [
    '放大背景以突出主体，画面边缘会相应裁切。',
    'Magnify the background to emphasize its subject, cropping more from the edges.'
  ],
  motionSpeed: [
    '改变背景动画的快慢，100 为常速。仅影响背景运动。',
    'Set background animation speed. 100 is normal. Playback speed stays the same.'
  ],
  strength: [
    '改变背景运动的幅度。调低能减轻阅读歌词时的视觉干扰。',
    'Set how far background elements move. Lower it for less distraction behind lyrics.'
  ],
  motionFade: [
    '设置切换背景时的过渡时长。单位为毫秒，0 表示立即切换。',
    'Set the transition between backgrounds in milliseconds. Zero switches immediately.'
  ],
  fps: [
    '限制动态背景的刷新率。降低可减少资源占用，频谱帧率单独设置。',
    'Limit background frames per second to reduce load. The spectrum has its own limit.'
  ]
} satisfies HelpSection
