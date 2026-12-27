/**
 * 流麻闪粉 Sandglint 的 Folia 设置 schema 与 Zilux2 v1.4.0 上游参数表。
 *
 * 全部 60 个上游参数（settings.ts 的 48 个 sliders + 12 个 choices）以 defaults 为全集，
 * 另加 Folia 自己的 transparentBackground。数值范围/步进/默认值与 v5 默认配方逐项一致。
 *
 * 上游的 choices 是 0..N-1 的数字下标；Folia schema 的 select 只收字符串，所以 select
 * 存 '0'..'N-1'（defaultValue 也是字符串），optionsOf() 再换回数字下标交给引擎。
 * optionsOf() 同时接受数字与数字字符串，方便 settings.set(patch) 两种写法以及旧值迁移。
 */
import { labelOf } from './i18n.mjs';

/** 上游 palettes：第一项是文案，后面是 5 个色块。 */
export const PALETTES = [
  ['原彩', '#ff7511', '#1c40ff', '#ff2113', '#0eff8e', '#7513ff'],
  ['琥珀', '#ff9b35', '#ffd983', '#ff6740', '#fff3b0', '#ffb441'],
  ['冰川', '#7ddaff', '#809aff', '#77ffe1', '#3aa2ff', '#bac5ff'],
  ['霞光', '#ff719b', '#ffb577', '#f192ff', '#fd7890', '#ff985b'],
  ['青瓷', '#63f9c3', '#42bfc7', '#91f099', '#72effa', '#4bae8a'],
  ['月白', '#f1f6ff', '#f1f6ff', '#f1f6ff', '#f1f6ff', '#f1f6ff'],
];

/** 每个文字入场选项对应一句说明（对应上游 sandglintSettingsPanel 的 detail 数组）。 */
export const ENTRY_HINTS = [
  '每个字独立取用重合的七种字形动作：盖印、侧滑、上浮、弹出、折展、摆入、旋入。',
  '盖印：从上方压下，先放大再压回原位。',
  '侧滑：从左右一侧滑入并横向收窄。',
  '上浮：从字行下方浮起，纵向拉长后落定。',
  '弹出：从小放大到原位，带一点回弹。',
  '折展：纵向压扁、横向展开，再折回字形。',
  '摆入：从侧下方摆动入位，像钟摆一样收住。',
  '旋入：从侧下方绕回原位，途中旋转并缩放。',
];

/** 48 个滑块：label 是上游 label；value 是 v5 默认值；tab/group 只决定面板位置。 */
export const SLIDERS = {
  // 动效 · 逐字入场
  motion: { label: '逐字动态', min: 0, max: 150, step: 5, value: 100, unit: '%', tab: 'motion', group: '逐字入场' },
  fade: { label: '逐字渐显', min: 0, max: 800, step: 20, value: 500, unit: ' ms', tab: 'motion', group: '逐字入场' },
  stretch: { label: '落定拉伸', min: 0, max: 150, step: 5, value: 150, unit: '%', tab: 'motion', group: '逐字入场' },
  // 动效 · 落定弹性
  elastic: { label: '弹性大小', min: 0, max: 200, step: 5, value: 150, unit: '%', tab: 'motion', group: '落定弹性' },
  elasticSoft: { label: '弹性柔和度', min: 0, max: 100, step: 5, value: 80, unit: '%', tab: 'motion', group: '落定弹性' },
  // 动效 · 整句入场
  sentenceTilt: { label: '整句倾角', min: 0, max: 45, step: 1, value: 0, unit: '°', tab: 'motion', group: '整句入场' },
  sentenceTime: { label: '整句时长', min: 800, max: 4500, step: 100, value: 2200, unit: ' ms', tab: 'motion', group: '整句入场' },
  // 动效 · 逐词停留与融化
  hold: { label: '最短停留', min: 0, max: 3200, step: 50, value: 1550, unit: ' ms', tab: 'motion', group: '逐词停留与融化' },
  dissolve: { label: '融化时长', min: 400, max: 3500, step: 50, value: 1600, unit: ' ms', tab: 'motion', group: '逐词停留与融化' },
  fresh: { label: '融化亮度', min: 0, max: 180, step: 5, value: 100, unit: '%', tab: 'motion', group: '逐词停留与融化' },
  swirl: { label: '词尾涡流', min: 0, max: 200, step: 5, value: 0, unit: '%', tab: 'motion', group: '逐词停留与融化' },
  // 排版 · 文字
  size: { label: '字号', min: 45, max: 155, step: 1, value: 94, unit: '%', tab: 'layout', group: '文字' },
  weight: { label: '字重', min: 300, max: 900, step: 100, value: 700, unit: '', tab: 'layout', group: '字形' },
  tracking: { label: '字间距', min: 0, max: 14, step: 1, value: 4, unit: '%', tab: 'layout', group: '字形' },
  spacing: { label: '词间距', min: 30, max: 220, step: 5, value: 100, unit: '%', tab: 'layout', group: '字形' },
  // 排版 · 行与位置
  rows: { label: '行距', min: 85, max: 160, step: 1, value: 99, unit: '%', tab: 'layout', group: '行与位置' },
  width: { label: '每行宽度', min: 40, max: 93, step: 1, value: 79, unit: '%', tab: 'layout', group: '行与位置' },
  height: { label: '纵向位置', min: 18, max: 78, step: 1, value: 46, unit: '%', tab: 'layout', group: '行与位置' },
  // 排版 · 笔画光影
  shadow: { label: '文字阴影', min: 0, max: 100, step: 2, value: 18, unit: '%', tab: 'layout', group: '笔画光影' },
  bevel: { label: '笔画立体感', min: 0, max: 100, step: 5, value: 30, unit: '%', tab: 'layout', group: '笔画光影' },
  tint: { label: '文字色彩', min: 0, max: 100, step: 2, value: 34, unit: '%', tab: 'layout', group: '笔画光影' },
  // 配色
  sceneTint: { label: '背景染色', min: 0, max: 100, step: 5, value: 65, unit: '%', tab: 'palette', group: '场景颜色' },
  light: { label: '背景亮度', min: 20, max: 160, step: 5, value: 90, unit: '%', tab: 'palette', group: '光线与质感' },
  bloom: { label: '辉光', min: 0, max: 180, step: 5, value: 90, unit: '%', tab: 'palette', group: '光线与质感' },
  grain: { label: '胶片颗粒', min: 0, max: 150, step: 5, value: 55, unit: '%', tab: 'palette', group: '光线与质感' },
  // 闪粉
  speed: { label: '流速', min: 0, max: 180, step: 5, value: 100, unit: '%', tab: 'dust', group: '画质与流动' },
  persistence: { label: '颜料留存', min: 5, max: 100, step: 5, value: 45, unit: ' 秒', tab: 'dust', group: '画质与流动' },
  ink: { label: '底色补充', min: 0, max: 180, step: 5, value: 100, unit: '%', tab: 'dust', group: '画质与流动' },
  flakes: { label: '微片大小', min: 40, max: 170, step: 5, value: 85, unit: '%', tab: 'dust', group: '闪粉微片' },
  sparkle: { label: '闪烁强度', min: -150, max: 150, step: 5, value: 35, unit: '%', tab: 'dust', group: '闪粉微片' },
  // 镜头 · 手动视角
  sensitivity: { label: '操作灵敏度', min: 20, max: 200, step: 5, value: 100, unit: '%', tab: 'camera', group: '手动视角' },
  yaw: { label: '水平旋转', min: -180, max: 180, step: 1, value: -1, unit: '°', tab: 'camera', group: '手动视角' },
  tilt: { label: '俯视角度', min: 27, max: 88, step: 1, value: 88, unit: '°', tab: 'camera', group: '手动视角' },
  zoom: { label: '缩放', min: 50, max: 260, step: 1, value: 100, unit: '%', tab: 'camera', group: '手动视角' },
  panX: { label: '横向平移', min: -300, max: 300, step: 1, value: 0, unit: '%', tab: 'camera', group: '手动视角' },
  panY: { label: '纵向平移', min: -300, max: 300, step: 1, value: 0, unit: '%', tab: 'camera', group: '手动视角' },
  // 镜头 · 3D 跟随运镜
  camFollow: { label: '跟随镜头', min: 0, max: 150, step: 5, value: 150, unit: '%', tab: 'camera', group: '3D 跟随运镜' },
  camSwing: { label: '环绕摆动', min: 0, max: 25, step: 0.5, value: 8, unit: '°', tab: 'camera', group: '3D 跟随运镜' },
  camNod: { label: '俯仰呼吸', min: 0, max: 18, step: 0.5, value: 4, unit: '°', tab: 'camera', group: '3D 跟随运镜' },
  camRoll: { label: '镜头倾斜', min: 0, max: 10, step: 0.5, value: 2.5, unit: '°', tab: 'camera', group: '3D 跟随运镜' },
  camSwell: { label: '句内推近', min: 0, max: 15, step: 0.5, value: 7, unit: '%', tab: 'camera', group: '3D 跟随运镜' },
  camRelax: { label: '间奏拉远', min: 0, max: 15, step: 0.5, value: 6, unit: '%', tab: 'camera', group: '3D 跟随运镜' },
  camOverlap: { label: '镜头错帧', min: 0, max: 2000, step: 50, value: 800, unit: ' ms', tab: 'camera', group: '3D 跟随运镜' },
  camKick: { label: '换句冲击', min: 0, max: 120, step: 5, value: 45, unit: '%', tab: 'camera', group: '3D 跟随运镜' },
  camSoft: { label: '运镜柔和', min: 10, max: 150, step: 2, value: 56, unit: '%', tab: 'camera', group: '3D 跟随运镜' },
  camHandheld: { label: '手持呼吸', min: 0, max: 150, step: 5, value: 50, unit: '%', tab: 'camera', group: '3D 跟随运镜' },
  // 镜头 · 焦点与景深
  focus: { label: '对焦偏移', min: -100, max: 100, step: 1, value: 0, unit: '%', tab: 'camera', group: '焦点与景深' },
  aperture: { label: '景深虚化', min: 0, max: 180, step: 5, value: 80, unit: '%', tab: 'camera', group: '焦点与景深' },
};

const choice = (label, value, options, tab, group) => ({
  label,
  value,
  options: options.map((text, index) => ({ value: index, label: text })),
  tab,
  group,
});

/** 12 个枚举项（上游 choices）：value 是默认下标，options 是显示文案。 */
export const CHOICES = {
  entry: choice('文字入场', 0, ['逐字混合', '盖印', '侧滑', '上浮', '弹出', '折展', '摆入', '旋入'], 'motion', '逐字入场'),
  sentence: choice('整句入场', 1, ['关闭', '开启'], 'motion', '整句入场'),
  release: choice('融化顺序', 0, ['逐词融化', '整句融化'], 'motion', '逐词停留与融化'),
  showLyrics: choice('显示歌词', 1, ['关闭', '开启'], 'layout', '文字'),
  font: choice('备用字体', 0, ['黑体', '宋体', '圆体', '楷体'], 'layout', '文字'),
  placement: choice('排版位置', 0, ['错落排列', '居中', '靠左', '靠右'], 'layout', '文字'),
  followCover: choice('配色方式', 0, ['固定配色', '跟随封面'], 'palette', '配色来源'),
  palette: choice('色板', 0, PALETTES.map((row) => row[0]), 'palette', '配色来源'),
  free: choice('自由视角', 1, ['锁定', '开启'], 'camera', '视角模式'),
  cameraMode: choice('运镜方式', 1, ['原有视角', '跟随运镜'], 'camera', '视角模式'),
  quality: choice('画质', 1, ['节能', '均衡', '精细'], 'dust', '画质与流动'),
  flow: choice('流动方向', 0, ['循环变化', '上升', '横流', '下沉', '涡流'], 'dust', '画质与流动'),
};

/** 上游 settings.ts defaults 的数值全集（以 v5 默认配方为准）。 */
export const UPSTREAM_DEFAULTS = Object.freeze({
  ...Object.fromEntries(Object.entries(SLIDERS).map(([key, meta]) => [key, meta.value])),
  ...Object.fromEntries(Object.entries(CHOICES).map(([key, meta]) => [key, meta.value])),
});

/** 上游默认值 + Folia 透明背景开关；枚举仍是数字下标，和引擎输入一致。 */
export const DEFAULTS = Object.freeze({ transparentBackground: false, ...UPSTREAM_DEFAULTS });

/** 面板五个页签及其分组；每个上游字段恰好出现一次（测试核对）。 */
export const TABS = [
  {
    id: 'motion',
    label: '动效',
    groups: [
      { label: '逐字入场', keys: ['entry', 'motion', 'fade', 'stretch'] },
      { label: '落定弹性', keys: ['elastic', 'elasticSoft'] },
      { label: '整句入场', keys: ['sentence', 'sentenceTilt', 'sentenceTime'] },
      { label: '逐词停留与融化', keys: ['release', 'hold', 'dissolve', 'fresh', 'swirl'] },
    ],
  },
  {
    id: 'layout',
    label: '排版',
    groups: [
      { label: '文字', keys: ['showLyrics', 'font', 'placement'] },
      { label: '字形', keys: ['size', 'weight', 'tracking', 'spacing'] },
      { label: '行与位置', keys: ['width', 'rows', 'height'] },
      { label: '笔画光影', keys: ['shadow', 'bevel', 'tint'] },
    ],
  },
  {
    id: 'palette',
    label: '配色',
    groups: [
      { label: '配色来源', keys: ['followCover', 'palette'] },
      { label: '场景颜色', keys: ['sceneTint'] },
      { label: '光线与质感', keys: ['light', 'bloom', 'grain'] },
    ],
  },
  {
    id: 'dust',
    label: '闪粉',
    groups: [
      { label: '画质与流动', keys: ['quality', 'flow', 'speed', 'persistence', 'ink'] },
      { label: '闪粉微片', keys: ['flakes', 'sparkle'] },
    ],
  },
  {
    id: 'camera',
    label: '镜头',
    groups: [
      { label: '视角模式', keys: ['cameraMode', 'free'] },
      { label: '手动视角', keys: ['sensitivity', 'yaw', 'tilt', 'zoom', 'panX', 'panY'] },
      {
        label: '3D 跟随运镜',
        keys: ['camFollow', 'camSwing', 'camNod', 'camRoll', 'camSwell', 'camRelax', 'camOverlap', 'camKick', 'camSoft', 'camHandheld'],
      },
      { label: '焦点与景深', keys: ['focus', 'aperture'] },
    ],
  },
];

/** 所有上游字段的 key，按上游 settings.ts 的顺序（sliders → choices），不含 transparentBackground。 */
export const UPSTREAM_KEYS = [...Object.keys(SLIDERS), ...Object.keys(CHOICES)];

/** 宿主 schema 的默认值：select 用字符串，其余与 DEFAULTS 一致。 */
export const HOST_DEFAULTS = Object.freeze({
  transparentBackground: false,
  ...Object.fromEntries(Object.entries(SLIDERS).map(([key, meta]) => [key, meta.value])),
  ...Object.fromEntries(Object.entries(CHOICES).map(([key, meta]) => [key, String(meta.value)])),
});

function fieldOf(key) {
  return SLIDERS[key] ? { kind: 'slider', meta: SLIDERS[key] } : CHOICES[key] ? { kind: 'choice', meta: CHOICES[key] } : null;
}

const numberField = (key, meta) => ({
  key,
  type: 'number',
  label: labelOf(meta.label),
  group: labelOf(meta.group),
  min: meta.min,
  max: meta.max,
  step: meta.step,
  defaultValue: meta.value,
});

const selectField = (key, meta) => ({
  key,
  type: 'select',
  label: labelOf(meta.label),
  group: labelOf(meta.group),
  options: meta.options.map((option) => ({ value: String(option.value), label: labelOf(option.label) })),
  defaultValue: String(meta.value),
});

/** Folia schema：透明背景在最前，随后按 TABS 的顺序排 60 个上游字段。 */
export const SETTINGS = [
  {
    key: 'transparentBackground',
    type: 'boolean',
    label: labelOf('透明背景'),
    group: labelOf('透明背景'),
    description: labelOf('打开后隐藏流麻闪粉的流体颜料、闪粉与 WebGL 场景，改用带描边和阴影的透明歌词层，只保留歌词与闪粉，露出 Folia 自己的背景；浅色、彩色、深色背景都可读。关闭后恢复完整上游画面。'),
    defaultValue: false,
  },
  ...TABS.flatMap((tab) =>
    tab.groups.flatMap((group) =>
      group.keys.map((key) => {
        const field = fieldOf(key);
        if (!field) throw new Error(`settings: unknown key ${key} in TABS`);
        return field.kind === 'slider' ? numberField(key, field.meta) : selectField(key, field.meta);
      }),
    ),
  ),
];

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

/** 把宿主值（select 的字符串下标 / 数字下标 / 数字 / 缺值）规范成上游 Settings。 */
export const optionsOf = (values) => {
  const source = values && typeof values === 'object' && !Array.isArray(values) ? values : {};
  const result = {
    transparentBackground: typeof source.transparentBackground === 'boolean' ? source.transparentBackground : false,
  };
  for (const [key, meta] of Object.entries(SLIDERS)) {
    const value = source[key];
    result[key] = finite(value) ? Math.min(meta.max, Math.max(meta.min, value)) : meta.value;
  }
  for (const [key, meta] of Object.entries(CHOICES)) {
    const value = source[key];
    let index = NaN;
    if (typeof value === 'number') index = value;
    else if (typeof value === 'string' && /^\d+$/.test(value.trim())) index = Number(value.trim());
    result[key] = Number.isInteger(index) && index >= 0 && index < meta.options.length ? index : meta.value;
  }
  return result;
};

/** 面板写入时，select 必须写字符串；数字字段写数字。 */
export const hostValueFor = (key, value) => (CHOICES[key] ? String(value) : value);

/** 当前语言下的色板名。 */
export const paletteName = (index, locale) => labelOf(PALETTES[index]?.[0] ?? PALETTES[0][0]);
