// LightMusic offline adaptation of Kotonoha 0.4.2 by 2025Bigeye (MIT, see LICENSE).
// https://github.com/2025Bigeye/kotonoha/tree/9dcb1e64a45f83a39d588bd7587c92a9817c3868
// Local lyrics only. Register the stage and its display settings.
import { mountKotonoha } from './stage.mjs';

export default function activate(folium) {
    // 普通设置挂在 visualizer 上，宿主持久化并随视觉配置导入导出。
    // 每一项都在 stage.mjs 里真正被读取，不留"存下来但没人用"的死设置。
    const GROUP_LAYOUT = { 'zh-CN': '布局', en: 'Layout' };
    const GROUP_TYPE = { 'zh-CN': '字号与间距', en: 'Type & spacing' };
    const GROUP_CAPSULE = { 'zh-CN': '词背景', en: 'Word capsules' };
    const GROUP_MOTION = { 'zh-CN': '动画', en: 'Motion' };
    const GROUP_CAMERA = { 'zh-CN': '长句相机', en: 'Long-line camera' };

    const visualizerSettings = [
        {
            key: 'rows',
            type: 'select',
            label: { 'zh-CN': '行数', en: 'Rows' },
            description: {
                'zh-CN': '显示歌词自带的罗马音、注音和译文。四行模式同时显示原文。缺少注音时始终显示原文。',
                en: 'Show available romanization, readings and translation. Four rows also shows the original. Without readings, the original is always visible.',
            },
            options: [
                { value: '3', label: { 'zh-CN': '三行', en: 'Three' } },
                { value: '4', label: { 'zh-CN': '四行', en: 'Four' } },
            ],
            defaultValue: '3',
            group: GROUP_LAYOUT,
        },
        {
            key: 'bottomSafe',
            type: 'number',
            label: { 'zh-CN': '底部留白', en: 'Bottom margin' },
            description: {
                'zh-CN': '避开播放进度条与控件的留白，占容器高度的百分比。',
                en: 'Room left for the progress bar and controls, as a percentage of the container height.',
            },
            min: 0,
            max: 30,
            step: 1,
            defaultValue: 12,
            group: GROUP_LAYOUT,
        },
        {
            key: 'maxWidth',
            type: 'number',
            label: { 'zh-CN': '最大宽度', en: 'Max width' },
            description: {
                'zh-CN': '歌词区最多占容器宽度的百分比。',
                en: 'The lyric block occupies at most this percentage of the container width.',
            },
            min: 40,
            max: 100,
            step: 1,
            defaultValue: 88,
            group: GROUP_LAYOUT,
        },
        {
            key: 'fontScale',
            type: 'number',
            label: { 'zh-CN': '字号倍率', en: 'Font scale' },
            description: {
                'zh-CN': '在宿主歌词字号之上再乘的倍率。',
                en: 'Multiplier applied on top of the host lyric font scale.',
            },
            min: 0.5,
            max: 1.6,
            step: 0.05,
            defaultValue: 1,
            group: GROUP_TYPE,
        },
        {
            key: 'rowGap',
            type: 'number',
            label: { 'zh-CN': '行间距', en: 'Row gap' },
            description: {
                'zh-CN': '行与行之间的间距，单位是假名行的字号（em）。',
                en: 'Gap between rows, in units of the kana row font size (em).',
            },
            min: 0.1,
            max: 1.2,
            step: 0.02,
            defaultValue: 0.34,
            group: GROUP_TYPE,
        },
        {
            key: 'wordGap',
            type: 'number',
            label: { 'zh-CN': '词间距', en: 'Word gap' },
            description: {
                'zh-CN': '相邻两个词之间的缝，单位是假名行的字号（em）。',
                en: 'Gap between two words, in units of the kana row font size (em).',
            },
            min: 0.1,
            max: 1.2,
            step: 0.02,
            defaultValue: 0.42,
            group: GROUP_TYPE,
        },
        {
            key: 'romajiRatio',
            type: 'number',
            label: { 'zh-CN': '罗马音字号', en: 'Romaji size' },
            description: { 'zh-CN': '相对假名行字号的倍率。', en: 'Relative to the kana row font size.' },
            min: 0.5,
            max: 1.1,
            step: 0.02,
            defaultValue: 0.72,
            group: GROUP_TYPE,
        },
        {
            key: 'cnRatio',
            type: 'number',
            label: { 'zh-CN': '译文字号', en: 'Translation size' },
            description: { 'zh-CN': '相对假名行字号的倍率。', en: 'Relative to the kana row font size.' },
            min: 0.6,
            max: 1.2,
            step: 0.02,
            defaultValue: 0.86,
            group: GROUP_TYPE,
        },
        {
            key: 'capsuleEnabled',
            type: 'boolean',
            label: { 'zh-CN': '显示词背景', en: 'Word capsules' },
            description: {
                'zh-CN': '每个词背后叠一层圆角块，颜色跟随副主题色。',
                en: 'A rounded block behind each word, tinted with the secondary theme colour.',
            },
            defaultValue: true,
            group: GROUP_CAPSULE,
        },
        {
            key: 'capsuleAlpha',
            type: 'number',
            label: { 'zh-CN': '词背景透明度', en: 'Capsule opacity' },
            description: { 'zh-CN': '百分比，越大越明显。', en: 'Percentage; higher is more visible.' },
            min: 0,
            max: 60,
            step: 1,
            defaultValue: 14,
            group: GROUP_CAPSULE,
        },
        {
            key: 'capsuleRadius',
            type: 'number',
            label: { 'zh-CN': '圆角', en: 'Corner radius' },
            description: {
                'zh-CN': '像素。默认 0 是方块；调大变圆角，999 是胶囊形。',
                en: 'Pixels. 0 is a rectangle; larger values round the corners, 999 is a pill.',
            },
            min: 0,
            max: 999,
            step: 1,
            defaultValue: 0,
            group: GROUP_CAPSULE,
        },
        {
            key: 'glow',
            type: 'number',
            label: { 'zh-CN': '正在唱的发光', en: 'Highlight glow' },
            description: { 'zh-CN': '正在唱的词的光晕半径，像素。0 关闭。', en: 'Glow radius of the active word, in pixels. 0 disables it.' },
            min: 0,
            max: 40,
            step: 1,
            defaultValue: 16,
            group: GROUP_MOTION,
        },
        {
            key: 'linkAlphaFuture',
            type: 'number',
            label: { 'zh-CN': '未唱连线透明度', en: 'Upcoming link opacity' },
            description: { 'zh-CN': '百分比。', en: 'Percentage.' },
            min: 0,
            max: 100,
            step: 1,
            defaultValue: 18,
            group: GROUP_MOTION,
        },
        {
            key: 'linkAlphaPast',
            type: 'number',
            label: { 'zh-CN': '已唱连线透明度', en: 'Sung link opacity' },
            description: { 'zh-CN': '百分比。', en: 'Percentage.' },
            min: 0,
            max: 100,
            step: 1,
            defaultValue: 26,
            group: GROUP_MOTION,
        },
        {
            key: 'linkWidth',
            type: 'number',
            label: { 'zh-CN': '连线粗细', en: 'Link width' },
            description: { 'zh-CN': '像素。', en: 'Pixels.' },
            min: 0.5,
            max: 4,
            step: 0.1,
            defaultValue: 1.2,
            group: GROUP_MOTION,
        },
        {
            key: 'linkFlow',
            type: 'boolean',
            label: { 'zh-CN': '流动渐变', en: 'Flowing gradient' },
            description: {
                'zh-CN': '正在唱的那条连线画成流动的渐变光带；关掉则用纯色。',
                en: 'Draw the active link as a flowing gradient; off draws it in a flat colour.',
            },
            defaultValue: true,
            group: GROUP_MOTION,
        },
        {
            key: 'pelletEnabled',
            type: 'boolean',
            label: { 'zh-CN': '间奏胶囊', en: 'Interlude capsules' },
            description: {
                'zh-CN': '纯标点行（「......」）画成一排胶囊；关掉则完全不显示。',
                en: 'Punctuation-only lines become a row of capsules; off hides them entirely.',
            },
            defaultValue: true,
            group: GROUP_MOTION,
        },
        {
            key: 'cameraMode',
            type: 'select',
            label: { 'zh-CN': '长句相机', en: 'Long-line camera' },
            description: {
                'zh-CN': '一句太长、缩到最小字号仍超出屏幕时的取景方式。居中：维持现状，两端裁掉。智能：本行装得下就居中，装不下才平滑移动镜头，聚焦正在唱的词。跟随：始终跟着正在唱的词移动，无论是否超出。',
                en: 'How to frame a line that still overflows even at minimum font size. Centered: current behaviour, crops both ends. Smart: centred when the line fits, otherwise the camera smoothly tracks the word being sung. Follow: always tracks, whether or not it overflows.',
            },
            options: [
                { value: 'center', label: { 'zh-CN': '居中（不移动）', en: 'Centered (no panning)' } },
                { value: 'auto', label: { 'zh-CN': '智能（超出才移动）', en: 'Smart (pan when overflowing)' } },
                { value: 'follow', label: { 'zh-CN': '跟随（始终移动）', en: 'Follow (always pan)' } },
            ],
            defaultValue: 'auto',
            group: GROUP_CAMERA,
        },
    ];

    folium.registries.visualizers.register({
        id: 'kotonoha',
        label: { 'zh-CN': '言叶', en: 'Kotonoha' },
        order: 430,
        mount: (container, ctx) => {
            const readRows = () => Number(ctx.getSettings()?.rows) === 4 ? 4 : 3;
            mountKotonoha(folium, container, ctx, readRows(), readRows);
        },
        settings: visualizerSettings,
        hostLayers: { subtitles: false },
    });
}
