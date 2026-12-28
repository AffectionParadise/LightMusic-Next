import { usesCatalogPages } from '../../core/queueTransfer'
import type { State } from '../../shared/model'

// Chromium 按源共享页面缩放。用非持久会话让各辅助界面保持自身原生尺寸，即使渲染网址相同。
export const displayPartition = 'lightmusic-displays'

// 仅应用于播放器自有窗口。外部登录页沿用浏览器行为，文件和权限选择器仍由系统管理。
export const playerUI = { disableDialogs: true, spellcheck: false } as const

// 仅主渲染端处理曲目变化。初始目录分页解码分配密集，保留 V8 默认吞吐策略。启动时确定此项，
// 导入期间不得重建窗口。
export function playbackRendererOptions(
  playback: Pick<State, 'queue' | 'lists' | 'tracks'> | undefined,
  command: Pick<Electron.CommandLine, 'hasSwitch'>,
  runtime = {
    platform: String(process.platform),
    arch: String(process.arch),
    v8: process.versions.v8,
    disabled: process.env.LIGHTMUSIC_RENDERER_MEMORY_SAVER === '0'
  }
): Electron.WebPreferences {
  if (!playback || runtime.platform !== 'win32' || runtime.arch !== 'x64' ||
      !runtime.v8.startsWith('15.6.') || runtime.disabled || command.hasSwitch('js-flags') ||
      usesCatalogPages(playback)) return {}
  return { additionalArguments: ['--js-flags=--memory-saver-mode --max-semi-space-size=2'] }
}
