/**
 * 糖果飞行的设置面板：照 Zilux2 的 worldSettingsPanel 复刻五个分区与全部控件。
 *
 * Folia 的 schema 只收标量，多选池存成逗号分隔的下标文本；这里把它们画成可按句轮换的多选按钮。
 * 所有可见文字按 panelCtx.locale 在 zh-CN / zh-TW / en / in / vi 之间切换。
 */
import { catalog } from './vendor/candy-engine.mjs';
import { parseIds, encodeIds, SLIDERS } from './settings.mjs';
import { format, normalizeLocale, translate } from './i18n.mjs';

const POOLS = {
    paletteIds: { auto: -1, min: 0, max: 5, names: catalog.palettes },
    layoutIds: { auto: 0, min: 1, max: 48, names: catalog.layouts },
    routeIds: { auto: 0, min: 1, max: 40, names: catalog.routes },
    guideIds: { auto: 0, min: 1, max: 4, names: catalog.guides },
    styleIds: { auto: 0, min: 1, max: 12, names: catalog.styles },
};

const SWATCHES = [
    'linear-gradient(110deg,#ffbdd5,#ffe5a4,#a2e5e8,#cfbaff)',
    'linear-gradient(110deg,#f6adc7,#ffe4ce)',
    'linear-gradient(110deg,#9be4ec,#c6d8ff)',
    'linear-gradient(110deg,#c0a5f5,#f6d5ff)',
    'linear-gradient(110deg,#ffbb87,#ffe6a1)',
    'linear-gradient(110deg,#b9d6fb,#cac3fa,#edbfe6)',
    'linear-gradient(110deg,var(--folium-accent,var(--st-accent,#ea580c)),var(--folium-secondary,var(--st-t2,#71717a)),var(--folium-primary,var(--st-t1,#f4f4f5)))',
];

const DEPTH_ROUTE = (id) => id === 1 || (id >= 16 && id <= 22);
const DROP_ROUTE = (id) => id >= 34 && id <= 40;
const ids = (from, to) => Array.from({ length: to - from }, (_, index) => from + index);

const CSS = `
.cf-panel{--cf-accent:var(--folium-accent,var(--st-accent,#8b7bff));display:flex;flex-direction:column;gap:10px;color:inherit;font-family:inherit;font-size:12px;line-height:1.45;min-width:0}
.cf-tabs{display:flex;flex-wrap:wrap;gap:6px}
.cf-tab,.cf-btn{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.cf-tab{border-radius:999px;padding:4px 12px;font-size:12px}
.cf-tab.is-on,.cf-btn.is-on{background:color-mix(in srgb,var(--cf-accent) 26%,transparent);border-color:color-mix(in srgb,var(--cf-accent) 55%,transparent);font-weight:600}
.cf-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.cf-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.cf-section[hidden]{display:none}
.cf-group{display:flex;flex-direction:column;gap:7px;min-width:0;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:10px}
.cf-group:first-child{border-top:0;padding-top:0}
.cf-group-title{font-size:11px;font-weight:600;letter-spacing:.02em;color:inherit;opacity:.84}
.cf-hint{font-size:11px;line-height:1.5;color:inherit;opacity:.68}
.cf-choices{display:flex;flex-wrap:wrap;gap:5px}
.cf-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 9px;font-size:11px;line-height:1.35;text-align:left}
.cf-btn:hover:not(:disabled),.cf-tab:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.cf-btn.is-on:hover:not(:disabled),.cf-tab.is-on:hover{background:color-mix(in srgb,var(--cf-accent) 33%,transparent)}
.cf-btn:disabled{opacity:.3;cursor:not-allowed}
.cf-tab:focus-visible,.cf-btn:focus-visible,.cf-range:focus-visible,.cf-text:focus-visible{outline:2px solid var(--cf-accent);outline-offset:2px}
.cf-swatch{width:10px;height:10px;border-radius:50%;flex:0 0 auto;box-shadow:inset 0 0 0 1px rgba(0,0,0,.16)}
.cf-row{display:flex;flex-direction:column;gap:4px}
.cf-row.is-locked{opacity:.42}
.cf-row-head{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.cf-label{overflow-wrap:anywhere}
.cf-value{font-size:11px;opacity:.65;font-variant-numeric:tabular-nums;flex:0 0 auto}
.cf-range{width:100%;margin:0;accent-color:var(--cf-accent);cursor:pointer}
.cf-range:disabled{cursor:not-allowed}
.cf-text{width:100%;box-sizing:border-box;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent);color:inherit;padding:6px 8px;font:inherit;font-size:12px}
.cf-text::placeholder{color:color-mix(in srgb,currentColor 45%,transparent)}
`;

export function mountSettingsPanel(container, panelCtx) {
    const doc = container.ownerDocument || document;
    const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || '');
    const settings = panelCtx.settings;
    const read = () => settings.get();
    // 桌面版 Folium 的 settings.set 收 { key: value }；Folia Lite 的自定义面板收 (key, value)。
    const write = (key, value) => {
        if (settings.set.length >= 2) settings.set(key, value);
        else settings.set({ [key]: value });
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
    let activeSection = 'picture';

    const optionName = (poolKey, id) => {
        const pool = POOLS[poolKey];
        return pool.names[poolKey === 'paletteIds' ? id + 1 : id] ?? '';
    };
    const disabled = (poolKey, id) => {
        if (poolKey !== 'routeIds') return false;
        const values = read();
        return (!values.deepEnabled && DEPTH_ROUTE(id)) || (!values.dropEnabled && DROP_ROUTE(id));
    };
    const selected = (poolKey) => {
        const pool = POOLS[poolKey];
        return parseIds(read()[poolKey], pool.min, pool.max);
    };

    const root = el('div', 'cf-panel');
    const style = doc.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);
    container.appendChild(root);

    const tabs = el('div', 'cf-tabs');
    tabs.setAttribute('role', 'tablist');
    root.appendChild(tabs);
    const body = el('div', 'cf-body');
    root.appendChild(body);

    function group(box, title) {
        const node = el('div', 'cf-group');
        node.appendChild(el('div', 'cf-group-title', t(title)));
        box.appendChild(node);
        return node;
    }

    function range(box, key) {
        const meta = SLIDERS[key];
        const row = el('div', 'cf-row');
        const head = el('div', 'cf-row-head');
        const label = el('span', 'cf-label', t(meta.zh));
        const value = el('span', 'cf-value');
        head.append(label, value);
        const input = el('input', 'cf-range');
        input.type = 'range';
        input.min = String(meta.min);
        input.max = String(meta.max);
        input.step = String(meta.step);
        input.setAttribute('aria-label', t(meta.zh));
        input.addEventListener('input', () => {
            write(key, input.valueAsNumber);
            sync();
        });
        row.append(head, input);
        box.appendChild(row);
        bindings.push(() => {
            const current = Number(read()[key]);
            const shown = Number.isFinite(current) ? current : meta.value;
            input.value = String(shown);
            const text = meta.kind === 'parts'
                ? t('{n} 段', { n: String(Math.round(shown)) })
                : meta.kind === 'ms'
                    ? `${Math.round(shown)} ms`
                    : `${Math.round(shown * 100)}%`;
            value.textContent = text;
            input.setAttribute('aria-valuetext', text);
            const locked = (key === 'flightSpeed' || key === 'depth')
                ? !read().deepEnabled
                : key === 'dropHeight'
                    ? !read().dropEnabled
                    : false;
            input.disabled = locked;
            row.classList.toggle('is-locked', locked);
        });
    }

    function choices(box, labelText, options, readValue, write) {
        const grid = el('div', 'cf-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', t(labelText));
        for (const option of options) {
            const button = el('button', 'cf-btn', t(option.zh));
            button.type = 'button';
            button.addEventListener('click', () => {
                write(option.value);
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
    }

    function pool(box, labelText, poolKey, items, swatches) {
        const meta = POOLS[poolKey];
        if (items.includes(meta.auto)) {
            const hint = el('div', 'cf-hint');
            bindings.push(() => {
                const count = selected(poolKey).filter((id) => !disabled(poolKey, id)).length;
                const autoName = t(optionName(poolKey, meta.auto));
                hint.textContent = `${count ? t('已选 {n} 项', { n: String(count) }) : t('自动搭配')} · ${t('可多选，按句轮换。点击「{name}」清空选择。', { name: autoName })}`;
            });
            box.appendChild(hint);
        }
        const grid = el('div', 'cf-choices');
        grid.setAttribute('role', 'group');
        grid.setAttribute('aria-label', t(labelText));
        items.forEach((id, index) => {
            const button = el('button', 'cf-btn');
            button.type = 'button';
            if (swatches?.[index]) {
                const swatch = el('span', 'cf-swatch');
                swatch.style.background = swatches[index];
                swatch.setAttribute('aria-hidden', 'true');
                button.appendChild(swatch);
            }
            button.appendChild(doc.createTextNode(t(optionName(poolKey, id))));
            button.addEventListener('click', () => {
                const current = selected(poolKey);
                const next = id === meta.auto
                    ? []
                    : current.includes(id)
                        ? current.filter((value) => value !== id)
                        : [...current, id];
                write(poolKey, encodeIds(next));
                sync();
            });
            bindings.push(() => {
                button.disabled = disabled(poolKey, id);
                const current = selected(poolKey);
                const on = id === meta.auto
                    ? !current.some((value) => !disabled(poolKey, value))
                    : current.includes(id);
                button.classList.toggle('is-on', on);
                button.setAttribute('aria-pressed', String(on));
            });
            grid.appendChild(button);
        });
        box.appendChild(grid);
    }

    function keywords(box) {
        const input = el('input', 'cf-text');
        input.type = 'text';
        input.maxLength = 160;
        input.spellcheck = false;
        input.autocomplete = 'off';
        input.placeholder = t('自动判断，或输入词语，用逗号隔开');
        input.setAttribute('aria-label', t('重点词'));
        input.addEventListener('input', () => {
            write('keywords', input.value.slice(0, 160));
            sync();
        });
        box.appendChild(input);
        bindings.push(() => {
            const current = String(read().keywords ?? '');
            if (doc.activeElement !== input && input.value !== current) input.value = current;
        });
    }

    const sections = [
        {
            id: 'picture',
            title: '画面',
            build(box) {
                const background = group(box, '透明背景');
                choices(background, '透明背景', [
                    { value: false, zh: '关闭' },
                    { value: true, zh: '开启' },
                ], () => Boolean(read().transparentBackground), (value) => write('transparentBackground', value));
                background.appendChild(el('div', 'cf-hint', t('打开后去掉全部背景与装饰，只保留文字和译文框，露出 Folia 自己的背景。')));
                pool(group(box, '配色'), '配色', 'paletteIds', ids(-1, 6), SWATCHES);
                const keywordColors = group(box, '关键词着色');
                choices(keywordColors, '关键词着色', [
                    { value: false, zh: '关闭' },
                    { value: true, zh: '开启' },
                ], () => Boolean(read().keywordColors), (value) => write('keywordColors', value));
                keywordColors.appendChild(el('div', 'cf-hint', t('使用 Folia 主题里的关键词颜色（wordColors）给主歌词中命中的词上色；没有关键词时保持原配色。')));
                const interaction = group(box, '画面互动');
                for (const key of ['beat', 'response', 'follow', 'expression']) range(interaction, key);
            },
        },
        {
            id: 'layout',
            title: '排版',
            build(box) {
                pool(group(box, '画面排版'), '画面排版', 'layoutIds', [0, 48, 41]);
                pool(group(box, '失重漫游'), '失重漫游', 'layoutIds', ids(42, 48));
                pool(group(box, '糖果剧场'), '糖果剧场', 'layoutIds', ids(25, 41));
                pool(group(box, '梦幻立体'), '梦幻立体', 'layoutIds', ids(13, 25));
                pool(group(box, '糖果飞行'), '糖果飞行', 'layoutIds', ids(1, 13));
            },
        },
        {
            id: 'route',
            title: '路线',
            build(box) {
                const deep = group(box, '纵深穿越开关');
                choices(deep, '纵深穿越', [
                    { value: false, zh: '关闭' },
                    { value: true, zh: '开启' },
                ], () => Boolean(read().deepEnabled), (value) => write('deepEnabled', value));
                deep.appendChild(el('div', 'cf-hint', t('关闭后，自动运镜和自选轮换都会跳过全部纵深穿越镜头。')));

                const drop = group(box, '高空下坠开关');
                choices(drop, '高空下坠', [
                    { value: false, zh: '关闭' },
                    { value: true, zh: '开启' },
                ], () => Boolean(read().dropEnabled), (value) => write('dropEnabled', value));
                drop.appendChild(el('div', 'cf-hint', t('自动运镜会在长句间加入下坠。只选「下坠混剪」可连续轮换六种下坠镜头。')));

                pool(group(box, '镜头路线'), '镜头路线', 'routeIds', [0, 33, 22, 40]);
                pool(group(box, '高空下坠'), '高空下坠', 'routeIds', ids(34, 40));
                pool(group(box, '失重镜头'), '失重镜头', 'routeIds', ids(27, 33));
                pool(group(box, '纵深穿越'), '纵深穿越', 'routeIds', [1, ...ids(16, 22)]);
                pool(group(box, '常规镜头'), '常规镜头', 'routeIds', [...ids(2, 16), ...ids(23, 27)]);
            },
        },
        {
            id: 'camera',
            title: '运镜',
            build(box) {
                pool(group(box, '句内运镜'), '句内运镜', 'guideIds', ids(0, 5));
                const guidance = group(box, '唱词引导');
                range(guidance, 'guidance');
                range(guidance, 'guideStar');
                guidance.appendChild(el('div', 'cf-hint', t('镜头按唱点提前移向下一个词。引导星亮度调到 0 可只保留运镜，引导幅度调到 0 恢复原来的跟随。')));
                const rhythm = group(box, '镜头节奏');
                for (const key of ['travel', 'cameraSpring', 'levity', 'flightSpeed']) range(rhythm, key);
                const space = group(box, '空间与幅度');
                for (const key of ['depth', 'dropHeight', 'spacing', 'bank', 'pull']) range(space, key);
            },
        },
        {
            id: 'lyrics',
            title: '歌词',
            build(box) {
                const reveal = group(box, '显示方式');
                choices(reveal, '显示方式', [
                    { value: '0', zh: '自动混合' },
                    { value: '1', zh: '逐词' },
                    { value: '2', zh: '逐字母' },
                ], () => String(read().reveal), (value) => write('reveal', value));
                pool(group(box, '文字动效'), '文字动效', 'styleIds', ids(0, 13));
                const entrance = group(box, '入场与拆句');
                for (const key of ['spring', 'jelly', 'splitChance', 'maxParts']) range(entrance, key);
                keywords(group(box, '重点词'));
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
        const section = el('section', 'cf-section');
        section.id = `cf-section-${def.id}`;
        section.setAttribute('role', 'tabpanel');
        section.setAttribute('aria-labelledby', `cf-tab-${def.id}`);
        def.build(section);
        section.hidden = true;
        body.appendChild(section);
        sectionNodes.set(def.id, section);

        const button = el('button', 'cf-tab');
        button.type = 'button';
        button.id = `cf-tab-${def.id}`;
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
