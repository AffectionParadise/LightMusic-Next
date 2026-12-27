/**
 * 流麻闪粉 Sandglint 的 Folia 引擎入口。
 *
 * 正常模式：Zilux2 v1.4.0 的 createSandglintStage + WebGL2 六通道着色器，draft 模式
 * 使用每次挂载独立的 renderer cache（不碰上游 mainCache，也不读 localStorage）。
 * 透明背景模式：隐藏 WebGL 舞台，改由 sandglintFoliaLayer 的透明 Canvas2D 歌词层
 * 绘制（同一个 compileScore 分镜、宿主字体、关键词色、逐字入场/融化与闪粉）。
 * 字体：只用 setFoliaFontStack 传入的 Folia 宿主字体栈；宿主栈为空时才用上游 font 后备。
 */
import { createSandglintStage } from './ui/sandglintStage';
import { choices, defaults, palettes, sliders, type Settings } from './ui/sandglint/settings';
import { compileScore } from './ui/sandglint/score';
import { lyricFontStack, setFoliaFontStack } from './ui/lyricFont';
import { createSandglintFoliaLayer } from './ui/sandglintFoliaLayer';
import type { LumiereSongInput } from './ui/lyricStage';
import type { CoverColors } from './ui/coverColors';

export const catalog = { defaults, sliders, choices, palettes };

export type SandglintDraft = Settings & { transparentBackground: boolean };

function fieldRow(key: string): readonly [string, number, unknown] {
  return (sliders as Record<string, unknown>)[key] as readonly [string, number, unknown]
    ?? (choices as Record<string, unknown>)[key] as readonly [string, number, unknown];
}

/** 与上游 settings.read() 的钳制规则一致：范围数值只认有限数字，枚举只认范围内的整数。 */
export function normalizeSettings(values: unknown): Settings {
  const source = (values && typeof values === 'object' ? values : {}) as Record<string, unknown>;
  const result = { ...defaults } as unknown as Record<string, unknown>;
  for (const key of Object.keys(defaults)) {
    const row = fieldRow(key);
    const value = source[key];
    if (!row) continue;
    if (typeof row[2] === 'number') {
      if (typeof value === 'number' && Number.isFinite(value)) {
        result[key] = Math.max(row[2], Math.min(row[3] as number, value));
      }
    } else {
      // Folia select values arrive as numeric strings ('0'..'N-1'); also accept
      // raw numbers so settings.set(patch) with an index keeps working.
      let index = NaN;
      if (typeof value === 'number') index = value;
      else if (typeof value === 'string' && /^\d+$/.test(value.trim())) index = Number(value.trim());
      if (Number.isInteger(index) && index >= 0 && index < (row[2] as readonly unknown[]).length) {
        result[key] = index;
      }
    }
  }
  return result as unknown as Settings;
}

const CSS = `
.sg-folia-root{position:absolute;inset:0;overflow:hidden;background:#070b12}
.sg-folia-root.sg-is-transparent{background:transparent}
.sg-folia-root .lyrics-stage.is-sandglint{position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .7s ease;background:#070b12}
.sg-folia-root .lyrics-stage.is-sandglint.is-on.is-ready{opacity:1}
.sg-folia-root .lyrics-stage.is-sandglint.is-failed{opacity:0!important}
.sg-folia-root .lyrics-stage.is-sandglint.sg-is-hidden{visibility:hidden;opacity:0!important;pointer-events:none;transition:none}
.sg-folia-root .lyrics-stage.is-sandglint canvas{position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none}
.sg-folia-root .lyrics-stage.is-sandglint.is-free.is-on.is-painted{pointer-events:auto;touch-action:none;cursor:grab}
.sg-folia-root .lyrics-stage.is-sandglint.is-free:active{cursor:grabbing}
.sg-folia-root .sg-folia-transparent{z-index:2;display:none}
.sg-folia-root.sg-is-transparent .sg-folia-transparent{display:block}
.sg-folia-root.sg-is-hidden{visibility:hidden}
`;

function ensureStyle(doc: Document) {
  if (doc.getElementById('sandglint-folia-style')) return;
  const style = doc.createElement('style');
  style.id = 'sandglint-folia-style';
  style.textContent = CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

export interface SandglintEngineFrame {
  ms: number;
  playing: boolean;
  visible?: boolean;
  cover?: CoverColors | null;
}

export interface SandglintEngineOptions {
  onCameraChanged?: () => void;
}

export function createSandglintEngine(host: HTMLElement, options: SandglintEngineOptions = {}) {
  const doc = host.ownerDocument || document;
  ensureStyle(doc);
  const root = doc.createElement('div');
  root.className = 'sg-folia-root';
  host.appendChild(root);

  const draft: SandglintDraft = { ...defaults, transparentBackground: false };
  const stage = createSandglintStage(draft, options.onCameraChanged ?? (() => {}));
  root.appendChild(stage.root);
  const layer = createSandglintFoliaLayer();
  root.appendChild(layer.canvas);
  // 上游 createSandglintStage 本身不会自动激活；Folia 的 mount 一创建就激活，让它
  // 在后台链接着色器。透明模式下 update 不驱动 WebGL，但渲染器仍会预先就绪。
  stage.activate();

  let transparent = false;
  let disposed = false;
  let fontStack = '';
  let lines: LumiereSongInput['lines'] = [];
  let first = 0;
  let title = '';
  let score = compileScore([], 0, '');
  let cover: CoverColors | null = null;

  function applyTransparent(next: boolean) {
    if (next === transparent) return;
    transparent = next;
    root.classList.toggle('sg-is-transparent', next);
    stage.root.classList.toggle('sg-is-hidden', next);
    // The transparent canvas carries an inline display:none so it stays hidden
    // in the full WebGL mode; the class alone cannot override an inline style.
    layer.canvas.style.display = next ? 'block' : 'none';
    if (!next) layer.clear();
  }

  function setSettings(values: unknown): Settings {
    if (disposed) return normalizeSettings(values);
    const normalized = normalizeSettings(values);
    for (const key of Object.keys(defaults)) {
      (draft as unknown as Record<string, number>)[key] = (normalized as unknown as Record<string, number>)[key];
    }
    const nextTransparent = !!(values && typeof values === 'object' && (values as { transparentBackground?: unknown }).transparentBackground === true);
    draft.transparentBackground = nextTransparent;
    applyTransparent(nextTransparent);
    return normalized;
  }

  function setLines(next: LumiereSongInput['lines'], nextFirst = 0, nextTitle = ''): void {
    if (disposed) return;
    if (next === lines && nextFirst === first && nextTitle === title) return;
    lines = next;
    first = nextFirst;
    title = nextTitle;
    score = compileScore(lines, first, title);
    layer.invalidate();
  }

  function setFont(stack: string): void {
    if (disposed) return;
    const next = String(stack ?? '');
    if (next === fontStack) return;
    fontStack = next;
    setFoliaFontStack(next);
  }

  function update(frame: SandglintEngineFrame): void {
    if (disposed) return;
    const visible = frame.visible !== false;
    root.style.visibility = visible ? '' : 'hidden';
    if (!visible) {
      layer.clear();
      return;
    }
    if (frame.cover !== undefined) cover = frame.cover;
    const ms = Number.isFinite(frame.ms) ? Math.max(0, frame.ms) : 0;
    if (transparent) {
      const width = root.clientWidth || host.clientWidth;
      const height = root.clientHeight || host.clientHeight;
      if (!width || !height) return;
      layer.resize(width, height, window.devicePixelRatio || 1);
      layer.draw({ ms, cues: score, settings: draft, cover, fontStack });
    } else {
      layer.clear();
      stage.update(ms, !!frame.playing, lines, first, title, cover, 0, false);
    }
  }

  return {
    root,
    stageRoot: stage.root,
    layerCanvas: layer.canvas,
    catalog,
    setSettings,
    setLines,
    setFont,
    update,
    failed: () => stage.root.classList.contains('is-failed'),
    currentFontStack: () => lyricFontStack('', '', 'sandglint'),
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        stage.dispose();
      } catch {
        // 清理其余 DOM 不应被舞台释放失败阻断。
      }
      layer.dispose();
      root.remove();
    },
  };
}

export type SandglintEngine = ReturnType<typeof createSandglintEngine>;
