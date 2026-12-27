import { usesCatalogPages } from '../../core/queueTransfer'
import type { State } from '../../shared/model'

// Chromium shares page zoom by origin. A nonpersistent session keeps every
// auxiliary surface at its own native size, even with the same renderer URL.
export const displayPartition = 'lightmusic-displays'

// Apply only to the player's own windows. External sign-in pages keep their
// browser behavior. File and permission pickers remain owned by the OS.
export const playerUI = { disableDialogs: true, spellcheck: false } as const

// Only the main renderer handles track changes. Keep V8's throughput defaults
// when the initial catalog is paged: decoding it is allocation-intensive.
// This is a launch decision. Never recreate a window during an import.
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
