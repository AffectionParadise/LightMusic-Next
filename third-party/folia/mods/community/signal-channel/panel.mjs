/**
 * 失真频道的自定义设置面板：照 Zilux2 worldSettingsPanel 的「舞台 / 运镜 / 歌词」分区，
 * 重排成频道 / 配色 / 灯光 / 镜头 / 撞击五个分页，覆盖 signalSettings.ts 的全部参数（以及 Folia 专用的透明背景）。
 *
 * 所有可见文字按 panelCtx.locale 在 zh-CN / zh-TW / en / in / vi 之间切换；继承 currentColor 与 Folia 主题变量，
 * 浅色、深色主题下都可读可点。多选 bitmask 拆成按钮，选项名与 Zilux2 面板逐字一致。
 */
import {
    BACKDROPS,
    DEFAULTS,
    LIGHT_STYLES,
    PULSE_SOURCES,
    SLIDERS,
    SWITCH_MODES,
    TOGGLES,
    TURN_STYLES,
} from './settings.mjs';
import { format, normalizeLocale, translate } from './i18n.mjs';

const CSS = `
.sc-panel{--sc-accent:var(--folium-accent,var(--st-accent,#8b7bff));display:flex;flex-direction:column;gap:10px;color:inherit;font-family:inherit;font-size:12px;line-height:1.45;min-width:0}
.sc-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px}
.sc-head .sc-hint{flex:1 1 220px}
.sc-hero{display:flex;flex-direction:column;gap:8px;padding:11px 12px;border-radius:12px;border:1px solid color-mix(in srgb,var(--sc-accent) 36%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--sc-accent) 16%,transparent),color-mix(in srgb,currentColor 5%,transparent));box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 4%,transparent)}
.sc-hero.is-on{border-color:color-mix(in srgb,var(--sc-accent) 70%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--sc-accent) 28%,transparent),color-mix(in srgb,currentColor 6%,transparent));box-shadow:0 0 0 1px color-mix(in srgb,var(--sc-accent) 28%,transparent),0 4px 18px -8px color-mix(in srgb,var(--sc-accent) 60%,transparent)}
.sc-hero-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
.sc-hero-title{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:13px;font-weight:700;letter-spacing:.01em}
.sc-hero-icon{display:inline-flex;width:18px;height:18px;align-items:center;justify-content:center;border-radius:5px;background:color-mix(in srgb,var(--sc-accent) 34%,transparent);font-size:12px;line-height:1}
.sc-tag{display:inline-flex;align-items:center;border-radius:999px;padding:1px 7px;font-size:10px;font-weight:600;line-height:1.6;letter-spacing:.02em;background:color-mix(in srgb,var(--sc-accent) 20%,transparent);border:1px solid color-mix(in srgb,var(--sc-accent) 40%,transparent)}
.sc-status{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:600;line-height:1.5;background:color-mix(in srgb,currentColor 8%,transparent);border:1px solid color-mix(in srgb,currentColor 16%,transparent);opacity:.85}
.sc-hero.is-on .sc-status{background:color-mix(in srgb,var(--sc-accent) 32%,transparent);border-color:color-mix(in srgb,var(--sc-accent) 60%,transparent);opacity:1}
.sc-hero .sc-btn{padding:4px 14px;font-size:12px}
.sc-hero .sc-hint{opacity:.78}
.sc-tabs{display:flex;flex-wrap:wrap;gap:6px}
.sc-tab,.sc-btn,.sc-reset{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.sc-tab{border-radius:999px;padding:4px 12px;font-size:12px}
.sc-tab.is-on,.sc-btn.is-on{background:color-mix(in srgb,var(--sc-accent) 26%,transparent);border-color:color-mix(in srgb,var(--sc-accent) 55%,transparent);font-weight:600}
.sc-reset{border-radius:8px;padding:4px 10px;font-size:11px;flex:0 0 auto}
.sc-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.sc-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.sc-section[hidden]{display:none}
.sc-group{display:flex;flex-direction:column;gap:7px;min-width:0;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:10px}
.sc-group:first-child{border-top:0;padding-top:0}
.sc-group-title{font-size:11px;font-weight:600;letter-spacing:.02em;color:inherit;opacity:.84}
.sc-hint{font-size:11px;line-height:1.5;color:inherit;opacity:.68}
.sc-choices{display:flex;flex-wrap:wrap;gap:5px}
.sc-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 9px;font-size:11px;line-height:1.35;text-align:left}
.sc-btn:hover:not(:disabled),.sc-tab:hover,.sc-reset:hover:not(:disabled){background:color-mix(in srgb,currentColor 13%,transparent)}
.sc-btn.is-on:hover:not(:disabled),.sc-tab.is-on:hover{background:color-mix(in srgb,var(--sc-accent) 33%,transparent)}
.sc-btn:disabled,.sc-reset:disabled{opacity:.35;cursor:not-allowed}
.sc-tab:focus-visible,.sc-btn:focus-visible,.sc-range:focus-visible,.sc-reset:focus-visible{outline:2px solid var(--sc-accent);outline-offset:2px}
.sc-row{display:flex;flex-direction:column;gap:4px}
.sc-row.is-locked{opacity:.45}
.sc-row-head{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.sc-label{overflow-wrap:anywhere}
.sc-value{font-size:11px;opacity:.65;font-variant-numeric:tabular-nums;flex:0 0 auto}
.sc-range{width:100%;margin:0;accent-color:var(--sc-accent);cursor:pointer}
.sc-range:disabled{cursor:not-allowed}
`;

const num = (value) => (Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100));

const valueText = (key, value, t) => {
    const kind = SLIDERS[key].kind;
    if (kind === 'percent') return `${num(value)}%`;
    if (kind === 'percentInt') return `${Math.round(value)}%`;
    if (kind === 'ms') return `${Math.round(value)} ms`;
    if (kind === 'hold') return value > 0 ? t('{n} 秒', { n: (value / 1000).toFixed(1) }) : t('不额外停留');
    if (kind === 'beats') return t('{n} 拍', { n: String(Math.round(value)) });
    if (kind === 'fixed2') return Number(value).toFixed(2);
    if (kind === 'depth') return `${Number(value).toFixed(1)}%`;
    if (kind === 'deg') return `${Number(value).toFixed(1)}°`;
    if (kind === 'sec2') return t('{n} 秒', { n: Number(value).toFixed(2) });
    if (kind === 'px') return `${Math.round(value)} px`;
    if (kind === 'speed') return `${Math.round(value)} px/s`;
    return num(value);
};

export function mountSettingsPanel(container, panelCtx) {
    const doc = container.ownerDocument || document;
    const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || '');
    const settings = panelCtx.settings;
    const read = () => settings.get();
    /** 缺键/null 时回退 schema 默认，保证 Lite / 部分配置宿主的面板回显与引擎的 optionsOf 一致。 */
    const raw = (key) => {
        const value = read()?.[key];
        return value === undefined || value === null ? DEFAULTS[key] : value;
    };
    // 桌面版 Folium 的 settings.set 收 { key: value }；Folia Lite 的自定义面板收 (key, value)。
    const write = (key, value) => {
        if (settings.set.length >= 2) settings.set(key, value);
        else settings.set({ [key]: value });
    };
    const writePatch = (patch) => {
        if (settings.set.length >= 2) {
            for (const [key, value] of Object.entries(patch)) settings.set(key, value);
        } else {
            settings.set(patch);
        }
    };
    const t = (text, values) => (values ? format(text, locale, values) : translate(text, locale));
    const el = (tag, className, text) => {
        const node = doc.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    };
    const bindings = [];
    let disposed = false;
    let syncing = false;
    let activeSection = 'channel';

    const root = el('div', 'sc-panel');
    const style = doc.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    container.appendChild(root);

    const head = el('div', 'sc-head');
    head.appendChild(el('div', 'sc-hint', t('全部设置即时生效；「透明背景」为 Folia 专用开关，其余参数与 Zilux2 v1.3.18 的失真频道一致。')));
    const reset = el('button', 'sc-reset', t('恢复默认'));
    reset.type = 'button';
    reset.disabled = typeof settings.reset !== 'function';
    reset.addEventListener('click', () => {
        if (typeof settings.reset !== 'function') return;
        settings.reset();
        sync();
    });
    head.appendChild(reset);
    root.appendChild(head);

    // 透明背景是 Folia 专用、也是本模组最常被找的开关：做成面板顶部的醒目卡片，五个页签都常驻可见。
    const hero = el('section', 'sc-hero');
    hero.setAttribute('aria-label', t('透明背景'));
    const heroHead = el('div', 'sc-hero-head');
    const heroTitle = el('div', 'sc-hero-title');
    const heroIcon = el('span', 'sc-hero-icon', '◐');
    heroIcon.setAttribute('aria-hidden', 'true');
    heroTitle.appendChild(heroIcon);
    heroTitle.appendChild(el('span', '', t('透明背景')));
    heroTitle.appendChild(el('span', 'sc-tag', t('Folia 专用')));
    heroTitle.appendChild(el('span', 'sc-tag', t('即时生效')));
    const heroStatus = el('span', 'sc-status');
    heroHead.append(heroTitle, heroStatus);
    hero.appendChild(heroHead);
    choices(
        hero,
        '透明背景',
        [{ value: false, zh: '关闭' }, { value: true, zh: '开启' }],
        () => raw('transparentBackground') === true,
        (value) => write('transparentBackground', value),
    );
    hero.appendChild(el('div', 'sc-hint', t(TOGGLES.transparentBackground.desc)));
    bindings.push(() => {
        const on = raw('transparentBackground') === true;
        hero.classList.toggle('is-on', on);
        hero.dataset.open = on ? '1' : '0';
        heroStatus.textContent = t(on ? '已开启' : '已关闭');
    });
    root.appendChild(hero);

    const tabs = el('div', 'sc-tabs');
    tabs.setAttribute('role', 'tablist');
    root.appendChild(tabs);
    const body = el('div', 'sc-body');
    root.appendChild(body);

    function group(box, title) {
        const node = el('div', 'sc-group');
        node.appendChild(el('div', 'sc-group-title', t(title)));
        box.appendChild(node);
        return node;
    }
    function hint(box, text) {
        box.appendChild(el('div', 'sc-hint', t(text)));
    }

    function range(box, key) {
        const meta = SLIDERS[key];
        const row = el('div', 'sc-row');
        const headRow = el('div', 'sc-row-head');
        const label = el('span', 'sc-label', t(meta.zh));
        const value = el('span', 'sc-value');
        headRow.append(label, value);
        const input = el('input', 'sc-range');
        input.type = 'range';
        input.min = String(meta.min);
        input.max = String(meta.max);
        input.step = String(meta.step);
        input.setAttribute('aria-label', t(meta.zh));
        input.addEventListener('input', () => {
            write(key, input.valueAsNumber);
            sync();
        });
        row.append(headRow, input);
        box.appendChild(row);
        bindings.push(() => {
            const current = Number(raw(key));
            const shown = Number.isFinite(current) ? current : meta.value;
            input.value = String(shown);
            const text = valueText(key, shown, t);
            value.textContent = text;
            input.setAttribute('aria-valuetext', text);
        });
    }

    function choices(box, labelText, options, readValue, writeValue) {
        const grid = el('div', 'sc-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', t(labelText));
        for (const option of options) {
            const button = el('button', 'sc-btn', t(option.zh));
            button.type = 'button';
            button.addEventListener('click', () => {
                writeValue(option.value);
                sync();
            });
            bindings.push(() => {
                const on = readValue() === option.value;
                button.classList.toggle('is-on', on);
                button.setAttribute('aria-pressed', String(on));
            });
            grid.appendChild(button);
        }
        box.appendChild(grid);
        return grid;
    }

    function toggle(box, key) {
        const meta = TOGGLES[key];
        choices(
            box,
            meta.zh,
            [{ value: false, zh: '关闭' }, { value: true, zh: '开启' }],
            () => raw(key) === true,
            (value) => write(key, value),
        );
    }

    function multi(box, labelText, names, noteText, readMask, writeMask) {
        const note = el('div', 'sc-hint');
        const grid = el('div', 'sc-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', t(labelText));
        names.forEach((name, index) => {
            const bit = 1 << index;
            const button = el('button', 'sc-btn', t(name));
            button.type = 'button';
            button.addEventListener('click', () => {
                writeMask(readMask() ^ bit);
                sync();
            });
            bindings.push(() => {
                const on = !!(readMask() & bit);
                button.classList.toggle('is-on', on);
                button.setAttribute('aria-pressed', String(on));
            });
            grid.appendChild(button);
        });
        bindings.push(() => {
            const count = names.filter((_, index) => readMask() & (1 << index)).length;
            note.textContent = t(noteText, { n: String(count) });
        });
        box.appendChild(note);
        box.appendChild(grid);
    }

    const sections = [
        {
            id: 'channel',
            title: '频道',
            build(box) {
                const tv = group(box, '电视画面');
                range(tv, 'glitch');
                range(tv, 'flicker');
                range(tv, 'transition');
                hint(tv, '自动随机：每块歌词屏按当前歌句的意境挑选主题；也可固定其中一种。背景配色会跟随舞台配色一起过渡。');
                // backdrop：15 个选项（自动随机 + 13 个固定主题），存原始数值 -1..12。
                choices(
                    tv,
                    '歌词背景',
                    BACKDROPS.map((zh, index) => ({ value: index - 1, zh })),
                    () => Math.min(12, Math.max(-1, Math.round(Number(raw('backdrop'))))),
                    (value) => write('backdrop', value),
                );

                const sw = group(box, '故障切换');
                choices(sw, '换句方式', SWITCH_MODES, () => String(raw('switchMode')), (value) => write('switchMode', value));
                range(sw, 'wordSwitch');
                range(sw, 'sweepGap');
                hint(sw, '每句歌词的电视屏可同时换故障样式，也可按「顺序间隔」逐屏轮流换；「随机同时 / 顺序」会每句随机抽一种。逐词换样式概率控制每个唱词开始时各屏单独换一次样式的概率，调到 0% 只在换句时切换。');
            },
        },
        {
            id: 'palette',
            title: '配色',
            build(box) {
                const palette = group(box, '舞台配色');
                const mode = () => (raw('randomPalette') ? 'random' : raw('followCover') ? 'cover' : raw('invert') ? 'warm' : 'cool');
                choices(
                    palette,
                    '配色方式',
                    [
                        { value: 'cool', zh: '冷光开场' },
                        { value: 'warm', zh: '暖光开场' },
                        { value: 'cover', zh: '跟随封面' },
                        { value: 'random', zh: '随机配色' },
                    ],
                    mode,
                    (value) => {
                        writePatch({
                            randomPalette: value === 'random',
                            followCover: value === 'cover',
                            invert: value === 'warm',
                        });
                    },
                );
                hint(palette, '随机配色 > 跟随封面 > 反色开场。随机配色默认开启；关掉它后，跟随封面才会读取封面色，否则使用冷暖开场。');
                toggle(palette, 'randomPalette');
                hint(palette, TOGGLES.randomPalette.desc);
                toggle(palette, 'followCover');
                hint(palette, TOGGLES.followCover.desc);
                toggle(palette, 'invert');
                hint(palette, TOGGLES.invert.desc);
            },
        },
        {
            id: 'lights',
            title: '灯光',
            build(box) {
                const lighting = group(box, '舞台灯光');
                range(lighting, 'spotlights');
                range(lighting, 'glow');
                hint(lighting, '辉光会同时照亮电视主体与周围音箱，并产生泛光；调到 0% 可关闭。');
                lighting.appendChild(el('div', 'sc-label', t('聚光灯律动')));
                choices(lighting, '聚光灯律动', PULSE_SOURCES, () => String(raw('beamSource')), (value) => write('beamSource', value));
                hint(lighting, '聚光灯可单独选择跟随声音（随低频响度）或跟随节拍（踩鼓点脉冲）。');

                const styles = group(box, '灯光样式');
                multi(styles, '灯光样式', LIGHT_STYLES, '已选 {n} 种 · 可多选，至少保留一种。',
                    () => (Math.trunc(Number(raw('lightStyles'))) & 63) || 63,
                    (mask) => {
                        // 与 Zilux2 面板一致：至少保留一种，点最后一种时不做任何改变；optionsOf
                        // 仍保留「值为 0 时回退 63」的上游兜底（外部配置写入 0 的情况）。
                        if (mask) write('lightStyles', mask);
                    });
                hint(styles, '可多选，至少保留一种；全部取消时会回退为六种全开（与 Zilux2 一致）。');
                styles.appendChild(el('div', 'sc-label', t('切换方式')));
                choices(styles, '随机漫游', [{ value: false, zh: '顺序轮换' }, { value: true, zh: '随机漫游' }],
                    () => raw('lightRandom') !== false, (value) => write('lightRandom', value));
                hint(styles, TOGGLES.lightRandom.desc);
                styles.appendChild(el('div', 'sc-label', t('换型触发')));
                choices(styles, '换型触发', PULSE_SOURCES, () => String(raw('styleSource')), (value) => write('styleSource', value));
                range(styles, 'lightEvery');
                range(styles, 'lightGlide');
                hint(styles, '跟随节拍：检测鼓点，每 N 拍滑向下一套样式；跟随声音：按低频能量起伏累计，越响换型越快。');

                const lamps = group(box, '吊顶灯具');
                range(lamps, 'lampFlow');
                range(lamps, 'lampFlowSpeed');
                range(lamps, 'audioPulse');
                hint(lamps, '音频律动关闭时，灯具和舞台灯光会保持满律动的峰值亮度常亮，不再随声音压暗；调高会放大律动幅度。');
                lamps.appendChild(el('div', 'sc-label', t('灯具律动')));
                choices(lamps, '灯具律动', PULSE_SOURCES, () => String(raw('lampSource')), (value) => write('lampSource', value));
                hint(lamps, '六个风扇灯和中央灯盘按左到右的顺序依次渐变颜色，相邻灯错开半个色阶；可单独选择随低频响度呼吸，或随鼓点脉冲。');
            },
        },
        {
            id: 'camera',
            title: '镜头',
            build(box) {
                const rhythm = group(box, '镜头节奏');
                range(rhythm, 'chance');
                range(rhythm, 'restMs');
                hint(rhythm, '每句歌词触发一次自动环绕的概率；短句也能触发，镜头按原速转完。0% 就不会自动环绕。');

                const lens = group(box, '镜头特效');
                range(lens, 'cameraGlitch');
                range(lens, 'turnFx');
                range(lens, 'turnMs');
                hint(lens, '自动环绕开始时全屏镜头失真的强度；0% 关闭。');
                lens.appendChild(el('div', 'sc-label', t('旋转失真样式')));
                multi(lens, '旋转失真样式', TURN_STYLES, '已选 {n} 种 · 可多选，全不选即关闭；默认只启用较柔和的棱镜色散与旋转缩放。',
                    () => Math.trunc(Number(raw('turnStyles'))) & 255,
                    (mask) => write('turnStyles', mask & 255));
                hint(lens, '全屏失真只在自动环绕旋转开始时触发（手动拖动不会触发）：每次环绕从已启用样式里随机选一种并保持，超过「失真时长」后平滑淡出；强度由「旋转失真」控制。');
            },
        },
        {
            id: 'impact',
            title: '撞击',
            build(box) {
                const impact = group(box, '镜头撞击');
                for (const key of ['shakeChance', 'shakeElastic', 'shakeX', 'shakeY', 'shakeZ', 'shakeDepth', 'shakeRollDeg', 'shakeAttack', 'shakeSwing', 'shakeAt', 'shakeDamping', 'shakeSpeedDamp', 'shakeSpeedFrom']) {
                    range(impact, key);
                }
                hint(impact, '换句时按概率触发一次弹性镜头撞击：横向、纵向、推拉、滚转与回摆的弹簧包络与文闪一致。撞击时机是句内的百分比（0% 即换句瞬间）；镜头高速运动时会按「高速弹性削弱」自动减小幅度。');
            },
        },
    ];

    const tabButtons = new Map();
    const sectionNodes = new Map();
    function activate(id) {
        activeSection = id;
        for (const [key, button] of tabButtons) {
            const on = key === id;
            button.classList.toggle('is-on', on);
            button.setAttribute('aria-selected', String(on));
            button.tabIndex = on ? 0 : -1;
        }
        for (const [key, section] of sectionNodes) section.hidden = key !== id;
    }
    for (const def of sections) {
        const section = el('section', 'sc-section');
        section.id = `sc-section-${def.id}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', `sc-tab-${def.id}`);
        def.build(section);
        section.hidden = true;
        body.appendChild(section);
        sectionNodes.set(def.id, section);

        const button = el('button', 'sc-tab');
        button.type = 'button';
        button.id = `sc-tab-${def.id}`;
        button.textContent = t(def.title);
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-controls', section.id);
        button.addEventListener('click', () => activate(def.id));
        button.addEventListener('keydown', (event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const order = sections.map((entry) => entry.id);
            const index = order.indexOf(activeSection);
            const next = order[(index + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
            activate(next);
            tabButtons.get(next)?.focus();
        });
        tabs.appendChild(button);
        tabButtons.set(def.id, button);
    }
    activate(activeSection);

    function sync() {
        if (disposed || syncing) return;
        syncing = true;
        try {
            for (const change of bindings) change();
        } finally {
            syncing = false;
        }
    }
    const stopSettings = settings.onChange(sync);
    sync();

    return () => {
        disposed = true;
        if (typeof stopSettings === 'function') stopSettings();
        root.remove();
    };
}
