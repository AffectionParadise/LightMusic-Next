import { schedule } from './sections.mjs';
import { effects } from './performance.mjs';

const zh = label => ({ 'zh-CN': label });
const select = (key, label, options) => ({ key, label: zh(label), type: /** @type {const} */ ('select'),
  defaultValue: options[0][0], options: options.map(([value, label]) => ({ value, label: zh(label) })) });

/** @type {import('../../folium').FoliumSetting[]} */
export const settings = [
  { ...select('source', '段落来源', [['auto', '自动'], ['manual', '指定时间'], ['beat', '仅跟拍'], ['off', '关闭跃迁']]),
    description: zh('选择「指定时间」后，在播放器面板的「单曲时间表」中添加区间。') },
  select('intensity', '演出强度', [['normal', '标准'], ['still', '静读'], ['cinema', '影院']]),
  { key: 'link', label: zh('重逢连线'), type: 'boolean', defaultValue: true },
  { key: 'upcoming', label: zh('下一句预告'), type: 'boolean', defaultValue: true },
  select('palette', '配色', [['theme', '跟随主题'], ['brass', '深蓝与黄铜金']]),
  select('world', '窗外世界', [['orbit', '星际巡航'], ['belobog', '雪城'],
    ['luofu', '云海'], ['penacony', '霓虹夜色']]),
  { ...select('stars', '星点数量', ['48', '0', '24', '96'].map(value => [value, value])),
    description: zh('在雪城控制飘雪数量。设为 0 时隐藏整个窗外场景。') },
];


const actions = { warp: '跃迁', glow: '柔光', cruise: '巡航' };
const sources = { manual: '指定时间', chorus: '副歌标记', repeat: '重复段落' };
const songKey = song => song?.id ? JSON.stringify([song.source, song.id]) : null;
const empty = { entries: null };

// Session-only: no filesystem permission. Unidentified tracks lose their plan on songChanged.
export function createBook() {
  const plans = new Map(), listeners = new Set();
  const notify = () => listeners.forEach(fn => fn());
  return {
    matches(a, b) {
      if (a === b) return true;
      if (!a || !b) return false;
      if (songKey(a)) return songKey(a) === songKey(b);
      return !b.id && a.source === b.source && a.ref === b.ref && a.title === b.title && a.artist === b.artist;
    },
    read(song, duration) {
      const plan = plans.get(songKey(song));
      if (!plan) return empty;
      if (duration > 0 && (plan.entries.at(-1).end > duration || (plan.duration > 0 && Math.abs(plan.duration - duration) > 2))) {
        return { entries: null, mismatch: true };
      }
      return plan;
    },
    save(song, duration, entries) {
      if (entries.length) plans.set(songKey(song), { duration, entries });
      else plans.delete(songKey(song));
      notify();
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    songChanged() { plans.delete(null); this.status = null; notify(); },
  };
}

export function validateInterval({ start, end }, entries, duration) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return '请填写非负起点和更晚的终点。';
  if (duration > 0 && end > duration) return '结束时间超出曲长。';
  if (entries.some(e => start < e.end && end > e.start)) return '与已保存的区间重叠。';
  return '';
}

function add(parent, tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  if (tag === 'button' || tag === 'input') node.style.cssText = 'color:inherit;background:color-mix(in srgb,var(--folium-bg) 32%,transparent);border:1px solid color-mix(in srgb,var(--folium-secondary) 20%,transparent);border-radius:8px;padding:6px 10px;min-width:0;font:inherit;';
  return node;
}
function button(parent, text, onClick) {
  const node = add(parent, 'button', text);
  node.type = 'button';
  node.style.cursor = 'pointer';
  node.onclick = onClick;
}
function group(parent) {
  const row = add(parent, 'div');
  row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;';
  return row;
}

export function mountPanel(folium, container, ctx, book) {
  const panel = add(container, 'div');
  panel.style.cssText = 'display:grid;gap:12px;padding:12px;color:var(--folium-primary);font:13px/1.5 var(--folium-font);overflow-wrap:anywhere;';
  const hint = add(panel, 'div', '在歌词动画中选择「下一站，重逢」，将段落来源设为「指定时间」以使用下方区间。');

  const heading = add(panel, 'strong');
  const message = add(panel, 'small');
  const list = add(panel, 'div');
  const inputs = ['将当前位置设为开始', '设为结束'].map((text, i) => {
    const row = group(panel);
    const input = add(row, 'input');
    input.type = 'number'; input.min = '0'; input.step = '0.001';
    input.placeholder = i ? '结束（秒）' : '开始（秒）';
    input.style.width = '108px';
    button(row, text, () => { input.value = folium.playback.getState().position.toFixed(3); });
    return input;
  });
  const buttons = group(panel);
  const preview = add(panel, 'div');
  const status = add(panel, 'small');
  let demo = null;
  function update() {
    const { song, duration } = folium.playback.getState();
    const { entries, mismatch } = book.read(song, duration);
    heading.textContent = `单曲时间表 · ${song?.title || '未播放'}`;
    message.textContent = mismatch ? '曲长已变化，已暂停套用。请复核并重新添加。'
      : songKey(song) ? '仅本次会话保存。没有指定区间时使用自动判定。' : '无稳定曲目 ID，切歌后清空。';
    list.replaceChildren();
    demo = null;
    preview.textContent = '';
    inputs.forEach(input => { input.value = ''; });
    for (const entry of entries ?? []) {
      const row = group(list);
      add(row, 'span', `${entry.start.toFixed(3)} – ${entry.end.toFixed(3)}  ${actions[entry.action]}`);
      button(row, '预演前 3 秒', () => {
        demo = { from: performance.now(), start: entry.start, entries: schedule([], { manual: [entry] }) };
      });
      button(row, '移除', () => {
        book.save(song, duration, entries.filter(e => e !== entry));

      });
    }
  }
  function addInterval(action) {
    const { song, duration } = folium.playback.getState();
    if (!song) { message.textContent = '请先选择一首歌。'; return; }
    const entries = book.read(song, duration).entries ?? [];
    const entry = { start: inputs[0].valueAsNumber, end: inputs[1].valueAsNumber, action };
    const error = validateInterval(entry, entries, duration);
    if (error) { message.textContent = error; return; }
    book.save(song, duration, [...entries, entry].sort((a, b) => a.start - b.start));
  }
  for (const [action, label] of Object.entries(actions)) {
    button(buttons, `添加${label}`, () => addInterval(action));
  }
  button(panel, '清空本曲区间', () => {
    const { song, duration } = folium.playback.getState();
    book.save(song, duration, []);
  });
  ctx.every(50, () => {
    const s = book.status;
    hint.hidden = s?.mode === 'manual';
    const info = s?.active ? `${sources[s.active.source]} · ${actions[s.active.action]}` : '巡航';
    status.textContent = `${info}　下一入口 ${s?.next ? s.next.start.toFixed(3) + ' s' : '—'}　拍点 ${s?.beats ?? 0}`;
    if (!demo) return;
    const elapsed = (performance.now() - demo.from) / 1000;
    const time = Math.max(0, demo.start - 3) + elapsed;
    const fx = effects(demo.entries, time);
    preview.textContent = `◇　${time.toFixed(2)} s　${fx.active ? fx.charge ? '蓄力' : actions[fx.active.action] : '巡航'}`;
    preview.style.cssText = `text-align:center;padding:6px;background:rgba(242,200,121,${fx.light * 0.22});letter-spacing:${fx.burst * 4}px;`;
    if (time >= demo.start + 1) demo = null;
  });
  update();
  const unsubscribe = book.subscribe(update);
  return () => { unsubscribe(); panel.remove(); };
}
