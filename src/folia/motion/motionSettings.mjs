// Independent controls for the public Lyrics Motion 1.5.3 feature set.
// The values saved by the first LightMusic version (including numeric presets)
// remain valid. Preview selectors never write to the rotation checkboxes.
import { choice, label } from './kinetic.mjs'

const names = (zh, en) => zh.split(' ').map((text, i) => [String(i), text, en.split('|')[i]])
export const layouts = names(
  '基线流动 堆叠 主视觉 阶梯 立柱 对角 居中 网格 锯齿 十字 画框 高塔 拱形 金字塔 波浪 螺旋 回声 倒影 圆环 转角 斜切拖影 广告牌 引语 打字机 首字放大 错落 散布 大字报 攀爬 首尾强调 头条 双柱 旗帜 扇形 剪贴 斜叠 书挡 菱形',
  'Baseline|Stack|Hero|Steps|Column|Diagonal|Centered|Grid|Zigzag|Cross|Frame|Tower|Arch|Pyramid|Wave|Spiral|Echo|Reflection|Ring|Corner|Slanted trail|Billboard|Quote|Typewriter|Drop cap|Stagger|Scatter|Placard|Climb|Bookends|Headline|Twin columns|Flag|Fan|Collage|Tilted stack|Brackets|Diamond')
export const posters = names(
  '色条揭幕 冲击 巨字 方框印章 逐级上升 杂志标题 分屏 横幅 英文打字 跑马灯 渐强 对列 荧光笔 章节 快切',
  'Color reveal|Impact|Giant|Stamp|Steps|Editorial|Split screen|Banner|Typing|Marquee|Crescendo|Facing columns|Highlighter|Chapter|Quick cuts')
export const entries = names(
  '弹出 落下 重力坠落 横冲 推近 旋转 淡入 升起 横向擦入 中分 圆形展开 翻牌 开门 拉伸 压扁 弹性 倾斜滑入 飞入 绕入 逐字落 逐字浪 碰撞',
  'Pop|Drop|Gravity|Slam|Zoom|Spin|Fade|Rise|Wipe|Split|Iris|Flip|Doors|Stretch|Squash|Spring|Slanted slide|Fly in|Orbit|Cascade|Ripple|Collision')

const number = (key, zh, en, defaultValue, min = 0, max = 100, step = 5) =>
  ({ key, type: 'number', label: label(zh, en), min, max, step, defaultValue })
const toggle = (key, zh, en, defaultValue = true) => ({ key, type: 'boolean', label: label(zh, en), defaultValue })
const color = (key, zh, en, defaultValue) => ({ key, type: 'color', label: label(zh, en), defaultValue })
const auto = ['auto', '无 · 按勾选轮换', 'None · use selection']
const follow = ['follow', '跟随唱词', 'Follow words']
const continuous = ['continuous', '一镜到底', 'One take']
const group = (zh, en, ...fields) => fields.map(field => ({ ...field, group: label(zh, en) }))
const pool = (key, items) => items.map(([id, zh, en]) => toggle(key + id, zh, en))

export function controls(custom) {
  const camera = choice('camera', '运镜预设', 'Camera', custom ? [follow, continuous,
    ['auto', '自动运镜', 'Automatic'], ['pulse', '节奏推拉', 'Rhythmic zoom'],
    ['quiet', '轻微移动', 'Drift'], ['still', '固定', 'Fixed']] : [continuous, follow])
  const transition = choice('transition', '句子转场', 'Line transition', [
    ['cut','直接切换','Cut'], ['fade','淡出淡入','Fade'], ['rise','上推','Slide up'], ['push','推近','Push in']])
  return [
    ...custom ? group('实时预览 · 不更改勾选', 'Live preview · keeps selections',
      choice('layout', '文字构图预览', 'Layout preview', [auto, ...layouts]),
      choice('poster', '动效海报预览 · 优先于文字', 'Poster preview · overrides layout', [auto, ['none','关闭海报','Disable posters'], ...posters]),
      choice('entrance', '进场预览 · 海报使用内置动效', 'Entrance preview · text only', [auto, ...entries])) : [],
    ...group('播放效果', 'Playback',
      ...custom ? [
        choice('preset', '风格预设', 'Style preset', [['custom','自定义','Custom'],['calm','清静','Calm'],['balanced','均衡','Balanced'],['hype','炸场','Hype'],['chaotic','混乱','Chaotic']]),
        choice('face', '主字体', 'Primary typeface', [['auto','跟随轻音','Player'],['narrow','窄体','Condensed'],['black','黑体','Black'],['impact','粗冲击','Impact'],['serif','衬线斜体','Italic serif'],['mono','等宽','Monospace']])
      ] : [],
      camera, number('variety','构图混乱程度 (%)','Composition variety (%)',35),
      number('smoothing','镜头平滑度 (%)','Camera smoothing (%)',50),
      number('travel','镜头移动强度 (%)','Camera travel (%)',65),
      number('zoom','画布大小 (%)','Canvas scale (%)',110,60,140)),
    ...group('一镜到底', 'One take',
      number('trail','前句留影不透明度 (%)','Trail opacity (%)',25,0,50),
      number('duration','留影时间（秒，含退场）','Trail lifetime (s)',1,0,5,0.05),
      choice('exit','留影退场','Trail exit',[['fade','渐隐','Fade'],['blur','模糊渐隐','Blur'],['shrink','缩小渐隐','Shrink'],['cut','直接消失','Cut']]),
      ...custom ? [
        choice('direction','移镜方向','Direction',[['auto','自动转向','Auto'],['right','向右','Right'],['down','向下','Down'],['left','向左','Left'],['up','向上','Up']]),
        number('travelMs','移镜时长上限 (ms)','Travel limit (ms)',750,250,1200,50),
        number('roll','移镜倾角 (°)','Roll (°)',6,0,18,1), number('pullback','移镜拉远 (%)','Pull back (%)',30,0,80),
        toggle('waitEnd','等末音唱完再移镜','Wait for final syllable',false)
      ] : []),
    ...group('跟随唱词', 'Follow words',
      transition,
      ...custom ? [toggle('inheritWord','共词继承','Carry shared words'),
        choice('match','共词匹配范围','Match shared words',[['edges','优先句尾，其次句首','End, then start'],['end','仅句尾接句尾','End to end'],['start','仅句尾接句首','End to start'],['any','任意位置','Anywhere']])] : [],
      number('inherit','共词继承概率 (%)','Shared word chance (%)',30)),
    ...group('音乐响应', 'Music response',
      ...custom ? [number('reactivity','音乐呼吸 (%)','Breathing (%)',60),
        choice('beatMode','鼓点动效','Beat motion',[['both','整体弹跳与字块抖动','Bounce and shake'],['bounce','整体弹跳','Bounce'],['shake','字块抖动','Shake'],['off','关闭','Off']]),
        number('sensitivity','鼓点灵敏度 (%)','Beat sensitivity (%)',100,50,200)] : [],
      number('beat','鼓点力度 (%)','Beat strength (%)',70,0,150),
      toggle('flash','鼓点环境光','Beat lighting'),
      number('ambient','鼓点环境光 (%)','Ambient beat light (%)',30)),
    ...group('外观','Appearance', toggle('translation','显示译文','Translation'),
      toggle('lit','当前唱词发光','Highlight current word'),
      number('glow','当前唱词发光 (%)','Active word glow (%)',100,0,200),
      toggle('accent','跟随播放器主题色','Use player colors',false),
      ...custom ? [
        toggle('showSong','显示歌名和歌手','Title and artist',false),
        toggle('panel','副歌整屏换色','Chorus color panel',false),
        toggle('upper','英文强制大写','Uppercase English',false),
        number('fontScale','歌词字号倍率','Type scale',1,0.6,1.6,0.05),
        number('translationSize','译文字号 (%)','Translation size (%)',100,50,200),
        number('safe','底部安全区 (%)','Bottom inset (%)',0,0,30,1),
        number('horizontal','歌词水平偏移 (%)','Horizontal offset (%)',0,-20,20,1),
        number('vertical','歌词垂直偏移 (%)','Vertical offset (%)',0,-20,20,1),
        toggle('reset','句末镜头回正','Recenter after a line',false),
        toggle('customColor','自定义配色','Custom colors',false),
        color('highlight','强调色','Accent','#ff5679'), color('ink','歌词颜色','Lyrics','#f9f5ed'), color('tint','译文和歌名颜色','Translation and title','#ccd7ec')
      ] : []),
    ...custom ? [...group('文字构图 · 轮换','Layout pool',...pool('layout',layouts)),
      ...group('动效海报 · 轮换','Poster pool',...pool('poster',posters)),
      ...group('进场动画 · 轮换','Entrance pool',...pool('entrance',entries))] : []
  ]
}

const presets = {
  calm: { presetEntries: [6, 7, 8, 9], camera: 'quiet', variety: 10, travel: 20, beatMode: 'off', transition: 'fade', beat: 15 },
  balanced: { presetEntries: [0, 1, 3, 6, 7, 8, 11, 20], camera: 'follow', variety: 35, travel: 65, beatMode: 'bounce', transition: 'rise', beat: 65 },
  hype: { presetEntries: [0, 2, 4, 5, 14, 15, 17, 18, 21], camera: 'pulse', variety: 75, travel: 85, beatMode: 'both', transition: 'push', beat: 110 },
  chaotic: { presetEntries: entries.map((_, i) => i), camera: 'continuous', variety: 100, travel: 100, beatMode: 'both', direction: 'auto', roll: 15, beat: 135 }
}
export function options(settings) {
  return { ...settings, ...presets[settings.preset] }
}
