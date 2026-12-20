import {
  nativeImage,
  nativeTheme,
  powerMonitor,
  systemPreferences,
  type BrowserWindow,
  type NativeImage,
  type ThumbarButton
} from 'electron'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { State } from '../../shared/model'

type Action = 'previous' | 'toggle' | 'next'
type Glyph = 'previous' | 'play' | 'pause' | 'next'
const icons = new Map<string, NativeImage>()
const requireNative = createRequire(import.meta.url)

// Explorer can be dark while apps (and even Electron's system-integrated
// theme flag) are light. Read only the shell preference on theme/lifecycle
// changes, never on playback ticks.
function windowsShell() {
  try {
    const ffi = requireNative('koffi') as typeof import('koffi')
    const read = ffi
      .load('advapi32.dll')
      .func('uint32 __stdcall RegGetValueW(intptr_t, str16, str16, uint32, void *, void *, void *)')
    const message = ffi.load('user32.dll').func('uint32 __stdcall RegisterWindowMessageW(str16)')
    return {
      created: Number(message('TaskbarButtonCreated')),
      dark() {
        const size = Buffer.alloc(4)
        const value = Buffer.alloc(4)
        size.writeUInt32LE(4)
        const result = read(
          -2147483647, // HKEY_CURRENT_USER, sign-extended on x64
          'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize',
          'SystemUsesLightTheme',
          0x10, // RRF_RT_REG_DWORD
          null,
          value,
          size
        )
        if (result === 0 && value.readUInt32LE() <= 1) return value.readUInt32LE() === 0
      }
    }
  } catch {
    return {}
  }
}
let shell: ReturnType<typeof windowsShell> | undefined

function taskbarTheme() {
  try {
    if (nativeTheme.shouldUseHighContrastColors) {
      const rgb = parseInt(systemPreferences.getColor('3d-face').slice(1, 7), 16)
      const lightness = (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114
      return lightness < 128 ? 'dark' : 'light'
    }
    const dark = shell?.dark?.()
    if (dark !== undefined) return dark ? 'dark' : 'light'
  } catch {
    // Keep native controls available if the OS preference can't be read.
  }
  return nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? 'dark' : 'light'
}

// Explorer owns the preview, hover, pressed state and hit testing. Keep the
// three slots in the same order even while there is nothing to play.
export function taskbarPlayback(
  win: BrowserWindow,
  assets: string,
  state: () => State,
  skipped: () => boolean,
  dispatch: (action: Action) => void
) {
  shell ??= windowsShell()
  let theme = taskbarTheme()
  let shown = win.isVisible() || win.isMinimized()
  let locked = false
  let suspended = false
  let generation = 0
  let applied = ''
  let pending = ''
  let retry: ReturnType<typeof setTimeout> | undefined
  let refresh: ReturnType<typeof setTimeout> | undefined

  function available() {
    return shown && !locked && !suspended && !win.isDestroyed() && !skipped()
  }
  function invalidate() {
    clearTimeout(refresh)
    clearTimeout(retry)
    generation++
    applied = pending = ''
  }
  function sync() {
    if (!available()) {
      if (applied || pending) invalidate()
      return
    }
    const s = state()
    const en = s.prefs.language === 'en'
    const queued = s.queue.length > 0
    const playable = queued || !!s.lists[0]?.ids.length
    const playing = s.playing
    const signature = [theme, en, queued, playable, playing].join('/')
    if (signature === applied || signature === pending) return

    clearTimeout(retry)
    applied = ''
    pending = signature
    const owner = generation
    function button(action: Action, glyph: Glyph, tooltip: string, enabled: boolean): ThumbarButton {
      const name = glyph + '-' + theme
      let icon = icons.get(name)
      if (!icon) {
        icon = nativeImage.createFromPath(join(assets, 'taskbar', name + '.png'))
        if (!icon.isEmpty()) icons.set(name, icon)
      }
      return {
        icon,
        tooltip,
        // THBF_ENABLED is zero. A literal 'enabled' can reject all three buttons.
        flags: enabled ? [] : ['disabled'],
        click: () => {
          if (enabled && owner === generation && available()) dispatch(action)
        }
      }
    }
    function register(attempt: number) {
      if (owner !== generation || pending !== signature) return
      if (!available()) return invalidate()
      try {
        const buttons = [
          button('previous', 'previous', en ? 'Previous' : '上一首', queued),
          playing
            ? button('toggle', 'pause', en ? 'Pause' : '暂停', true)
            : button('toggle', 'play', en ? 'Play' : '播放', playable),
          button('next', 'next', en ? 'Next' : '下一首', queued)
        ]
        if (buttons.every((b) => !b.icon.isEmpty()) && win.setThumbarButtons(buttons)) {
          applied = signature
          pending = ''
          return
        }
      } catch {
        // Explorer can be unavailable during unlock or a window switch.
      }
      // A failed attempt is never a committed state. After the bounded burst
      // the next sync or shell event can still repair an unchanged toolbar.
      if (attempt < 4) retry = setTimeout(() => register(attempt + 1), 100 * 3 ** attempt)
      else pending = ''
    }
    register(0)
  }

  function reattach() {
    invalidate()
    if (!available()) return
    theme = taskbarTheme()
    sync()
  }
  function show() {
    shown = true
    reattach()
  }
  function hide() {
    shown = false
    invalidate()
  }
  function lock() {
    if (locked) return
    locked = true
    invalidate()
  }
  function suspend() {
    if (suspended) return
    suspended = true
    invalidate()
  }
  function resume() {
    if (!suspended) return
    suspended = false
    reattach()
  }
  function unlock() {
    // Windows can notify more than one HWND for a single session transition.
    if (!locked) return
    locked = false
    reattach()
  }
  // Defer work out of the native window procedure. Electron also restores
  // cached buttons when Explorer announces a newly created taskbar entry.
  function created() {
    clearTimeout(refresh)
    refresh = setTimeout(reattach, 0)
  }
  function updateColors() {
    if (!available()) return
    theme = taskbarTheme()
    sync()
  }
  function settingChanged() {
    if (!available()) return
    setImmediate(updateColors)
  }
  win.on('show', show)
  win.on('restore', show)
  win.on('hide', hide)
  powerMonitor.on('lock-screen', lock)
  powerMonitor.on('unlock-screen', unlock)
  powerMonitor.on('suspend', suspend)
  powerMonitor.on('resume', resume)
  nativeTheme.on('updated', updateColors)
  if (shell.created) win.hookWindowMessage(shell.created, created)
  win.hookWindowMessage(0x001a, settingChanged) // WM_SETTINGCHANGE
  win.once('closed', () => {
    hide()
    powerMonitor.off('lock-screen', lock)
    powerMonitor.off('unlock-screen', unlock)
    powerMonitor.off('suspend', suspend)
    powerMonitor.off('resume', resume)
    nativeTheme.off('updated', updateColors)
  })
  return sync
}
