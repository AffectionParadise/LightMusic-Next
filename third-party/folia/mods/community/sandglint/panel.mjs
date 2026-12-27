/**
 * 流麻闪粉设置面板：顶部常驻透明背景大卡片，下面五个页签覆盖全部 60 个上游参数。
 * 所有控件始终可用（联动只给提示，不隐藏/禁用），配色与明暗主题继承 currentColor。
 */
import { CHOICES, ENTRY_HINTS, HOST_DEFAULTS, PALETTES, SETTINGS, SLIDERS, TABS, hostValueFor } from './settings.mjs';
import { normalizeLocale, translate } from './i18n.mjs';

const CSS = `
.sgp{display:flex;flex-direction:column;gap:10px;min-width:0;color:inherit;font:inherit;font-size:12px;line-height:1.45}
.sgp *{box-sizing:border-box}
.sgp-top{position:relative;display:flex;flex-direction:column;gap:8px;min-width:0;border:1.5px solid color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 55%,transparent);background:linear-gradient(135deg,color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 18%,transparent),color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 7%,transparent));border-radius:14px;padding:12px 14px;box-shadow:0 1px 0 color-mix(in srgb,currentColor 8%,transparent)}
.sgp-top-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;min-width:0}
.sgp-top-titles{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 200px}
.sgp-top-title{font-size:14px;font-weight:750;letter-spacing:.01em;color:inherit;overflow-wrap:anywhere}
.sgp-top-desc{font-size:11px;line-height:1.55;opacity:.8;overflow-wrap:anywhere}
.sgp-top-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:0 0 auto}
.sgp-switch{display:inline-flex;align-items:center;gap:3px;padding:3px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 20%,transparent);background:color-mix(in srgb,currentColor 8%,transparent)}
.sgp-switch-btn{appearance:none;border:0;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:600;line-height:1.3;padding:7px 16px;min-width:56px;border-radius:999px;cursor:pointer;transition:background .15s ease,color .15s ease}
.sgp-switch-btn:hover{background:color-mix(in srgb,currentColor 12%,transparent)}
.sgp-switch-btn.is-on{background:var(--folium-accent,var(--sgp-accent,#e8794a));color:#101216;box-shadow:0 1px 5px color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 45%,transparent)}
.sgp-switch-btn:focus-visible,.sgp-reset-btn:focus-visible,.sgp-tab:focus-visible,.sgp-btn:focus-visible,.sgp-range:focus-visible{outline:2px solid var(--folium-accent,var(--sgp-accent,#e8794a));outline-offset:2px}
.sgp-reset-btn{appearance:none;font:inherit;font-size:11px;font-weight:600;line-height:1.3;color:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 20%,transparent);background:color-mix(in srgb,currentColor 6%,transparent);border-radius:999px;padding:7px 14px;white-space:nowrap}
.sgp-reset-btn:hover{background:color-mix(in srgb,currentColor 14%,transparent)}
.sgp-status{font-size:11px;opacity:.75;min-height:16px}
.sgp-state{display:flex;align-items:flex-start;gap:6px;font-size:11px;line-height:1.5;opacity:.86}
.sgp-state::before{content:"";flex:0 0 auto;width:7px;height:7px;margin-top:5px;border-radius:50%;background:color-mix(in srgb,currentColor 42%,transparent)}
.sgp-top.is-on .sgp-state::before{background:var(--folium-accent,var(--sgp-accent,#e8794a));box-shadow:0 0 0 3px color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 25%,transparent)}
.sgp-layer-hint{font-size:11px;line-height:1.55;opacity:.66;border-top:1px dashed color-mix(in srgb,currentColor 16%,transparent);padding-top:7px}
.sgp-tabs{display:flex;flex-wrap:wrap;gap:6px}
.sgp-tab,.sgp-btn{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.sgp-tab{border-radius:999px;padding:5px 15px;font-size:12px;font-weight:600}
.sgp-tab.is-on,.sgp-btn.is-on{background:color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 24%,transparent);border-color:color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 58%,transparent);font-weight:650}
.sgp-tab:hover,.sgp-btn:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.sgp-tab.is-on:hover,.sgp-btn.is-on:hover{background:color-mix(in srgb,var(--folium-accent,var(--sgp-accent,#e8794a)) 32%,transparent)}
.sgp-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.sgp-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.sgp-section[hidden]{display:none}
.sgp-group{display:flex;flex-direction:column;gap:7px;min-width:0;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:10px}
.sgp-group:first-child{border-top:0;padding-top:0}
.sgp-group-title{font-size:11px;font-weight:700;opacity:.85;letter-spacing:.02em}
.sgp-hint{font-size:11px;line-height:1.55;opacity:.68;overflow-wrap:anywhere}
.sgp-choices{display:flex;flex-wrap:wrap;gap:5px}
.sgp-btn{display:inline-flex;align-items:center;gap:6px;max-width:100%;border-radius:999px;padding:4px 11px;font-size:11px;line-height:1.45;text-align:left}
.sgp-swatch{width:12px;height:12px;border-radius:50%;flex:0 0 auto;box-shadow:inset 0 0 0 1px rgba(0,0,0,.16),0 0 0 1px color-mix(in srgb,currentColor 10%,transparent)}
.sgp-row{display:flex;flex-direction:column;gap:4px;min-width:0}
.sgp-row-head{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.sgp-label{font-size:12px}
.sgp-value{font-size:11px;opacity:.68;font-variant-numeric:tabular-nums;flex:0 0 auto;white-space:nowrap}
.sgp-range{width:100%;margin:0;accent-color:var(--folium-accent,var(--sgp-accent,#e8794a));cursor:pointer;height:18px}
.sgp-footer{font-size:11px;line-height:1.5;opacity:.62;padding-top:2px}
.sgp-note{font-size:11px;line-height:1.6;opacity:.72;border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:10px;padding:8px 10px;overflow-wrap:anywhere}
`;

/** 除「文字入场」随选项变化外，其余字段的说明。 */
const HINTS = {
  font: '优先使用 Folia 主题设置的字体栈；宿主未设置字体时，这里选择后备字族。',
  followCover: '跟随封面时，歌词和流动的颜料一起换色；没有可用的封面色时回退到固定色板。',
  palette: '「配色方式」为固定配色时使用这块色板；跟随封面时以封面取色为准。',
  showLyrics: '关闭后只保留流体与闪粉背景，不绘制歌词。',
  release: '逐词融化：每个词唱完并停留后各自融化；整句融化：整句一起融化。',
  sentence: '开启后整句会按「整句倾角」和「整句时长」摆动入场；倾角为 0 时只做时长过渡。',
  quality: '节能 / 均衡 / 精细决定 WebGL 内部渲染分辨率与帧率上限，越精细越清晰也越耗性能。',
  flow: '「循环变化」按预设漂移与波浪循环；其余四种方向固定流向；「涡流」叠加旋转。',
  cameraMode: '「原有视角」保留 2D 屏幕歌词与拖拽、滚轮、双击复位；「跟随运镜」让歌词落在沙面上，由 3D 相机带着平移、推拉、环绕轻摆，句内推近、间奏拉远，换句时轻撞一下。跟随运镜时也可拖拽 / 滚轮临时接管，松手约 2.6 秒后平滑回到自动运镜，双击立即回到跟随。',
  free: '关闭时锁定镜头；开启后可拖拽旋转、滚轮缩放、右键拖动平移、双击恢复初始视角。',
};

/** 供单元测试核对提示文案都有五语翻译（面板本身不依赖这个导出）。 */
export const PANEL_HINTS = HINTS;

export function mountSettingsPanel(container, panelCtx) {
  const doc = container.ownerDocument || document;
  const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || '');
  const settings = panelCtx.settings;
  const read = () => {
    try {
      return settings?.get?.() || {};
    } catch {
      return {};
    }
  };
  const t = (text) => translate(text, locale);
  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const bindings = [];
  let disposed = false;
  let active = TABS[0].id;
  let statusTimer = 0;

  /** 缺值 / null 回退到与 optionsOf 一致的宿主默认值（select 是字符串）。 */
  const valueOf = (key) => {
    const value = read()?.[key];
    return value === undefined || value === null ? HOST_DEFAULTS[key] : value;
  };
  /** 兼容 settings.set(patch) 与 settings.set(key, value)。枚举写字符串下标。 */
  const write = (key, value) => {
    const hostValue = hostValueFor(key, value);
    if (typeof settings.set === 'function' && settings.set.length >= 2) settings.set(key, hostValue);
    else settings.set({ [key]: hostValue });
  };
  const formatNumber = (value) => (Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10));
  const unitText = (unit) => {
    if (unit === ' ms') return ' ' + t('毫秒');
    if (unit === '°') return t('度');
    if (unit === ' 秒') return ' ' + t('秒');
    return unit === '%' ? '%' : unit;
  };
  const nameOf = (key) => t(SLIDERS[key]?.label ?? CHOICES[key]?.label ?? key);

  const root = el('div', 'sgp');
  root.dataset.locale = locale;
  const style = doc.createElement('style');
  style.textContent = CSS;
  root.appendChild(style);
  container.appendChild(root);

  // ── 顶部常驻透明背景卡片（不放进任何页签） ─────────────────────────────
  const top = el('section', 'sgp-top');
  top.dataset.card = 'transparent';
  top.dataset.key = 'transparentBackground';
  top.setAttribute('aria-label', t('透明背景'));
  const topHead = el('div', 'sgp-top-head');
  const titles = el('div', 'sgp-top-titles');
  titles.appendChild(el('div', 'sgp-top-title', t('透明背景 · 透出 Folia 自己的背景')));
  titles.appendChild(el('div', 'sgp-top-desc', t('打开后隐藏流麻闪粉的流体颜料、闪粉与 WebGL 场景，改用带描边和阴影的透明歌词层，只保留歌词与闪粉，露出 Folia 自己的背景；浅色、彩色、深色背景都可读。关闭后恢复完整上游画面。')));
  const actions = el('div', 'sgp-top-actions');
  const switchWrap = el('div', 'sgp-switch');
  switchWrap.setAttribute('role', 'group');
  switchWrap.setAttribute('aria-label', t('透明背景'));
  for (const on of [false, true]) {
    const button = el('button', 'sgp-switch-btn', t(on ? '开启' : '关闭'));
    button.type = 'button';
    button.dataset.value = String(on);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      write('transparentBackground', on);
      sync();
    });
    bindings.push(() => {
      const activeOn = Boolean(valueOf('transparentBackground')) === on;
      button.classList.toggle('is-on', activeOn);
      button.setAttribute('aria-pressed', String(activeOn));
    });
    switchWrap.appendChild(button);
  }
  const resetButton = el('button', 'sgp-reset-btn', t('恢复默认'));
  resetButton.type = 'button';
  resetButton.dataset.action = 'reset';
  resetButton.addEventListener('click', resetAll);
  const status = el('span', 'sgp-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  actions.append(switchWrap, resetButton, status);
  topHead.append(titles, actions);
  const state = el('div', 'sgp-state');
  top.append(topHead, state);
  top.appendChild(el('div', 'sgp-layer-hint', t('透明模式使用 Canvas2D 歌词层：保留排版、字形、逐字入场、融化、配色、关键词色与闪粉流动；3D 运镜、流体颜料、景深、胶片颗粒与辉光不参与透明层。')));
  root.appendChild(top);

  // ── 页签 ────────────────────────────────────────────────────────────────
  const tabs = el('div', 'sgp-tabs');
  tabs.setAttribute('role', 'tablist');
  root.appendChild(tabs);
  const body = el('div', 'sgp-body');
  root.appendChild(body);
  const footer = el('div', 'sgp-footer', t('设置改动即时生效，并会随 Folia 的配置导入导出一起保存。'));
  root.appendChild(footer);

  const hint = (parent, text) => {
    const node = el('div', 'sgp-hint', text);
    parent.appendChild(node);
    return node;
  };

  const choiceControl = (group, key) => {
    const meta = CHOICES[key];
    const grid = el('div', 'sgp-choices');
    grid.dataset.key = key;
    grid.dataset.control = 'choice';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-label', nameOf(key));
    for (const option of meta.options) {
      const button = el('button', 'sgp-btn');
      button.type = 'button';
      button.dataset.key = key;
      button.dataset.value = String(option.value);
      button.setAttribute('aria-pressed', 'false');
      if (key === 'palette') {
        const swatch = el('span', 'sgp-swatch');
        const colors = PALETTES[option.value]?.slice(1) ?? [];
        swatch.style.background = 'linear-gradient(115deg,' + colors.join(',') + ')';
        swatch.setAttribute('aria-hidden', 'true');
        button.append(swatch, doc.createTextNode(t(option.label)));
      } else {
        button.textContent = t(option.label);
      }
      button.addEventListener('click', () => {
        write(key, option.value);
        sync();
      });
      bindings.push(() => {
        const on = String(valueOf(key)) === String(option.value);
        button.classList.toggle('is-on', on);
        button.setAttribute('aria-pressed', String(on));
      });
      grid.appendChild(button);
    }
    group.appendChild(grid);
    if (key === 'entry') {
      const dynamic = hint(group, '');
      dynamic.classList.add('sgp-entry-hint');
      bindings.push(() => {
        const index = Number(valueOf('entry'));
        dynamic.textContent = t(ENTRY_HINTS[Number.isInteger(index) && ENTRY_HINTS[index] ? index : 0]);
      });
    } else if (HINTS[key]) {
      hint(group, t(HINTS[key]));
    }
  };

  const rangeControl = (group, key) => {
    const meta = SLIDERS[key];
    const row = el('div', 'sgp-row');
    row.dataset.key = key;
    row.dataset.control = 'range';
    const head = el('div', 'sgp-row-head');
    const value = el('span', 'sgp-value');
    head.append(el('span', 'sgp-label', t(meta.label)), value);
    const input = el('input', 'sgp-range');
    input.type = 'range';
    input.min = String(meta.min);
    input.max = String(meta.max);
    input.step = String(meta.step);
    input.dataset.key = key;
    input.setAttribute('aria-label', t(meta.label));
    input.addEventListener('input', () => {
      const next = input.valueAsNumber;
      if (Number.isFinite(next)) {
        write(key, next);
        sync();
      }
    });
    row.append(head, input);
    group.appendChild(row);
    bindings.push(() => {
      const raw = Number(valueOf(key));
      const shown = Number.isFinite(raw) ? raw : meta.value;
      input.value = String(shown);
      const text = formatNumber(shown) + unitText(meta.unit);
      value.textContent = text;
      input.setAttribute('aria-valuetext', text);
    });
    if (HINTS[key]) hint(group, t(HINTS[key]));
  };

  const sectionNodes = new Map();
  const tabButtons = new Map();
  const activate = (id) => {
    active = id;
    for (const [key, button] of tabButtons) {
      const on = key === id;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
    }
    for (const [key, section] of sectionNodes) section.hidden = key !== id;
  };
  for (const tab of TABS) {
    const section = el('section', 'sgp-section');
    section.id = `sgp-section-${tab.id}`;
    section.dataset.tab = tab.id;
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', `sgp-tab-${tab.id}`);
    for (const groupDef of tab.groups) {
      const group = el('div', 'sgp-group');
      group.dataset.group = groupDef.label;
      group.appendChild(el('div', 'sgp-group-title', t(groupDef.label)));
      for (const key of groupDef.keys) {
        if (CHOICES[key]) choiceControl(group, key);
        else if (SLIDERS[key]) rangeControl(group, key);
        else throw new Error(`sandglint panel: unknown field ${key}`);
      }
      if (tab.id === 'palette' && groupDef.label === '光线与质感') {
        const note = el('div', 'sgp-note', t('主歌词中命中 Folia 主题「情绪词配色」的字词使用宿主颜色；改色或清空即时生效，标题与备用文本不误染。'));
        note.dataset.note = 'keywords';
        group.appendChild(note);
      }
      section.appendChild(group);
    }
    section.hidden = true;
    body.appendChild(section);
    sectionNodes.set(tab.id, section);
    const button = el('button', 'sgp-tab', t(tab.label));
    button.type = 'button';
    button.id = `sgp-tab-${tab.id}`;
    button.dataset.tab = tab.id;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', section.id);
    button.addEventListener('click', () => activate(tab.id));
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const order = TABS.map((entry) => entry.id);
      const index = order.indexOf(active);
      const nextId = order[(index + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
      activate(nextId);
      tabButtons.get(nextId)?.focus();
    });
    tabs.appendChild(button);
    tabButtons.set(tab.id, button);
  }
  activate(active);

  function resetAll() {
    if (disposed) return;
    if (typeof settings.reset === 'function') {
      settings.reset();
    } else {
      const patch = {};
      for (const field of SETTINGS) patch[field.key] = field.type === 'select' ? String(field.defaultValue) : field.defaultValue;
      if (typeof settings.set === 'function' && settings.set.length >= 2) {
        for (const [key, value] of Object.entries(patch)) settings.set(key, value);
      } else settings.set(patch);
    }
    sync();
    status.textContent = t('已恢复默认设置');
    if (statusTimer) clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusTimer = 0;
      if (!disposed) status.textContent = '';
    }, 2400);
  }

  const sync = () => {
    if (disposed) return;
    for (const change of bindings) {
      try {
        change();
      } catch (error) {
        console.warn('[sandglint] panel binding failed', error);
      }
    }
    const on = Boolean(valueOf('transparentBackground'));
    top.classList.toggle('is-on', on);
    state.textContent = t(on
      ? '当前为透明模式：只显示歌词与闪粉；3D 运镜、流体颜料、景深等 WebGL 专属画面隐藏。'
      : '当前为完整画面：真实 WebGL2 着色器绘制流体颜料、闪粉、歌词与 3D 运镜。');
  };
  const stop = typeof settings?.onChange === 'function' ? settings.onChange(sync) : undefined;
  sync();

  return () => {
    disposed = true;
    if (statusTimer) clearTimeout(statusTimer);
    if (typeof stop === 'function') stop();
    root.remove();
  };
}
