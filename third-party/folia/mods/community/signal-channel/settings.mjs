/**
 * 失真频道的 Folium 设置 schema：Zilux2 v1.3.18 signalSettings.ts 的全部 41 个信号参数，
 * 加上 Folia 专用的 transparentBackground。范围、默认值与 signalOptions() 的 clamping 一致。
 *
 * 颜色优先级与上游相同：randomPalette 为 true 时 invert / followCover 不生效（optionsOf 会把它们置为 false）。
 * 灯光样式掩码按上游真实行为：解析为 0 时回退到 63（六种全开）。
 */
import { labelOf } from './i18n.mjs';

/** 数值参数：zh 为文案键；kind 只用于面板显示格式；value 必须与 Zilux2 v1.3.18 的 signalDefaults 相同。 */
export const SLIDERS = {
    // 镜头节奏
    chance: { zh: '随机环绕概率', min: 0, max: 100, step: 5, value: 35, kind: 'percent', desc: '每句歌词触发一次自动环绕的概率；短句也能触发，镜头按原速转完。0% 就不会自动环绕。' },
    restMs: { zh: '环绕后停留', min: 0, max: 8000, step: 100, value: 0, kind: 'hold', desc: '两次自动环绕之间额外停留的时间；0 为不额外停留。' },
    // 电视画面
    glitch: { zh: '电视故障', min: 0, max: 100, step: 5, value: 80, kind: 'percent', desc: '每个电视屏的故障强度；0% 关闭。' },
    flicker: { zh: '电视频闪概率', min: 0, max: 100, step: 5, value: 30, kind: 'percent', desc: '任意一块电视随机出现短暂 CRT 频闪的概率；0% 关闭。' },
    transition: { zh: '文字出入场', min: 0, max: 100, step: 5, value: 80, kind: 'percent', desc: '换句时文字与屏幕内容的进出场强度；快速换句时自动减弱，0% 关闭。' },
    // 故障切换
    wordSwitch: { zh: '逐词换样式概率', min: 0, max: 100, step: 5, value: 45, kind: 'percent', desc: '每个唱词开始时，各屏单独换一次故障样式的概率；0% 只在换句时切换。' },
    sweepGap: { zh: '顺序间隔', min: 0, max: 250, step: 5, value: 65, kind: 'ms', desc: '顺序切换时，相邻两块屏之间的等待时间。' },
    // 镜头特效
    cameraGlitch: { zh: '镜头故障', min: 0, max: 100, step: 5, value: 55, kind: 'percent', desc: '自动环绕与快速镜头运动时，全屏错位、扫描线等镜头故障的强度；0% 关闭。' },
    turnFx: { zh: '旋转失真', min: 0, max: 100, step: 5, value: 75, kind: 'percent', desc: '自动环绕开始时全屏镜头失真的强度；0% 关闭。' },
    turnMs: { zh: '失真时长', min: 100, max: 4000, step: 50, value: 900, kind: 'ms', desc: '自动环绕开始后全屏失真保留的时长；超时后平滑淡出。' },
    // 舞台灯光
    spotlights: { zh: '舞台聚光灯', min: 0, max: 100, step: 5, value: 100, kind: 'percent', desc: '四盏聚光灯在几套阵型间平滑切换并照到电视塔上；0% 关闭。' },
    glow: { zh: '辉光强度', min: 0, max: 100, step: 5, value: 75, kind: 'percent', desc: '辉光会同时照亮电视主体与周围音箱，并产生泛光；调到 0% 可关闭。' },
    // 灯光样式
    lightEvery: { zh: '换型节拍', min: 1, max: 16, step: 1, value: 8, kind: 'beats', desc: '每 N 拍切换一次灯光样式（1–16 拍）。' },
    lightGlide: { zh: '换型过渡', min: 0, max: 100, step: 5, value: 40, kind: 'percent', desc: '样式切换时过渡的缓动长度；数值越大切换越缓。' },
    // 吊顶灯具
    lampFlow: { zh: '变色幅度', min: 0, max: 100, step: 5, value: 100, kind: 'percent', desc: '六个风扇灯和中央灯盘按左到右的顺序依次渐变颜色，相邻灯错开半个色阶；可单独选择随低频响度呼吸，或随鼓点脉冲。' },
    lampFlowSpeed: { zh: '变色速度', min: 0, max: 200, step: 5, value: 200, kind: 'percent', desc: '吊顶灯具颜色流动的速度（0–200%）。' },
    audioPulse: { zh: '音频律动', min: 0, max: 150, step: 5, value: 150, kind: 'percent', desc: '音频律动关闭时，灯具和舞台灯光会保持满律动的峰值亮度常亮，不再随声音压暗；调高会放大律动幅度。' },
    // 镜头撞击
    shakeChance: { zh: '撞击概率', min: 0, max: 100, step: 5, value: 40, kind: 'percent', desc: '换句时按概率触发一次弹性镜头撞击；调到 0% 完全关闭。' },
    shakeElastic: { zh: '撞击弹性', min: 0.3, max: 5, step: 0.05, value: 3.4, kind: 'fixed2', desc: '弹簧包络的弹性系数；越大回弹越久。' },
    shakeX: { zh: '横向位移', min: 0, max: 320, step: 1, value: 51, kind: 'px', desc: '撞击时镜头横向摆动的最大幅度（1080 参考像素）。' },
    shakeY: { zh: '纵向位移', min: 0, max: 320, step: 1, value: 73, kind: 'px', desc: '撞击时镜头纵向摆动的最大幅度（1080 参考像素）。' },
    shakeZ: { zh: 'Z 推拉', min: 0, max: 400, step: 1, value: 18, kind: 'px', desc: '撞击时镜头沿 Z 轴的推拉幅度。' },
    shakeDepth: { zh: 'Z 压缩', min: 0, max: 24, step: 0.5, value: 0, kind: 'depth', desc: '撞击瞬间镜头沿 Z 轴压缩的百分比。' },
    shakeRollDeg: { zh: '撞击滚转', min: 0, max: 8, step: 0.1, value: 6.5, kind: 'deg', desc: '撞击时镜头滚转的最大角度。' },
    shakeAttack: { zh: '撞击入场', min: 0.01, max: 0.6, step: 0.01, value: 0.32, kind: 'sec2', desc: '撞击达到峰值所需的时间（秒）。' },
    shakeSwing: { zh: '撞击回摆', min: 0, max: 4, step: 0.05, value: 0.4, kind: 'fixed2', desc: '撞击后的回摆强度；0 表示不回摆。' },
    shakeAt: { zh: '撞击时机', min: 0, max: 100, step: 1, value: 0, kind: 'percentInt', desc: '句内百分比：0% 即换句瞬间，100% 即句末。' },
    shakeDamping: { zh: '撞击削减', min: 0.2, max: 6, step: 0.05, value: 1.85, kind: 'fixed2', desc: '撞击包络的阻尼；越大衰减越快。' },
    shakeSpeedDamp: { zh: '高速弹性削弱', min: 0, max: 200, step: 1, value: 161, kind: 'percentInt', desc: '镜头移动越快，撞击幅度削弱越多；0% 不削弱，100% 时按完全削减计算。' },
    shakeSpeedFrom: { zh: '削弱起始速度', min: 0, max: 3000, step: 10, value: 20, kind: 'speed', desc: '镜头速度低于该值时不削弱；超过后逐渐增强削弱，约 1900 px/s 后达到最大。' },
};

/** 布尔参数。 */
export const TOGGLES = {
    transparentBackground: { zh: '透明背景', value: false, desc: '打开后隐藏整个舞台、体积光束与吊顶灯具，只保留四块歌词分屏与「01 ON AIR」牌（环绕到塔后时换成整句歌词大屏与亮边）；画布其余部分透明，露出 Folia 自己的背景。关闭即恢复完整舞台，可随时切换。' },
    randomPalette: { zh: '随机配色', value: true, desc: '每换一句歌词随机抽四种颜色重组舞台；打开时优先于跟随封面与反色开场。' },
    followCover: { zh: '跟随封面', value: false, desc: '按封面主色给灯光、歌词和电视画面取色；随机配色打开时失效。' },
    invert: { zh: '反色开场', value: false, desc: '冷光与暖光开场互换；随机配色或跟随封面打开时失效。' },
    lightRandom: { zh: '随机漫游', value: true, desc: '打开：在已启用样式里随机漫游，每次换到不同的一种；关闭：按启用顺序轮换。' },
};

/** 频段来源（'sound' | 'beat'）。 */
export const PULSE_SOURCES = [
    { value: 'sound', zh: '跟随声音' },
    { value: 'beat', zh: '跟随节拍' },
];

/** 换句故障切换方式（'mix' | 'sync' | 'sweep'）。 */
export const SWITCH_MODES = [
    { value: 'mix', zh: '随机同时 / 顺序' },
    { value: 'sync', zh: '同时切换' },
    { value: 'sweep', zh: '顺序切换' },
];

/** turnStyles 的 8 个镜头失真样式（bit 0..7），名称来自 Zilux2 worldSettingsPanel.ts 的 lensNames。 */
export const TURN_STYLES = ['横带错位', '纵向滚动', '棱镜色散', '旋转缩放', '横条乱序', '水波', '方块拼贴', '镜像折叠'];

/** lightStyles 的 6 个灯光样式（bit 0..5），名称来自 Zilux2 worldSettingsPanel.ts 的 styleNames。 */
export const LIGHT_STYLES = ['交叉 X', '双高双低', '反向交叉', '中央光柱', '四角拱门', '阶梯斜排'];

/** 歌词背景主题：下标 0 是「自动随机」（backdrop = -1），下标 n 对应 backdrop = n - 1。 */
export const BACKDROPS = ['自动随机', '原版辉光', '放射夕阳', '警示胶带', '复古海报', '监听磁带', '霓虹网格', '条码标签', '水墨印章', '重影字', '街头色块', '星月夜空', '故障封面', '心电律动'];

const GROUPS = {
    background: '背景',
    palette: '舞台配色',
    tv: '电视画面',
    switch: '故障切换',
    lens: '镜头特效',
    impact: '镜头撞击',
    lighting: '舞台灯光',
    lightStyles: '灯光样式',
    lamps: '吊顶灯具',
    rhythm: '镜头节奏',
};

const number = (key, group) => {
    const meta = SLIDERS[key];
    return {
        key,
        type: 'number',
        label: labelOf(meta.zh),
        group: labelOf(group),
        description: labelOf(meta.desc),
        min: meta.min,
        max: meta.max,
        step: meta.step,
        defaultValue: meta.value,
    };
};

const toggle = (key, group) => {
    const meta = TOGGLES[key];
    return {
        key,
        type: 'boolean',
        label: labelOf(meta.zh),
        group: labelOf(group),
        description: labelOf(meta.desc),
        defaultValue: meta.value,
    };
};

const select = (key, labelZh, group, options, value, desc) => ({
    key,
    type: 'select',
    label: labelOf(labelZh),
    group: labelOf(group),
    description: labelOf(desc),
    options: options.map((option) => ({ value: option.value, label: labelOf(option.zh) })),
    defaultValue: value,
});

export const SETTINGS = [
    // ── 频道 ──────────────────────────────────────────────────
    toggle('transparentBackground', GROUPS.background),
    {
        key: 'backdrop',
        type: 'number',
        label: labelOf('歌词背景'),
        group: labelOf(GROUPS.tv),
        description: labelOf('自动随机：每块歌词屏按当前歌句的意境挑选主题；也可固定其中一种。背景配色会跟随舞台配色一起过渡。'),
        min: -1,
        max: 12,
        step: 1,
        defaultValue: -1,
    },
    number('glitch', GROUPS.tv),
    number('flicker', GROUPS.tv),
    number('transition', GROUPS.tv),
    select('switchMode', '换句方式', GROUPS.switch, SWITCH_MODES, 'mix', '每句歌词的电视屏可同时换故障样式，也可按「顺序间隔」逐屏轮流换；「随机同时 / 顺序」会每句随机抽一种。逐词换样式概率控制每个唱词开始时各屏单独换一次样式的概率，调到 0% 只在换句时切换。'),
    number('wordSwitch', GROUPS.switch),
    number('sweepGap', GROUPS.switch),

    // ── 配色 ──────────────────────────────────────────────────
    toggle('randomPalette', GROUPS.palette),
    toggle('followCover', GROUPS.palette),
    toggle('invert', GROUPS.palette),

    // ── 灯光 ──────────────────────────────────────────────────
    number('spotlights', GROUPS.lighting),
    number('glow', GROUPS.lighting),
    select('beamSource', '聚光灯律动', GROUPS.lighting, PULSE_SOURCES, 'sound', '聚光灯可单独选择跟随声音（随低频响度）或跟随节拍（踩鼓点脉冲）。'),
    {
        key: 'lightStyles',
        type: 'number',
        label: labelOf('灯光样式'),
        group: labelOf(GROUPS.lightStyles),
        description: labelOf('可多选，至少保留一种；全部取消时会回退为六种全开（与 Zilux2 一致）。'),
        min: 0,
        max: 63,
        step: 1,
        defaultValue: 63,
    },
    toggle('lightRandom', GROUPS.lightStyles),
    select('styleSource', '换型触发', GROUPS.lightStyles, PULSE_SOURCES, 'sound', '跟随节拍：检测鼓点，每 N 拍滑向下一套样式；跟随声音：按低频能量起伏累计，越响换型越快。'),
    number('lightEvery', GROUPS.lightStyles),
    number('lightGlide', GROUPS.lightStyles),
    number('lampFlow', GROUPS.lamps),
    number('lampFlowSpeed', GROUPS.lamps),
    number('audioPulse', GROUPS.lamps),
    select('lampSource', '灯具律动', GROUPS.lamps, PULSE_SOURCES, 'sound', '吊顶灯具可单独选择跟随声音（随低频响度呼吸）或跟随节拍（随鼓点脉冲）。'),

    // ── 镜头 ──────────────────────────────────────────────────
    number('chance', GROUPS.rhythm),
    number('restMs', GROUPS.rhythm),
    number('cameraGlitch', GROUPS.lens),
    number('turnFx', GROUPS.lens),
    number('turnMs', GROUPS.lens),
    {
        key: 'turnStyles',
        type: 'number',
        label: labelOf('旋转失真样式'),
        group: labelOf(GROUPS.lens),
        description: labelOf('全屏失真只在自动环绕旋转开始时触发（手动拖动不会触发）：每次环绕从已启用样式里随机选一种并保持，超过「失真时长」后平滑淡出；强度由「旋转失真」控制。'),
        min: 0,
        max: 255,
        step: 1,
        defaultValue: (1 << 2) | (1 << 3),
    },

    // ── 撞击 ──────────────────────────────────────────────────
    number('shakeChance', GROUPS.impact),
    number('shakeElastic', GROUPS.impact),
    number('shakeX', GROUPS.impact),
    number('shakeY', GROUPS.impact),
    number('shakeZ', GROUPS.impact),
    number('shakeDepth', GROUPS.impact),
    number('shakeRollDeg', GROUPS.impact),
    number('shakeAttack', GROUPS.impact),
    number('shakeSwing', GROUPS.impact),
    number('shakeAt', GROUPS.impact),
    number('shakeDamping', GROUPS.impact),
    number('shakeSpeedDamp', GROUPS.impact),
    number('shakeSpeedFrom', GROUPS.impact),
];

/** 所有 schema 字段的默认值（含 Folia 专用的 transparentBackground）。 */
export const DEFAULTS = Object.fromEntries(SETTINGS.map((field) => [field.key, field.defaultValue]));

/** 只含上游 41 个信号参数的默认值，应逐项等于 Zilux2 v1.3.18 的 signalDefaults。 */
export const SIGNAL_DEFAULTS = Object.fromEntries(
    Object.entries(DEFAULTS).filter(([key]) => key !== 'transparentBackground'),
);

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * 把 Folia 的标量设置翻成 Zilux2 的 SignalOptions；clamping、默认值回退、类型检查与主 palette 优先级
 * 逐条对应 signalSettings.ts 的 signalOptions()（纯函数，不读写 localStorage）。
 * 返回值额外带 transparentBackground（Folia 专用，引擎忽略它，由 client 用来切透明模式）。
 */
export const optionsOf = (values) => {
    const raw = { ...DEFAULTS, ...(values && typeof values === 'object' ? values : {}) };
    const percent = (key, max = 100) => {
        const value = raw[key];
        return finite(value) ? Math.min(max, Math.max(0, value)) : DEFAULTS[key];
    };
    const range = (key, lo, hi, fallback) => {
        const value = raw[key];
        return finite(value) ? Math.min(hi, Math.max(lo, value)) : fallback;
    };
    const options = {
        chance: percent('chance'),
        restMs: finite(raw.restMs) ? Math.min(8000, Math.max(0, raw.restMs)) : DEFAULTS.restMs,
        invert: raw.randomPalette === true ? false : raw.invert === true,
        followCover: raw.randomPalette === true ? false : raw.followCover === true,
        randomPalette: typeof raw.randomPalette === 'boolean' ? raw.randomPalette : DEFAULTS.randomPalette,
        glitch: percent('glitch'),
        flicker: percent('flicker'),
        cameraGlitch: percent('cameraGlitch'),
        turnFx: percent('turnFx'),
        turnStyles: finite(raw.turnStyles) ? Math.trunc(raw.turnStyles) & 255 : DEFAULTS.turnStyles,
        turnMs: range('turnMs', 100, 4000, DEFAULTS.turnMs),
        transition: percent('transition'),
        spotlights: percent('spotlights'),
        glow: percent('glow'),
        lightStyles: finite(raw.lightStyles) ? (Math.trunc(raw.lightStyles) & 63) || 63 : DEFAULTS.lightStyles,
        lightRandom: raw.lightRandom !== false,
        lightEvery: finite(raw.lightEvery) ? Math.min(16, Math.max(1, Math.round(raw.lightEvery))) : DEFAULTS.lightEvery,
        lightGlide: percent('lightGlide'),
        lampFlow: percent('lampFlow'),
        lampFlowSpeed: finite(raw.lampFlowSpeed) ? Math.min(200, Math.max(0, raw.lampFlowSpeed)) : DEFAULTS.lampFlowSpeed,
        audioPulse: percent('audioPulse', 150),
        lampSource: raw.lampSource === 'sound' || raw.lampSource === 'beat' ? raw.lampSource : DEFAULTS.lampSource,
        beamSource: raw.beamSource === 'sound' || raw.beamSource === 'beat' ? raw.beamSource : DEFAULTS.beamSource,
        styleSource: raw.styleSource === 'sound' || raw.styleSource === 'beat' ? raw.styleSource : DEFAULTS.styleSource,
        shakeChance: range('shakeChance', 0, 100, DEFAULTS.shakeChance),
        shakeElastic: range('shakeElastic', 0.3, 5, DEFAULTS.shakeElastic),
        shakeX: range('shakeX', 0, 320, DEFAULTS.shakeX),
        shakeY: range('shakeY', 0, 320, DEFAULTS.shakeY),
        shakeZ: range('shakeZ', 0, 400, DEFAULTS.shakeZ),
        shakeDepth: range('shakeDepth', 0, 24, DEFAULTS.shakeDepth),
        shakeRollDeg: range('shakeRollDeg', 0, 8, DEFAULTS.shakeRollDeg),
        shakeAttack: range('shakeAttack', 0.01, 0.6, DEFAULTS.shakeAttack),
        shakeSwing: range('shakeSwing', 0, 4, DEFAULTS.shakeSwing),
        shakeAt: range('shakeAt', 0, 100, DEFAULTS.shakeAt),
        shakeDamping: range('shakeDamping', 0.2, 6, DEFAULTS.shakeDamping),
        shakeSpeedDamp: range('shakeSpeedDamp', 0, 200, DEFAULTS.shakeSpeedDamp),
        shakeSpeedFrom: range('shakeSpeedFrom', 0, 3000, DEFAULTS.shakeSpeedFrom),
        wordSwitch: range('wordSwitch', 0, 100, DEFAULTS.wordSwitch),
        switchMode: raw.switchMode === 'sync' || raw.switchMode === 'sweep' ? raw.switchMode : 'mix',
        sweepGap: range('sweepGap', 0, 250, DEFAULTS.sweepGap),
        backdrop: finite(raw.backdrop) && raw.backdrop >= 0 ? Math.min(12, Math.floor(raw.backdrop)) : DEFAULTS.backdrop,
    };
    return { ...options, transparentBackground: Boolean(raw.transparentBackground) };
};
