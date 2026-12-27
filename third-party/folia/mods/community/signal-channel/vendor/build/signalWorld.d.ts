import type { SignalFrame } from './signalScore';

/** 模组内嵌的静态资源（data URL）；不传时 createSignalWorld 退回 Zilux2 原来的相对地址。 */
export interface SignalWorldAssets {
  stageUrl: string;
  textures: Record<string, string>;
}

export interface SignalWorld {
  resize(): void;
  draw(frame: SignalFrame): void;
  needsFrame(): boolean;
  dispose(): void;
  /** Folia 透明背景：只保留主歌词电视与亮边，隐藏其余舞台实体；可即时切换。 */
  setTransparent(next: boolean): void;
  viewState(): Record<string, unknown> & { transparent?: boolean };
}

export function createSignalWorld(
  main: HTMLElement,
  output: HTMLCanvasElement,
  signal: AbortSignal,
  assets?: SignalWorldAssets | null,
): Promise<SignalWorld>;
