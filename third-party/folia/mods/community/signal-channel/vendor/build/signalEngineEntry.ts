/**
 * 失真频道 Signal 独立引擎入口（Folium 移植）。
 *
 * 画面全部由 Zilux2 的 createSignalWorld（Three.js 舞台、GLTF 电视塔、Bloom/光学后处理）与
 * signalScore（歌词分镜）绘制；这里只管理 canvas、尺寸、字体、透明背景开关和逐帧输入。
 * 资源由 signalAssets 以 data URL 内嵌，运行时不再请求相对路径。
 * Folia 主题的 wordColors 随每帧输入传进来：变化时重建分镜，把关键词颜色挂到实际绘制的字形上。
 */
import { createSignalWorld } from './ui/signalWorld.js';
import { signalScore, type SignalFrame } from './ui/signalScore';
import { signalDefaults, type SignalOptions } from './ui/signalSettings';
import type { KeywordColorEntry } from './ui/signalKeywords';
import { setFoliaFontStack } from './ui/lyricFont';
import type { LumiereSongInput } from './ui/lyricStage';
import type { CoverColors } from './ui/coverColors';
import { signalAssets } from './signalAssets.js';

export const catalog = { defaults: signalDefaults };

export interface SignalEngineOptions {
  transparentBackground?: boolean;
  onContextLost?: (error: Error) => void;
}

export interface SignalDrawInput {
  song: LumiereSongInput;
  /** 已由模组 settings.mjs 的 optionsOf 钳好范围与优先级的 SignalOptions。 */
  options: SignalOptions;
  /** Folia 歌词时钟，毫秒。 */
  positionMs: number;
  /** 0..1 音频能量（Folia ctx.audio.getPower() 的平滑值）。 */
  energy: number;
  cover?: CoverColors | null;
  reduced?: boolean;
  transparent?: boolean;
  /** Folia 当前主题的 wordColors（[{ word, color }]）；与 Folia 关键词着色同一套匹配规则。 */
  wordColors?: ReadonlyArray<KeywordColorEntry>;
}

/** 关键词颜色的缓存键：词与色都参与，主题/词表变化才会重建分镜。 */
const wordColorsKeyOf = (colors: ReadonlyArray<KeywordColorEntry> | undefined) => JSON.stringify(
  (Array.isArray(colors) ? colors : []).map((entry) => [String(entry?.word ?? ''), String(entry?.color ?? '')]),
);

export async function createSignalEngine(host: HTMLElement, engineOptions: SignalEngineOptions = {}) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
  host.appendChild(canvas);
  const controller = new AbortController();
  const onLost = (event: Event) => {
    event.preventDefault();
    engineOptions.onContextLost?.(new Error('WebGL context lost'));
  };
  canvas.addEventListener('webglcontextlost', onLost);

  let world: Awaited<ReturnType<typeof createSignalWorld>>;
  try {
    world = await createSignalWorld(host, canvas, controller.signal, signalAssets);
  } catch (error) {
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.remove();
    throw error;
  }

  let disposed = false;
  // null = 还没收到宿主的字体栈；'' = 宿主明确给过空栈（回退到引擎默认字族），二者要能区分并都能触发重建。
  let font: string | null = null;
  let transparent = Boolean(engineOptions.transparentBackground);
  world.setTransparent?.(transparent);
  let score: ReturnType<typeof signalScore> | null = null;
  let lastSong: LumiereSongInput | null = null;
  let lastOptions: SignalOptions | null = null;
  let lastReduced = false;
  let lastWordColorsKey = '';
  let scoreBuilds = 0;

  return {
    canvas,
    /** 宿主的 onResize 通知：按宿主容器当前尺寸重建渲染缓冲。 */
    resize() {
      if (disposed) return;
      world.resize();
    },
    /** 字体栈由宿主通过 Folia 主题解析后传入；换字体后下一帧会重建 signalScore 的分镜。空串是合法值（回退默认）。 */
    setFont(stack: string) {
      const next = typeof stack === 'string' ? stack : '';
      if (disposed || next === font) return;
      font = next;
      setFoliaFontStack(next);
      score = null;
    },
    /** 立即切换透明背景（不重建场景）；传 false 恢复完整舞台。 */
    setTransparent(next: boolean) {
      const value = Boolean(next);
      if (disposed || value === transparent) return;
      transparent = value;
      world.setTransparent?.(value);
    },
    /** 画一帧。positionMs 来自 Folia 的歌词时钟；不传透明/减少动态时沿用上次的值。 */
    draw(input: SignalDrawInput) {
      if (disposed) return;
      if (input.transparent !== undefined) {
        const value = Boolean(input.transparent);
        if (value !== transparent) {
          transparent = value;
          world.setTransparent?.(value);
        }
      }
      const reduced = Boolean(input.reduced);
      const wordColors = Array.isArray(input.wordColors) ? input.wordColors : [];
      const wordColorsKey = wordColorsKeyOf(wordColors);
      if (
        score === null ||
        input.song !== lastSong ||
        input.options !== lastOptions ||
        reduced !== lastReduced ||
        wordColorsKey !== lastWordColorsKey
      ) {
        score = signalScore(input.song, input.options, reduced, wordColors);
        lastSong = input.song;
        lastOptions = input.options;
        lastReduced = reduced;
        lastWordColorsKey = wordColorsKey;
        scoreBuilds += 1;
      }
      world.draw(score(input.positionMs, input.energy, input.cover ?? null) as SignalFrame);
    },
    /** 暂停/静止时，镜头回弹、配色过渡或模式切换尚未稳定就需要继续画帧。 */
    needsFrame() {
      return !disposed && world.needsFrame();
    },
    /** 透明开关、字体、关键词着色与画布状态，供设置预览与自动化测试读取。 */
    state() {
      return {
        disposed,
        transparent,
        font,
        canvasWidth: canvas.width,
        canvasHeight: canvas.height,
        wordColorsKey: lastWordColorsKey,
        keywordCues: score?.keywordCues ?? 0,
        scoreBuilds,
        ...(world.viewState?.() ?? {}),
      };
    },
    invalidate() {
      if (disposed) return;
      score = null;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      controller.abort();
      canvas.removeEventListener('webglcontextlost', onLost);
      world.dispose();
      canvas.remove();
    },
  };
}

export type SignalEngine = Awaited<ReturnType<typeof createSignalEngine>>;
