// LightMusic offline adaptation of Kotonoha 0.4.2 by 2025Bigeye (MIT, see LICENSE).
// https://github.com/2025Bigeye/kotonoha/tree/9dcb1e64a45f83a39d588bd7587c92a9817c3868
// Choose rows from the tracks supplied by LightMusic. Use the smart camera for overflowing lines.
//
// 约束（项目 frontend-runtime-guardrails）：逐帧只画 Canvas；DOM 文本只在换行、
// 换行数、改设置时重建；不自开 requestAnimationFrame，用 ctx.onFrame。

import { buildUnits, unitProgress } from './align.mjs';

const ALL_ROWS = ['romaji', 'kana', 'jp', 'cn'];
const READABLE = /[\p{L}\p{N}]/u;
const BASE_FONT = 64;

function secondaryText(line, role) {
    return line[role]?.trim() || line.alternateTexts?.find((item) => item.role === role)?.text?.trim() || '';
}

const DEFAULT_TUNING = {
    bottomSafe: 12,      // 底部留白，容器高度百分比
    maxWidth: 88,        // 内容最大宽度，容器宽度百分比
    cameraMode: 'auto', // 长句相机：center 居中缩放 / auto 智能相机 / follow 始终跟随
    fontScale: 1,        // 叠加在宿主字号上的倍率
    rowGap: 0.34,        // 行间距（em，按假名行字号）
    wordGap: 0.42,       // 词间距（em）
    romajiRatio: 0.72,   // 罗马音行字号比例
    cnRatio: 0.86,       // 中文行字号比例
    capsuleEnabled: true,
    capsuleAlpha: 14,    // 词背景不透明度，百分比
    capsuleRadius: 0,    // 词背景圆角，px；0 = 方块，越大越圆
    glow: 16,            // 正在唱的发光半径，px
    linkAlphaFuture: 18, // 未唱连线不透明度，百分比
    linkAlphaPast: 26,   // 已唱连线不透明度，百分比
    linkWidth: 1.2,      // 连线粗细，px
    linkFlow: true,      // 正在唱的连线是否画流动渐变
    pelletEnabled: true, // 间奏纯标点行是否画胶囊
};

/** 取一个数字设置值；非数字时回退默认值（范围已由宿主按 schema 夹紧）。 */
const numberSetting = (values, key, fallback) => {
    const raw = Number(values?.[key]);
    return Number.isFinite(raw) ? raw : fallback;
};

/** 取一个布尔设置值；非布尔时回退默认值。 */
const booleanSetting = (values, key, fallback) =>
    typeof values?.[key] === 'boolean' ? values[key] : fallback;

/** 取一个枚举设置值；不在允许列表里时回退默认值。 */
const enumSetting = (values, key, allowed, fallback) => {
    const raw = String(values?.[key] ?? '');
    return allowed.includes(raw) ? raw : fallback;
};

/** 从宿主设置里读出整套外观/动画参数。 */
const readTuning = (values) => ({
    bottomSafe: numberSetting(values, 'bottomSafe', DEFAULT_TUNING.bottomSafe),
    maxWidth: numberSetting(values, 'maxWidth', DEFAULT_TUNING.maxWidth),
    cameraMode: enumSetting(values, 'cameraMode', ['center', 'auto', 'follow'], DEFAULT_TUNING.cameraMode),
    fontScale: numberSetting(values, 'fontScale', DEFAULT_TUNING.fontScale),
    rowGap: numberSetting(values, 'rowGap', DEFAULT_TUNING.rowGap),
    wordGap: numberSetting(values, 'wordGap', DEFAULT_TUNING.wordGap),
    romajiRatio: numberSetting(values, 'romajiRatio', DEFAULT_TUNING.romajiRatio),
    cnRatio: numberSetting(values, 'cnRatio', DEFAULT_TUNING.cnRatio),
    capsuleEnabled: booleanSetting(values, 'capsuleEnabled', DEFAULT_TUNING.capsuleEnabled),
    capsuleAlpha: numberSetting(values, 'capsuleAlpha', DEFAULT_TUNING.capsuleAlpha),
    capsuleRadius: numberSetting(values, 'capsuleRadius', DEFAULT_TUNING.capsuleRadius),
    glow: numberSetting(values, 'glow', DEFAULT_TUNING.glow),
    linkAlphaFuture: numberSetting(values, 'linkAlphaFuture', DEFAULT_TUNING.linkAlphaFuture),
    linkAlphaPast: numberSetting(values, 'linkAlphaPast', DEFAULT_TUNING.linkAlphaPast),
    linkWidth: numberSetting(values, 'linkWidth', DEFAULT_TUNING.linkWidth),
    linkFlow: booleanSetting(values, 'linkFlow', DEFAULT_TUNING.linkFlow),
    pelletEnabled: booleanSetting(values, 'pelletEnabled', DEFAULT_TUNING.pelletEnabled),
});

/**
 * 词背后那层胶囊的底色：副主题色 + 设置里的不透明度。
 * @param {string} color 宿主副主题色
 * @param {number} alpha 百分比（0 表示不画）
 */
const pillBackground = (color, alpha) => `color-mix(in srgb, ${color} ${alpha}%, transparent)`;

/**
 * 挂载一次。
 * @param {any} folium
 * @param {HTMLElement} container
 * @param {any} ctx
 * @param {number} initialRows 初始行数（来自设置）
 * @param {() => number} readRows 读当前行数设置
 */
export function mountKotonoha(folium, container, ctx, initialRows, readRows) {
    // 跟宿主内置模式一致的做法：铺满容器、flex 居中、让内容自己决定高度。
    // 不自己算纵向 band / top / height —— 那会跟宿主的容器约束和底部控件打架。
    const root = document.createElement('div');
    root.style.cssText = [
        'position:absolute', 'inset:0',
        'display:flex', 'align-items:center', 'justify-content:center',
        // padding 由 applyLayoutTuning 按设置写入（底部留白 + 最大宽度）。
        'box-sizing:border-box', 'overflow:hidden', 'pointer-events:none',
    ].join(';');
    container.appendChild(root);

    /** 当前生效的外观/动画参数；由 refreshTuning() 从宿主设置里读。 */
    let tuning = { ...DEFAULT_TUNING };

    /**
     * 按当前设置布置容器留白。
     *
     * 「最大宽度」不做在 stack 上：stack 的列轨道是 max-content，给它限宽会让
     * 盒子与内容宽度不一致、fitToWidth 量不准（踩过）。改成用左右 padding 收窄
     * 可用区域，语义一样、测量干净。
     */
    function applyLayoutTuning() {
        const side = Math.max(0, Math.min(30, (100 - tuning.maxWidth) / 2));
        const top = Math.min(6, side);
        root.style.padding = `${top}% ${side}% ${Math.max(0, tuning.bottomSafe)}%`;
    }

    /** 从宿主设置里重新读一遍外观/动画参数。 */
    function refreshTuning() {
        try {
            tuning = readTuning(ctx.getSettings());
        } catch {
            tuning = { ...DEFAULT_TUNING };
        }
        applyLayoutTuning();
    }
    refreshTuning();

    // 光束画在文字下面，不挡字。z-index 显式分层：
    // canvas = 0（连线），stack = 1（文字 + 词方块）——两者都保证在连线上方。
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;';
    root.appendChild(canvas);
    const painter = canvas.getContext('2d');

    // 所有行共用一套列轨道：三/四行必须是同一个 grid 的子网格（subgrid），
    // 列宽取各行里最宽的那个词，词中心才会真正竖直对齐。
    // 之前每行各自是一个独立 grid，各按自己的内容算列宽——实测三行列宽
    // 561/666/609px，只有中间那个词对得上，两侧全错开，连线自然是斜的。
    const stack = document.createElement('div');
    stack.style.cssText = [
        'position:relative', 'z-index:1', 'display:grid',
        // 轨道必须是 max-content（不能用 minmax(0, max-content)）：
        // 后者在空间不够时会把列压窄、把文字裁掉，而且量不出来——
        // 实测 scrollWidth 733px 被压进 666px 的容器里，字就叠在一起了。
        // 放不下的问题交给 fitToWidth() 按字号缩放解决。
        'grid-template-columns:repeat(1, max-content)',
        'justify-content:center', 'align-content:center',
        // 不要给 stack 限宽：限宽会把 stack 盒子卡在容器宽度上，
        // 而 max-content 列轨道照样按内容撑出去，于是「盒子 666px、内容 696px」，
        // 量溢出时读数自相矛盾、缩放迭代算不准。宽度交给 fitToWidth() 控制。
        'text-align:center',
    ].join(';');
    root.appendChild(stack);

    /** @type {Record<string, HTMLElement>} */
    const boxes = {};
    for (const key of ALL_ROWS) {
        const box = document.createElement('div');
        // 横跨全部列；display / 子网格模板由 put() 按这一行是「逐词」还是
        // 「整行」决定。先占位并隐藏。
        box.style.cssText = [
            'display:none', 'grid-column:1 / -1', 'justify-content:center',
            'align-items:center', 'white-space:pre', 'min-width:0', 'max-width:100%',
        ].join(';');
        stack.appendChild(box);
        boxes[key] = box;
    }

    let rows = clampRows(initialRows);
    let activeRows = [];
    let size = { width: 0, height: 0 };

    /** @type {{ unitCount: number, units: any[], spans: Record<string, HTMLElement[]> }} */
    let state = {
        unitCount: 0, units: [],
        spans: { romaji: [], kana: [], jp: [], cn: [] },
        phases: { romaji: [], kana: [], jp: [], cn: [] },
    };
    let needsPaint = true;
    /** @type {{ x1: number, y1: number, x2: number, y2: number, unitIndex: number }[]} */
    let links = [];
    /** 间奏行的圆点（renderPellets 填充）；paint 里按间奏进度逐个点亮。 */
    let pelletDots = [];
    /** 当前间奏行的时间跨度（renderLine 填充）。 */
    let pelletSpan = { start: 0, end: 0 };
    /**
     * 相机状态：stack 在 root 里被 fitToWidth 后仍可能超宽（缩放下限 0.5），
     * 相机水平平移把「正在唱的词」带回视野。
     *
     * center：永远居中，不平移（现状）。
     * auto：本行装得下就居中；装不下（缩放已到下限还在溢出）才进入跟随。
     * follow：无论是否溢出都跟随正在唱的词。
     *
     * 相机用弹簧缓动逐帧逼近目标，停止条件是误差小于半像素——
     * 逐帧只改一个 transform（GPU 合成），不触发布局。
     */
    let camera = { x: 0, target: 0, active: false };
    /** 本行是否真的溢出了（auto 模式的开关判据，renderLine 时算好）。 */
    let lineOverflows = false;
    let renderedKey = '';
    let renderedTime = Number.NaN;
    let renderedTheme = '';
    let renderedColors = '';
    let renderedShowText = true;
    /** 下一帧需要重新量连线端点（布局刚变过）。 */
    let pendingRelink = false;

    function clampRows(value) {
        return Math.round(Number(value)) === 4 ? 4 : 3;
    }

    const activeIndex = () => ctx.staticMode && ctx.staticLineIndex != null ? ctx.staticLineIndex : ctx.getLineIndex();

    /** 清空所有行。 */
    function clearRows() {
        for (const key of ALL_ROWS) {
            boxes[key].replaceChildren();
            boxes[key].style.display = 'none';
            boxes[key].style.gap = '';
        }
        state = {
            unitCount: 0, units: [],
            spans: { romaji: [], kana: [], jp: [], cn: [] },
            phases: { romaji: [], kana: [], jp: [], cn: [] },
        };
        links = [];
        activeRows = [];
        pelletDots = [];
        pendingRelink = false;
    }

    /**
     * 重建当前行：DOM + 行布局 + 连线端点。
     * 罗马音和译文使用整行节点，每个词通过光束连接到该节点。
     */
    function renderLine(index) {
        const lines = ctx.lines ?? [];
        const line = index >= 0 && index < lines.length ? lines[index] : null;
        clearRows();
        // 换行：目标归零但保留当前位置，让相机平滑滑回左端（弹簧缓动），
        // 而不是瞬间跳变——上一行唱到右端时，硬切回左端非常突兀。
        camera.target = 0;
        lineOverflows = false;
        root.style.justifyContent = 'center';
        if (tuning.cameraMode === 'center' || ctx.isPaused()) {
            camera.x = 0;
            stack.style.transform = '';
        }
        renderedKey = `line:${index}`;
        // 记住这次重建时的显示状态：免得 onChange 因为"状态没同步"反复重建。
        renderedShowText = ctx.getDisplay().showText !== false;
        // showText 为 false 时整层隐藏：宿主在设置弹窗盖住播放页等情形要求不画歌词字。
        root.style.visibility = renderedShowText ? 'visible' : 'hidden';
        if (!line) return;
        // 宿主在某些情形（设置弹窗盖住播放页、播放页不可见）要求模组不画歌词字。
        if (!renderedShowText) return;

        const units = buildUnits(line, folium.lyrics);
        if (units.length === 0) return;
        pelletSpan = { start: 0, end: 0 };

        const romaji = secondaryText(line, 'romanization');
        const translation = secondaryText(line, 'translation');
        const hasReadings = units.some((unit) => unit.kana !== unit.jp);

        const theme = ctx.getTheme();
        const display = ctx.getDisplay();
        const scale = display.lyricsFontScale;

        // 纯标点行（「......」「ーーー」这类间奏占位）没有可读内容：
        // 改成每个词一个圆角胶囊——既提示"这里有节奏"，又不至于满屏点号。
        const readable = units.some((unit) => READABLE.test(String(unit.jp ?? '').replace(/[ー・]/gu, '')));
        if (!readable) {
            // 记下这行间奏的时间跨度：圆点逐个点亮的进度按它算。
            pelletSpan = { start: line.startTime ?? 0, end: line.endTime ?? 0 };
            renderPellets(units.length, theme, scale);
            return;
        }

        const fontFamily = folium.theme.resolveFontStack(theme);
        const translationFamily = folium.theme.resolveTranslationFontStack?.(theme) ?? fontFamily;
        const weight = folium.theme.resolveFontWeight(theme, 600);

        const makeSpan = (text, kind) => {
            const span = document.createElement('span');
            span.textContent = text;
            // 三行共用 stack 的同一套列轨道（subgrid），词中心本来就在一条竖线上；
            // 这里只负责把文字放进自己的格子里居中。
            // 词与词之间的缝由 stack 的 column-gap 统一给。
            //
            // 每个词背后叠一层很淡的圆角胶囊：跟着宿主副主题色走，
            // 让"这是一个词"在花哨背景上也能一眼看出来。
            span.style.cssText = [
                'display:flex', 'align-items:center', 'justify-content:center',
                'padding:0.06em 0.26em',
                `border-radius:${tuning.capsuleRadius}px`,
                // 关掉词背景时留一条透明底，避免其他样式随开关抖动。
                `background:${tuning.capsuleEnabled ? pillBackground(theme.secondaryColor, tuning.capsuleAlpha) : 'transparent'}`,
                'transition:none', 'min-width:0', 'white-space:pre',
            ].join(';');
            span.style.fontFamily = kind === 'cn' ? translationFamily : fontFamily;
            // 行字号比例可在设置里调：罗马音 / 中文 / 假名与原文（固定 1）。
            const ratio = kind === 'romaji' ? tuning.romajiRatio : kind === 'cn' ? tuning.cnRatio : 1;
            span.style.fontSize = `${BASE_FONT * scale * tuning.fontScale * ratio}px`;
            // 记下未缩放前的字号：fitToWidth() 超标时只改字号，不动别的。
            // 用 setAttribute 而不是 dataset —— 冒烟测试的 DOM 桩没有 dataset。
            span.setAttribute('data-base-font', String(BASE_FONT * scale * tuning.fontScale * ratio));
            span.style.fontWeight = String(kind === 'kana' || kind === 'jp' ? weight : Math.max(300, weight - 100));
            return span;
        };

        const put = (key, spans) => {
            state.spans[key] = spans;
            // 行与行之间的纵向间距交给 stack 的 gap，不在这里算高度。
            const box = boxes[key];
            box.style.display = 'grid';
            // 注音和原文共用 stack 的列轨道，同一词的中心始终对齐。
            box.style.gridTemplateColumns = 'subgrid';
            box.style.justifyContent = 'center';
            for (const span of spans) box.appendChild(span);
        };

        // 先定列数：所有行共用这一套轨道（subgrid 只能沿用父网格的轨道）。
        // 用 max-content 让每列刚好容下三/四行里最宽的那个词。
        stack.style.gridTemplateColumns = `repeat(${units.length}, max-content)`;
        // 词与词之间的缝：subgrid 会继承父网格的列间距，所以只在这里设一次，
        // 三/四行的缝就完全一致。用 px 而不是 em —— stack 上的 em 取的是
        // 继承来的根字号，不是歌词字号。
        stack.style.columnGap = `${Math.round(BASE_FONT * scale * tuning.fontScale * tuning.wordGap)}px`;
        stack.style.rowGap = `${Math.round(BASE_FONT * scale * tuning.fontScale * tuning.rowGap)}px`;

        // 注音和原文来自同一组词。缺少注音时只画原文，避免重复。
        if (hasReadings) put('kana', units.map((unit) => makeSpan(unit.kana, 'kana')));
        if (!hasReadings || rows === 4) put('jp', units.map((unit) => makeSpan(unit.jp, 'jp')));
        for (const [key, text] of [['romaji', romaji], ['cn', translation]]) {
            if (!text) continue;
            const span = makeSpan(text, key);
            boxes[key].style.display = 'flex';
            boxes[key].style.justifyContent = 'center';
            boxes[key].appendChild(span);
            state.spans[key] = [span];
        }
        activeRows = ALL_ROWS.filter((key) => state.spans[key].length);

        state.unitCount = units.length;
        state.units = units;
        // 换行后旧的档位缓存失效，否则第一帧不会给新词上色。
        state.phases = { romaji: [], kana: [], jp: [], cn: [] };

        fitToWidth(scale);
        rebuildLinks();
        // grid 列模板刚设上，浏览器这一帧还没排版完，量到的可能是旧尺寸。
        // 排到下一帧再量一次，确保连线端点是真实布局位置。
        pendingRelink = true;
        renderedTheme = [
            fontFamily,
            translationFamily,
            weight,
            scale,
        ].join('|');
        renderedColors = colorKey();
        renderedShowText = ctx.getDisplay().showText !== false;
    }

    /**
     * 纯标点行（「......」「ーーー」这类间奏占位）的画法。
     *
     * @param {number} count 词数
     * @param {any} theme 宿主主题
     * @param {number} scale 宿主歌词字号倍率
     */
    function renderPellets(count, theme, scale) {
        state.unitCount = count;
        // 设置里关掉间奏显示时，这一行就什么都不画（只清空上一条）。
        if (!tuning.pelletEnabled) return;

        const font = BASE_FONT * scale * tuning.fontScale;
        const dotSize = Math.max(6, Math.round(font * 0.14));
        const gap = Math.round(font * 0.42);

        // 借用假名行那一格来放圆点：它是最上面/最居中的一行，且已存在。
        stack.style.gridTemplateColumns = 'max-content';
        const row = boxes.kana;
        row.style.display = 'flex';
        row.style.gridTemplateColumns = 'none';
        row.style.justifyContent = 'center';
        row.style.alignItems = 'center';
        row.style.gap = `${gap}px`;

        // 点数过多时（长间奏被切成几十个点）会铺满整屏，截断到上限。
        const shown = Math.min(count, 12);
        /** @type {HTMLElement[]} 逐帧按各自 unit 的进度点亮的圆点。 */
        pelletDots = [];
        for (let index = 0; index < shown; index += 1) {
            const dot = document.createElement('span');
            dot.style.cssText = [
                'display:block',
                `width:${dotSize}px`,
                `height:${dotSize}px`,
                'border-radius:50%',
                `background:${theme.secondaryColor}`,
                // 未点亮的底噪透明度；点亮后由 paint() 提到 0.8。
                'opacity:0.25',
                'transition:none',
            ].join(';');
            row.appendChild(dot);
            pelletDots.push(dot);
        }
    }

    /**
     * 整行放不下时按比例缩小字号。
     *
     * 表格列是 max-content，长句会直接把 stack 撑得比容器宽（overflow:hidden 一裁，
     * 两头就没了）。这里用实测 DOM 宽度算一次缩放比，只在换行/改字号时跑，
     * 不进逐帧路径。
     */
    function fitToWidth(scale) {
        lineOverflows = false;
        if (state.unitCount === 0) return;
        const gapBase = Math.round(BASE_FONT * scale * tuning.fontScale * tuning.wordGap);
        // 冒烟测试的 DOM 桩没有 getComputedStyle / 布局引擎，跳过缩放。
        // 真渲染里这两个都存在，不影响功能。
        if (typeof getComputedStyle !== 'function') {
            stack.style.columnGap = `${gapBase}px`;
            return;
        }
        // clientWidth 含 padding（root 带 6%/12% 留白），要扣掉才是真正可用的地方。
        const rootStyle = getComputedStyle(root);
        const avail = root.clientWidth
            - (parseFloat(rootStyle.paddingLeft) || 0)
            - (parseFloat(rootStyle.paddingRight) || 0);
        if (!avail) return;

        // 竖直方向也不该顶出去；超过容器高度时同样缩小。
        const availH = root.clientHeight
            - (parseFloat(rootStyle.paddingTop) || 0)
            - (parseFloat(rootStyle.paddingBottom) || 0);

        const apply = (factor) => {
            for (const key of ALL_ROWS) {
                for (const span of state.spans[key] || []) {
                    const base = Number(span.getAttribute('data-base-font') || 0);
                    if (base) span.style.fontSize = `${(base * factor).toFixed(2)}px`;
                }
            }
            // 字号变了，词间缝按同一比例收，否则小字配大缝更散。
            stack.style.columnGap = `${Math.round(gapBase * factor)}px`;
        };

        // 下限 0.5：再小就不是能读的歌词了。缩到下限还放不下时，
        // 不再硬撑着出框，而是记下溢出标记：长句交给相机（cameraMode）平移取景，
        // 短句场景（相机关闭）维持原来的出框裁切行为。
        const MIN = 0.5;
        let factor = 1;
        apply(factor);

        // 迭代收敛：列轨道是 max-content，改字号会让「天然宽度」跟着变，
        // 一次算不准。最多三轮，每轮重量一次；装得下就停。
        for (let pass = 0; pass < 3; pass += 1) {
            const natural = stack.scrollWidth;
            const naturalH = stack.scrollHeight || 1;
            if (!natural) return;
            const ratio = Math.min(avail / natural, availH / naturalH);
            if (!Number.isFinite(ratio)) return;
            if (ratio >= 0.999) break;
            const next = Math.max(MIN, factor * ratio);
            if (next >= factor - 0.001) break;
            factor = next;
            apply(factor);
        }

        // 收敛后量一次真实宽度：到下限还装不下 = 本行溢出。
        if (tuning.cameraMode !== 'center') {
            const finalWidth = stack.scrollWidth;
            lineOverflows = finalWidth > avail + 1;
            // 溢出时改为左对齐：从左端起播、随演唱向右平移（相机）。
            // 注意必须改 **root** 的 justify-content：root 是 flex 容器，
            // 溢出时是「stack 盒子」被它居中（实测盒子左缘算到 -133px），
            // stack 自己的 justify-content 只管盒内轨道，管不到盒子本身。
            if (lineOverflows) {
                root.style.justifyContent = 'flex-start';
            } else {
                root.style.justifyContent = 'center';
            }
        }
    }

    /** 量每个单元在各行的视觉中心，生成相邻行之间的连线。 */
    function rebuildLinks() {
        links = [];
        if (state.unitCount === 0) return;
        const base = root.getBoundingClientRect();
        if (!base.width) return;

        // 相机平移会跟着 getBoundingClientRect 走：量的必须是「未平移」的
        // 布局位置，否则平移过程中量出的连线端点会带着偏移，随时间漂移。
        // 量之前把 transform 摘掉，量完恢复（相机下一帧会继续推进）。
        const savedTransform = stack.style.transform;
        stack.style.transform = '';

        // 先量出每行每个 span 的中心（行内列序号 → 坐标）。
        /** @type {Record<string, {x:number,y:number}[]>} */
        const rowPoints = {};
        for (const key of activeRows) {
            const spans = state.spans[key] || [];
            /** @type {{x:number,y:number}[]} */
            const points = [];
            for (const span of spans) {
                const rect = span.getBoundingClientRect();
                points.push({
                    x: rect.left + rect.width / 2 - base.left,
                    y: rect.top + rect.height / 2 - base.top,
                    // 没有文字也算空：中文/罗马音行里有些格子是空串，
                    // 它们仍有列宽和行高，不排除的话连线会画到没有字的地方。
                    empty: (rect.width === 0 && rect.height === 0) || !span.textContent.trim(),
                });
            }
            rowPoints[key] = points;
        }

        // 注音与原文逐词相连，整行罗马音或译文只有一个端点。
        for (let row = 1; row < activeRows.length; row += 1) {
            const top = rowPoints[activeRows[row - 1]];
            const bottom = rowPoints[activeRows[row]];
            for (let unitIndex = 0; unitIndex < state.unitCount; unitIndex += 1) {
                const pa = top[top.length === 1 ? 0 : unitIndex];
                const pb = bottom[bottom.length === 1 ? 0 : unitIndex];
                if (!pa || !pb || pa.empty || pb.empty) continue;
                links.push({ x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, unitIndex });
            }
        }

        // 恢复相机平移（见函数开头）。
        stack.style.transform = savedTransform;
    }

    /**
     * 逐帧相机：把「正在唱的词」的水平中心带回可视区。
     *
     * 目标偏移 = clamp(中心 - 可视中心, [0, 溢出量])，再叠加根 padding 的
     * 几何偏差用实测的 stack 盒子位置校准。弹簧缓动，收敛后停更 transform。
     */
    function updateCamera() {
        const mode = tuning.cameraMode;
        if (mode === 'center' || state.unitCount === 0) return;
        const shouldRun = mode === 'follow' || lineOverflows;
        if (!shouldRun) {
            // 不需要相机：目标归零，走底下弹簧平滑滑回原位。
            camera.target = 0;
            camera.active = true;
            const delta = camera.target - camera.x;
            if (Math.abs(delta) < 0.5) {
                if (camera.x !== 0) {
                    camera.x = 0;
                    stack.style.transform = '';
                }
                return;
            }
            camera.x += delta * 0.18;
            stack.style.transform = `translateX(${-camera.x}px)`;
            return;
        }

        const rootStyle = getComputedStyle(root);
        const avail = root.clientWidth
            - (parseFloat(rootStyle.paddingLeft) || 0)
            - (parseFloat(rootStyle.paddingRight) || 0);
        const natural = stack.scrollWidth;
        const overflow = Math.max(0, natural - avail);
        if (overflow <= 1) {
            // 行其实装得下（字号缩放生效 / 短行）：目标归零，
            // 走底下统一的弹簧逻辑平滑滑回原位。
            camera.target = 0;
            camera.active = true;
            const delta = camera.target - camera.x;
            if (Math.abs(delta) < 0.5) {
                if (camera.x !== 0) {
                    camera.x = 0;
                    stack.style.transform = '';
                }
                return;
            }
            camera.x += delta * 0.18;
            stack.style.transform = `translateX(${-camera.x}px)`;
            return;
        }

        // 正在唱的词：取第一个 progress ∈ (0,1) 的；没有正在唱的（间奏）
        // 就留在原地，不动相机。
        let focusCenter = null;
        const time = ctx.lyricTime.get();
        for (let index = 0; index < state.unitCount; index += 1) {
            const unit = state.units[index];
            if (!unit) continue;
            const progress = unitProgress(unit, time);
            if (progress > 0 && progress < 1) {
                const span = state.spans.kana?.[index] || state.spans.jp?.[index];
                if (!span) continue;
                const rect = span.getBoundingClientRect();
                const base = stack.getBoundingClientRect();
                if (!rect.width) continue;
                focusCenter = rect.left + rect.width / 2 - base.left;
                break;
            }
        }

        if (focusCenter === null) {
            // 没有正在唱的词（间奏/暂停）：保持当前目标，不动相机。
        } else {
            // 溢出行是左对齐摆放的（见 fitToWidth）：焦点词在屏幕上的位置
            // = focusCenter - x（stack 左缘贴住可视区左缘）。要让它落在
            // 可视区中心，解出 x = focusCenter - avail/2，clamp 到 [0, overflow]。
            const desired = focusCenter - avail / 2;
            camera.target = Math.max(0, Math.min(overflow, desired));
        }

        if (!camera.active) camera.active = true;
        // 弹簧缓动：每帧走剩余距离的 18%，半像素内认为到位。
        const delta = camera.target - camera.x;
        if (Math.abs(delta) < 0.5) {
            if (camera.x !== camera.target) {
                camera.x = camera.target;
                stack.style.transform = `translateX(${-camera.x}px)`;
            }
            return;
        }
        camera.x += delta * 0.18;
        stack.style.transform = `translateX(${-camera.x}px)`;
    }

    /** 逐帧：画光束并把词点亮。 */
    function paint() {
        if (!painter) return;
        const time = ctx.lyricTime.get();
        // 尺寸来自 onResize 报告的值；不在每帧回读 clientWidth/Height
        // （那会强制同步布局，与上一帧刚写过的样式互相拖累）。
        const width = size.width || 1;
        const height = size.height || 1;
        const dpr = window.devicePixelRatio || 1;
        const pixelWidth = Math.max(1, Math.round(width * dpr));
        const pixelHeight = Math.max(1, Math.round(height * dpr));
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
            canvas.width = pixelWidth;
            canvas.height = pixelHeight;
        }
        painter.setTransform(dpr, 0, 0, dpr, 0, 0);
        painter.clearRect(0, 0, width, height);

        const theme = ctx.getTheme();
        // 间奏圆点：随间奏推进逐个点亮（保留宿主原本的行为）。
        if (pelletDots.length > 0 && pelletSpan.end > pelletSpan.start) {
            const total = pelletSpan.end - pelletSpan.start;
            const lit = Math.floor(((time - pelletSpan.start) / total) * pelletDots.length);
            for (let index = 0; index < pelletDots.length; index += 1) {
                const want = index < lit ? '0.8' : '0.25';
                if (pelletDots[index].style.opacity !== want) {
                    pelletDots[index].style.opacity = want;
                }
            }
        }
        // 相机平移补偿：连线坐标是「未平移」的布局坐标（rebuildLinks 摘过
        // transform），而 canvas 不跟着 stack 动——画的时候必须减掉当前
        // 相机偏移，否则词被移走了、连线还留在原地（实测漂移的根因）。
        const camX = camera.active ? camera.x : 0;
        for (const link of links) {
            const unit = state.units[link.unitIndex];
            if (!unit) continue;
            const progress = unitProgress(unit, time);
            const x1 = link.x1 - camX;
            const x2 = link.x2 - camX;
            painter.save();
            if (progress <= 0) {
                painter.globalAlpha = Math.max(0, Math.min(1, tuning.linkAlphaFuture / 100));
                painter.strokeStyle = theme.secondaryColor;
                painter.lineWidth = tuning.linkWidth;
            } else if (progress >= 1) {
                painter.globalAlpha = Math.max(0, Math.min(1, tuning.linkAlphaPast / 100));
                painter.strokeStyle = theme.secondaryColor;
                painter.lineWidth = tuning.linkWidth * 1.15;
            } else {
                // 正在唱：默认画流动的渐变光带，关掉就用纯色（省一点重绘）。
                painter.globalAlpha = 0.55 + 0.45 * Math.sin(Math.PI * progress);
                if (tuning.linkFlow) {
                    const gradient = painter.createLinearGradient(x1, link.y1, x2, link.y2);
                    gradient.addColorStop(0, theme.accentColor);
                    gradient.addColorStop(0.5, theme.primaryColor);
                    gradient.addColorStop(1, theme.accentColor);
                    painter.strokeStyle = gradient;
                } else {
                    painter.strokeStyle = theme.accentColor;
                }
                painter.lineWidth = tuning.linkWidth * 2;
                if (tuning.glow > 0) {
                    painter.shadowColor = theme.accentColor;
                    painter.shadowBlur = tuning.glow * 0.75;
                }
            }
            painter.beginPath();
            painter.moveTo(x1, link.y1);
            painter.lineTo(x2, link.y2);
            painter.stroke();
            painter.restore();
        }

        // 词的明暗：只在"档位跨变"时写 DOM（未唱 / 正在唱 / 唱完），不是每帧写样式。
        // 每帧都写 style.color/opacity/textShadow 会触发逐帧文字重绘，代价远高于 Canvas。
        for (const key of activeRows) {
            const spans = state.spans[key] ?? [];
            const phases = state.phases[key] || (state.phases[key] = []);
            for (let index = 0; index < spans.length; index += 1) {
                const span = spans[index];
                const unit = state.units[index];
                if (!unit) continue;
                const progress = unitProgress(unit, time);
                // 0 = 未唱，1 = 正在唱，2 = 唱完
                const phase = progress <= 0 ? 0 : progress >= 1 ? 2 : 1;
                if (phases[index] === phase) continue;
                phases[index] = phase;
                // 胶囊底色跟着副主题色走；换主题时 phases 会被清空，
                // 于是会走到这里重新刷一次，不用额外监听。
                span.style.background = tuning.capsuleEnabled
                    ? pillBackground(theme.secondaryColor, tuning.capsuleAlpha)
                    : 'transparent';
                if (phase === 0) {
                    span.style.color = theme.secondaryColor;
                    span.style.opacity = '0.4';
                    span.style.textShadow = 'none';
                } else if (phase === 2) {
                    span.style.color = key === 'cn' ? theme.primaryColor : theme.accentColor;
                    span.style.opacity = '0.85';
                    span.style.textShadow = 'none';
                } else {
                    span.style.color = theme.accentColor;
                    span.style.opacity = '1';
                    // 发光强度只在进入"正在唱"时定一次，避免每帧改 textShadow。
                    span.style.textShadow = tuning.glow > 0 ? `0 0 ${tuning.glow}px ${theme.accentColor}` : 'none';
                }
            }
        }
    }

    /** 一帧：必要时重建行，然后重画。 */
    function tick() {
        // 行数检查放在暂停判断之前：暂停时用户改三/四行也要立刻生效。
        const wanted = clampRows(readRows());
        if (wanted !== rows) {
            rows = wanted;
            renderLine(activeIndex());
            renderedTime = Number.NaN;
            // 暂停时也要把新行画出来，否则新 span 没有任何颜色（默认黑字）。
            needsPaint = true;
            paint();
        }
        if (ctx.isPaused()) {
            if (pendingRelink) {
                pendingRelink = false;
                rebuildLinks();
                paint();
            }
            return;
        }
        if (pendingRelink) {
            pendingRelink = false;
            rebuildLinks();
            needsPaint = true;
        }
        const index = activeIndex();
        const key = `line:${index}`;
        if (key !== renderedKey) {
            renderLine(index);
            needsPaint = true;
        }

        const time = ctx.lyricTime.get();
        if (time === renderedTime && !needsPaint) return;
        // 相机在 paint 之前跑：transform 先到位，连线坐标（相对 root 量，
        // 与 transform 无关，因为 canvas 不在 stack 里）保持正确。
        updateCamera();
        paint();
        renderedTime = time;
        needsPaint = false;
    }

    const onResize = (next) => {
        size = { width: next.width, height: next.height };
        // 尺寸变了，自适应缩放的可用宽度也变了，必须整行重建一次，
        // 否则窗口变窄后文字仍然按旧宽度算的字号铺出去。
        renderLine(activeIndex());
        needsPaint = true;
        if (ctx.isPaused()) paint();
    };

    // 初次挂载
    size = { width: root.clientWidth || 0, height: root.clientHeight || 0 };
    renderLine(activeIndex());
    paint();

    ctx.onResize(onResize);
    /** 主题里影响 DOM 的部分（字体栈、字重、字号比例）；变了才需要重建文本节点。 */
    const themeSignature = () => {
        const theme = ctx.getTheme();
        return [
            folium.theme.resolveFontStack(theme),
            folium.theme.resolveTranslationFontStack?.(theme) ?? folium.theme.resolveFontStack(theme),
            folium.theme.resolveFontWeight(theme, 600),
            ctx.getDisplay().lyricsFontScale,
        ].join('|');
    };

    /** 影响文字颜色的三色；变了清档位缓存重涂，不必重建 DOM。 */
    function colorKey() {
        const theme = ctx.getTheme();
        return `${theme.primaryColor}|${theme.accentColor}|${theme.secondaryColor}`;
    }

    ctx.onChange(() => {
        const index = activeIndex();
        const signature = themeSignature();
        const rowCount = clampRows(readRows());
        // 外观/动画设置变了也要整行重建：字号、间距、胶囊、连线都写在 DOM/画布里，
        // 只重画的话改动不会生效。
        const previousTuning = JSON.stringify(tuning);
        refreshTuning();
        const tuningChanged = JSON.stringify(tuning) !== previousTuning;
        // 需要重建的条件：换行、换行数、字体/字号变了、外观设置变了。
        if (`line:${index}` !== renderedKey || rowCount !== rows || signature !== renderedTheme || tuningChanged) {
            rows = rowCount;
            renderLine(index);
            renderedTheme = signature;
        }
        // 颜色变化不在 themeSignature 里（那会整行重建 DOM），但要清掉档位缓存，
        // 让 paint 重新上色；否则换主题/日夜切换后文字会一直是旧配色。
        const colorSignature = colorKey();
        if (colorSignature !== renderedColors) {
            renderedColors = colorSignature;
            state.phases = { romaji: [], kana: [], jp: [], cn: [] };
        }
        // showText 变化也要走一次重建：关掉时清空文字，恢复时重新画出来。
        const wantedText = ctx.getDisplay().showText !== false;
        if (wantedText !== renderedShowText) {
            renderedShowText = wantedText;
            renderedKey = '';
            renderLine(index);
        }
        needsPaint = true;
        paint();
    });
    ctx.onFrame(tick);
    ctx.onDispose(() => {
        root.remove();
    });
}
