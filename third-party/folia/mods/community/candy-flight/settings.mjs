/**
 * 糖果飞行的 Folium 设置 schema 与 Zilux2 默认值。
 *
 * 数值、范围、步进和默认值来自 Zilux2 v1.3.16 的 candySettings.ts（sliders / defaults）。
 * 多选池在 Zilux2 是数组，Folia 的 schema 只收标量，所以五个池存成逗号分隔的下标文本；
 * 设置面板把它们画成多选按钮，空串表示「自动搭配」。
 */
import { labelOf, translate } from './i18n.mjs';

/** key -> { zh, min, max, step, value, kind }。kind 只用于面板显示（百分比 / 毫秒 / 段数）。 */
export const SLIDERS = {
    splitChance: { zh: '自动拆句概率', min: 0, max: 1, step: 0.05, value: 0.55, kind: 'percent' },
    maxParts: { zh: '每句最多', min: 2, max: 5, step: 1, value: 3, kind: 'parts' },
    flightSpeed: { zh: '穿梭速度', min: 0.55, max: 1.2, step: 0.05, value: 0.8, kind: 'percent' },
    expression: { zh: '唱词演绎', min: 0, max: 1.3, step: 0.05, value: 1, kind: 'percent' },
    dropHeight: { zh: '下坠高度', min: 0.55, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    depth: { zh: '纵深距离', min: 0.55, max: 1.65, step: 0.05, value: 1, kind: 'percent' },
    spacing: { zh: '画面间距', min: 1, max: 1.9, step: 0.01, value: 1.42, kind: 'percent' },
    spring: { zh: '文字弹性', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    jelly: { zh: '长音果冻摇晃', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    cameraSpring: { zh: '镜头回弹', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    levity: { zh: '漂浮幅度', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    travel: { zh: '换镜时长', min: 450, max: 1550, step: 50, value: 1050, kind: 'ms' },
    bank: { zh: '旋转幅度', min: 0, max: 1.3, step: 0.05, value: 1, kind: 'percent' },
    pull: { zh: '推拉幅度', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    guidance: { zh: '逐词引导幅度', min: 0, max: 1.4, step: 0.05, value: 1, kind: 'percent' },
    guideStar: { zh: '引导星亮度', min: 0, max: 1, step: 0.05, value: 0.8, kind: 'percent' },
    follow: { zh: '唱词跟随', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    response: { zh: '背景响应', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
    beat: { zh: '音乐律动', min: 0, max: 1.5, step: 0.05, value: 1, kind: 'percent' },
};

export const POOL_KEYS = ['paletteIds', 'layoutIds', 'routeIds', 'guideIds', 'styleIds'];

const GROUPS = {
    background: '透明背景',
    transparentHint: '打开后去掉全部背景与装饰，只保留文字和译文框，露出 Folia 自己的背景。',
    palette: '配色',
    keywordColors: '关键词着色',
    keywordColorsHint: '使用 Folia 主题里的关键词颜色（wordColors）给主歌词中命中的词上色；没有关键词时保持原配色。',
    interaction: '画面互动',
    deepSwitch: '纵深穿越开关',
    dropSwitch: '高空下坠开关',
    deepHint: '关闭后，自动运镜和自选轮换都会跳过全部纵深穿越镜头。',
    dropHint: '自动运镜会在长句间加入下坠。只选「下坠混剪」可连续轮换六种下坠镜头。',
    layouts: '画面排版',
    routes: '镜头路线',
    guides: '句内运镜',
    guidance: '唱词引导',
    rhythm: '镜头节奏',
    space: '空间与幅度',
    reveal: '显示方式',
    motion: '文字动效',
    entrance: '入场与拆句',
    keywords: '重点词',
    guideHint: '镜头按唱点提前移向下一个词。引导星亮度调到 0 可只保留运镜，引导幅度调到 0 恢复原来的跟随。',
    keywordsHint: '自动判断，或输入词语，用逗号隔开',
};

const number = (key, group) => {
    const meta = SLIDERS[key];
    return {
        key,
        type: 'number',
        label: labelOf(meta.zh),
        group: labelOf(group),
        min: meta.min,
        max: meta.max,
        step: meta.step,
        defaultValue: meta.value,
    };
};

export const SETTINGS = [
    {
        key: 'transparentBackground',
        type: 'boolean',
        label: labelOf('透明背景'),
        group: labelOf(GROUPS.background),
        description: labelOf(GROUPS.transparentHint),
        defaultValue: false,
    },
    { key: 'paletteIds', type: 'text', label: labelOf(GROUPS.palette), group: labelOf(GROUPS.palette), defaultValue: '' },
    {
        key: 'keywordColors',
        type: 'boolean',
        label: labelOf(GROUPS.keywordColors),
        group: labelOf(GROUPS.palette),
        description: labelOf(GROUPS.keywordColorsHint),
        defaultValue: true,
    },
    number('beat', GROUPS.interaction),
    number('response', GROUPS.interaction),
    number('follow', GROUPS.interaction),
    number('expression', GROUPS.interaction),
    {
        key: 'deepEnabled',
        type: 'boolean',
        label: labelOf('纵深穿越'),
        group: labelOf(GROUPS.deepSwitch),
        description: labelOf(GROUPS.deepHint),
        defaultValue: true,
    },
    {
        key: 'dropEnabled',
        type: 'boolean',
        label: labelOf('高空下坠'),
        group: labelOf(GROUPS.dropSwitch),
        description: labelOf(GROUPS.dropHint),
        defaultValue: true,
    },
    { key: 'layoutIds', type: 'text', label: labelOf(GROUPS.layouts), group: labelOf(GROUPS.layouts), defaultValue: '' },
    { key: 'routeIds', type: 'text', label: labelOf(GROUPS.routes), group: labelOf(GROUPS.routes), defaultValue: '' },
    { key: 'guideIds', type: 'text', label: labelOf(GROUPS.guides), group: labelOf(GROUPS.guides), defaultValue: '' },
    number('guidance', GROUPS.guidance),
    number('guideStar', GROUPS.guidance),
    number('travel', GROUPS.rhythm),
    number('cameraSpring', GROUPS.rhythm),
    number('levity', GROUPS.rhythm),
    number('flightSpeed', GROUPS.rhythm),
    number('depth', GROUPS.space),
    number('dropHeight', GROUPS.space),
    number('spacing', GROUPS.space),
    number('bank', GROUPS.space),
    number('pull', GROUPS.space),
    {
        key: 'reveal',
        type: 'select',
        label: labelOf(GROUPS.reveal),
        group: labelOf(GROUPS.reveal),
        options: [
            { value: '0', label: labelOf('自动混合') },
            { value: '1', label: labelOf('逐词') },
            { value: '2', label: labelOf('逐字母') },
        ],
        defaultValue: '0',
    },
    { key: 'styleIds', type: 'text', label: labelOf(GROUPS.motion), group: labelOf(GROUPS.motion), defaultValue: '' },
    number('spring', GROUPS.entrance),
    number('jelly', GROUPS.entrance),
    number('splitChance', GROUPS.entrance),
    number('maxParts', GROUPS.entrance),
    {
        key: 'keywords',
        type: 'text',
        label: labelOf(GROUPS.keywords),
        group: labelOf(GROUPS.keywords),
        placeholder: translate(GROUPS.keywordsHint, 'zh-CN'),
        defaultValue: '',
    },
];

/** 与 Zilux2 v1.3.16 的 defaults 对齐，池字段用空串表示自动。 */
export const DEFAULTS = Object.fromEntries(SETTINGS.map((field) => [field.key, field.defaultValue]));

/** 逗号分隔的下标文本 -> 去重、按范围过滤后的数字数组，保持用户点击顺序。 */
export const parseIds = (text, min, max) => {
    const out = [];
    const seen = new Set();
    for (const part of String(text ?? '').split(',')) {
        const value = Number(part.trim());
        if (!part.trim() || !Number.isInteger(value) || value < min || value > max || seen.has(value)) continue;
        seen.add(value);
        out.push(value);
    }
    return out;
};

export const encodeIds = (ids) => ids.join(',');

/** 把 Folia 的标量设置翻成 Zilux2 的 CandyOptions（字段名、范围和默认值都一致）。 */
export const optionsOf = (values) => {
    const settings = { ...DEFAULTS, ...(values && typeof values === 'object' ? values : {}) };
    const paletteIds = parseIds(settings.paletteIds, 0, 5);
    const layoutIds = parseIds(settings.layoutIds, 1, 48);
    const routeIds = parseIds(settings.routeIds, 1, 40);
    const guideIds = parseIds(settings.guideIds, 1, 4);
    const styleIds = parseIds(settings.styleIds, 1, 12);
    const options = {
        transparentBackground: Boolean(settings.transparentBackground),
        keywordColors: Boolean(settings.keywordColors),
        deepEnabled: Boolean(settings.deepEnabled),
        dropEnabled: Boolean(settings.dropEnabled),
        dropHeight: Number(settings.dropHeight),
        guide: guideIds[0] ?? 0,
        guideIds,
        guidance: Number(settings.guidance),
        guideStar: Number(settings.guideStar),
        routeIds,
        layoutIds,
        styleIds,
        paletteIds,
        reveal: Math.min(2, Math.max(0, Math.trunc(Number(settings.reveal)) || 0)),
        route: routeIds[0] ?? 0,
        flightSpeed: Number(settings.flightSpeed),
        expression: Number(settings.expression),
        keywords: String(settings.keywords ?? '').slice(0, 160),
        depth: Number(settings.depth),
        layout: layoutIds[0] ?? 0,
        spring: Number(settings.spring),
        jelly: Number(settings.jelly),
        cameraSpring: Number(settings.cameraSpring),
        levity: Number(settings.levity),
        travel: Number(settings.travel),
        bank: Number(settings.bank),
        pull: Number(settings.pull),
        beat: Number(settings.beat),
        palette: paletteIds[0] ?? -1,
        follow: Number(settings.follow),
        response: Number(settings.response),
        style: styleIds[0] ?? 0,
        splitChance: Number(settings.splitChance),
        maxParts: Number(settings.maxParts),
        spacing: Number(settings.spacing),
    };
    return { options, palette: paletteIds[0] ?? -1, usesCover: paletteIds.includes(4) };
};
