/**
 * Folia 宿主字体桥（替换 Zilux2 的全局歌词字体模块）。
 *
 * Folia 移植版只认宿主给的一整条 CSS 字体栈：`folium.theme.resolveFontStack(theme)`。
 * 不读 localStorage、不读 Zilux2 的字体偏好，也不按语言拆分字体；`font` 参数只在宿主栈
 * 为空时决定上游的内置后备字族。`setFoliaFontStack` 变化时会通知 `onLyricFont` 的监听
 * （sandglintStage 用它清空字模缓存并重排）。
 */

export type LyricFontLang = 'zh' | 'en' | 'ja' | 'ko';
export type LyricFontOverrides = Partial<Record<LyricFontLang, string>>;

type FontListener = (family: string, fonts: LyricFontOverrides) => void;

export const LYRIC_FONT_LANGS: ReadonlyArray<{ id: LyricFontLang; label: string }> = [
  { id: 'zh', label: '中文' },
  { id: 'ja', label: '日文' },
  { id: 'ko', label: '韩文' },
  { id: 'en', label: '英文' },
];

const listeners = new Set<FontListener>();
let hostStack = '';

const normalizeStack = (stack: unknown): string => String(stack ?? '').trim();

/** 宿主字体栈变化时调用；同一个栈不会重复通知。 */
export function setFoliaFontStack(stack: string): void {
  const next = normalizeStack(stack);
  if (next === hostStack) return;
  hostStack = next;
  for (const listener of [...listeners]) {
    try {
      listener(hostStack, {});
    } catch (error) {
      console.warn('[sandglint] lyric font listener failed', error);
    }
  }
}

/** 当前 Folia 宿主字体栈（空串表示宿主没有指定字体）。 */
export function foliaFontStack(): string {
  return hostStack;
}

/**
 * 把宿主字体栈放在上游后备字族之前。宿主栈为空时原样返回后备字族。
 * 旧签名的 text / mode 参数保留只为让上游调用点不必改动；Folia 不为单个效果或语言另设字体。
 */
export function lyricFontStack(fallback: string, _text?: string, _mode?: string): string {
  return hostStack || fallback;
}

/** 上游接口的兼容实现：Folia 只有一个全局字体，不按语言覆盖。 */
export function lyricFontFamily(): string {
  return hostStack;
}

export function lyricFontOverrides(): LyricFontOverrides {
  return {};
}

export function lyricFontFamilyFor(_lang: LyricFontLang | ''): string {
  return hostStack;
}

export function lyricFontStackOf(family: string, fallback: string): string {
  return family ? `${family}, ${fallback}` : fallback;
}

export function lyricLangOf(text: string): LyricFontLang | '' {
  if (!text) return '';
  if (/[\u3040-\u30ff\u31f0-\u31ff]/.test(text)) return 'ja';
  if (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(text)) return 'zh';
  if (/[A-Za-z\u00c0-\u024f]/.test(text)) return 'en';
  return '';
}

export function lyricDominantLang(text: string): LyricFontLang | '' {
  const counts: Record<LyricFontLang, number> = { zh: 0, en: 0, ja: 0, ko: 0 };
  for (const ch of Array.from(text || '')) {
    if (/[\u3040-\u30ff\u31f0-\u31ff]/.test(ch)) counts.ja += 1;
    else if (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/.test(ch)) counts.ko += 1;
    else if (/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(ch)) counts.zh += 1;
    else if (/[A-Za-z\u00c0-\u024f]/.test(ch)) counts.en += 1;
  }
  let best: LyricFontLang | '' = '';
  let max = 0;
  for (const id of ['zh', 'ja', 'ko', 'en'] as const) {
    if (counts[id] > max) {
      max = counts[id];
      best = id;
    }
  }
  return best;
}

export interface ModeFont {
  main: string;
  overrides: LyricFontOverrides;
}

/** Folia 没有效果级字体偏好；返回空记录，让调用方退回宿主字体。 */
export function modeFont(_mode: string): ModeFont {
  return { main: '', overrides: {} };
}

export function modeFontFamily(_mode: string): string {
  return '';
}

/** 保留给上游设置页的接口；Folia 里没有可写的本地字体偏好，忽略写入。 */
export function setModeFontFamily(_mode: string, _family: string, _lang: LyricFontLang | '' = ''): void {}

/** 保留给上游 DOM 歌词的接口；Folia 舞台不使用 CSS 变量。 */
export function applyLyricFontVar(): void {}

/** 保留给上游设置页的接口；Folia 里字体由宿主主题提供，忽略写入。 */
export function setLyricFontFamily(_family: string, _lang: LyricFontLang | '' = ''): void {}

/** 订阅字体变化（sandglintStage 用它清空字模并重排）。返回退订函数。 */
export function onLyricFont(listener: FontListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 宿主重新应用同一字体栈时也可主动刷新监听者（不读 storage）。 */
export function reloadLyricFont(notifyListeners = false): void {
  applyLyricFontVar();
  if (!notifyListeners) return;
  for (const listener of [...listeners]) {
    try {
      listener(hostStack, {});
    } catch (error) {
      console.warn('[sandglint] lyric font listener failed', error);
    }
  }
}
