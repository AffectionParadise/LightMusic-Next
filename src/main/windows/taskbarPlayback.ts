import {
  nativeImage,
  nativeTheme,
  systemPreferences,
  type BrowserWindow,
  type NativeImage,
  type ThumbarButton
} from 'electron'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { State } from '../../shared/model'
import { desktopPaused, watchDesktopPower } from './windowRecovery'

type Action = 'previous' | 'toggle' | 'next'
type Glyph = 'previous' | 'play' | 'pause' | 'next'
type ShellPreference = 'SystemUsesLightTheme' | 'ColorPrevalence'
const icons = new Map<string, NativeImage>()
const requireNative = createRequire(import.meta.url)

// 资源管理器可能为深色而应用及 Electron 的系统主题标志为浅色。仅主题或生命周期变化时读取外壳偏好，
// 不随播放计时读取。
function windowsShell() {
  try {
    const ffi = requireNative('koffi') as typeof import('koffi')
    const read = ffi
      .load('advapi32.dll')
      .func('uint32 __stdcall RegGetValueW(intptr_t, str16, str16, uint32, void *, void *, void *)')
    const message = ffi.load('user32.dll').func('uint32 __stdcall RegisterWindowMessageW(str16)')
    return {
      created: Number(message('TaskbarButtonCreated')),
      preference(name: ShellPreference) {
        const size = Buffer.alloc(4)
        const value = Buffer.alloc(4)
        size.writeUInt32LE(4)
        const result = read(
          -2147483647, // 当前用户注册表根键 HKEY_CURRENT_USER，在 x64 下做符号扩展。
          'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize',
          name,
          0x10, // 仅接收注册表双字值（RRF_RT_REG_DWORD）。
          null,
          value,
          size
        )
        if (result === 0 && value.readUInt32LE() <= 1) return value.readUInt32LE() === 1
      }
    }
  } catch {
    return {}
  }
}
let shell: ReturnType<typeof windowsShell> | undefined

export function taskbarTheme(read?: (name: ShellPreference) => boolean | undefined) {
  try {
    if (nativeTheme.shouldUseHighContrastColors) {
      const rgb = parseInt(systemPreferences.getColor('3d-face').slice(1, 7), 16)
      const lightness = (rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114
      return lightness < 128 ? 'dark' : 'light'
    }
    // 切到浅色时，若任务栏仍启用强调色，资源管理器的缩略图仍使用深色底板。
    const light = read?.('SystemUsesLightTheme')
    if (light === false || read?.('ColorPrevalence')) return 'dark'
    if (light) return 'light'
  } catch {
    // 无法读取系统偏好时保留原生控件。
  }
  return nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? 'dark' : 'light'
}

// 预览、悬停、按压和命中检测由资源管理器负责。即使暂无可播内容，三个位置也保持原顺序。
export function taskbarPlayback(
  win: BrowserWindow,
  assets: string,
  state: () => State,
  skipped: () => boolean,
  dispatch: (action: Action) => void
) {
  shell ??= windowsShell()
  let theme: ReturnType<typeof taskbarTheme> | undefined
  let shown = win.isVisible() || win.isMinimized()
  // 主窗口和迷你播放器共用桌面状态，锁屏后才创建的实例也要等到桌面可用。
  let paused = desktopPaused()
  let generation = 0
  let applied = ''
  let pending = ''
  let retry: ReturnType<typeof setTimeout> | undefined
  let refresh: ReturnType<typeof setTimeout> | undefined

  function available() {
    return shown && !paused && !desktopPaused() && !win.isDestroyed() && !skipped()
  }
  function invalidate() {
    clearTimeout(refresh)
    clearTimeout(retry)
    generation++
    applied = pending = ''
    theme = undefined
  }
  function sync() {
    if (!available()) {
      if (theme !== undefined || applied || pending) invalidate()
      return
    }
    // 隐藏任务栏入口时可能错过系统配色变化。恢复后的首次注册重读一次，播放时钟沿用缓存。
    theme ??= taskbarTheme(shell?.preference)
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
    // 更新被外壳拒绝时旧按钮可能仍可点击，申请新一组按钮时即作废旧回调。
    const owner = ++generation
    const current = () => owner === generation && pending === signature
    // 同一组按钮的重试共用签名，只有注册成功的那一次可以派发命令。
    let activeAttempt = -1
    function button(attempt: number, action: Action, glyph: Glyph, tooltip: string, enabled: boolean): ThumbarButton {
      const name = glyph + '-' + theme
      let icon = icons.get(name)
      if (!icon) {
        icon = nativeImage.createFromPath(join(assets, 'taskbar', name + '.png'))
        if (!icon.isEmpty()) icons.set(name, icon)
      }
      return {
        icon,
        tooltip,
        // Windows 负责原有的圆角矩形和悬停反馈。启用是默认状态，空队列只改变可用性。
        flags: enabled ? [] : ['disabled'],
        click: () => {
          if (enabled && activeAttempt === attempt && owner === generation && available()) dispatch(action)
        }
      }
    }
    function register(attempt: number) {
      if (!current()) return
      if (!available()) return invalidate()
      let accepted = false
      try {
        const buttons = [
          button(attempt, 'previous', 'previous', en ? 'Previous' : '上一首', queued),
          playing
            ? button(attempt, 'toggle', 'pause', en ? 'Pause' : '暂停', true)
            : button(attempt, 'toggle', 'play', en ? 'Play' : '播放', playable),
          button(attempt, 'next', 'next', en ? 'Next' : '下一首', queued)
        ]
        accepted = buttons.every((b) => !b.icon.isEmpty()) && win.setThumbarButtons(buttons)
      } catch {
        // 解锁或切换窗口期间资源管理器可能不可用。
      }
      // 原生注册期间可能同步收到挂起或关窗通知，旧调用不能覆盖新状态或补回重试。
      if (!current()) return
      if (!available()) return invalidate()
      if (accepted) {
        activeAttempt = attempt
        applied = signature
        pending = ''
        return
      }
      // 失败尝试不能视作已提交。有限次数的密集重试结束后，下次同步或系统事件仍可修复未变化的工具栏。
      if (attempt < 4) retry = setTimeout(() => register(attempt + 1), 100 * 3 ** attempt)
      else pending = ''
    }
    register(0)
  }

  function reattach() {
    invalidate()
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
  // 将处理延后到原生窗口过程外。资源管理器通知新建任务栏条目时，Electron 也会恢复缓存按钮。
  function created() {
    clearTimeout(refresh)
    refresh = setTimeout(reattach, 0)
  }
  function updateColors() {
    theme = undefined
    sync()
  }
  function settingChanged() {
    if (!available()) return
    setImmediate(updateColors)
  }
  win.on('show', show)
  win.on('restore', show)
  win.on('hide', hide)
  const stopPower = watchDesktopPower({
    pause() {
      paused = true
      invalidate()
    },
    resume() {
      // 同一次恢复可能收到多个窗口的通知。只在锁屏和睡眠都解除后补一次注册。
      if (!paused) return
      paused = false
      sync()
    }
  })
  nativeTheme.on('updated', updateColors)
  if (shell.created) win.hookWindowMessage(shell.created, created)
  win.hookWindowMessage(0x001a, settingChanged) // 系统设置变更消息（WM_SETTINGCHANGE）。
  win.once('closed', () => {
    hide()
    stopPower()
    nativeTheme.off('updated', updateColors)
  })
  return sync
}
