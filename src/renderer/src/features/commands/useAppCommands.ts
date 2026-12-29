import type { LibraryControls } from '../../ui/listControls'
import { miniPosition } from '../mini/MiniTimeline'
import { useEffect, useMemo, useState, useRef } from 'react'
import { barGroups } from '../../../../shared/playerChoices'
import { active } from '../../../../shared/model'
import { chord, bindings, editingShortcut, blockedShortcut, shortcutOverlayOpen } from '../../../../shared/keys'
import { commandForKey, commandKey, legacyBinding, defaultPaletteKey } from '../../../../shared/commandKeys'
import { api, role } from '../../audio/audio'
import type { VideoControls } from '../video/Video'
import type { useVideoPip } from '../video/PictureWindow'
import type { LibraryRequest } from '../library/Library'
import { playerCommands, type PaletteContext } from './playerCommands'
import type { Shared } from '../../lib/appContract'
import type { Guide } from '../library/useQuickStart'
import type { Toast } from './useCommandFeedback'

type Options = Shared & {
  guide: Guide
  time: number
  total: number
  full: boolean
  picking: boolean
  animated: boolean
  panel: string
  closeTray?: boolean
  videoPip: ReturnType<typeof useVideoPip>
  setBrowse: (browse: boolean) => void
  setShowLyrics: (lyrics: boolean) => void
  expand: (full: boolean) => void
  requestPage: (page: LibraryRequest) => void
  note: (toast: Toast) => void
}

export function useAppCommands({
  s, en, send, set, open, guide, time, total, full, picking, animated, panel, closeTray,
  videoPip, setBrowse, setShowLyrics, expand, requestPage, note
}: Options) {
  const p = s.prefs
  const t = active(s)
  const mac = s.windowing?.platform === 'darwin'
  const paletteKey = commandKey(p, 'palette', mac)
  const paletteShortcut = p.shortcutsOn && paletteKey
  const commandPicks = useRef(new Map<string,number>())
  const [commandInput, seedPalette] = useState('')
  const listControls = useRef<LibraryControls | undefined>(undefined)
  const shortcut = useRef<(id: string) => void>(() => {})
  function launchPalette(input = '') {
    seedPalette(input)
    open('commands')
  }
  const videoControls = useRef<VideoControls>(null)
  const qualityTrigger = useRef<HTMLButtonElement>(null)
  const position = useRef(time)
  useEffect(() => {
    position.current = time
  }, [time])
  const commandContext: PaletteContext = {
    position: () => position.current,
    s,
    en,
    send,
    set,
    open,
    time,
    total,
    liked: guide.liked,
    openQuality: () => {
      if (animated) open('foliaTools')
      requestAnimationFrame(() => qualityTrigger.current?.click())
    },
    videoControls: () => (full ? videoControls.current : null),
    restorePip: videoPip.host ? videoPip.restore : undefined,
    selection: () => (full ? undefined : listControls.current),
    visit(page, query, kind, source) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      setBrowse(false)
      expand(false)
      if (page !== 'back') requestPage({ page, query, kind, source })
    },
    playPage(lyrics) {
      setBrowse(false)
      setShowLyrics(lyrics)
      expand(true)
    }
  }
  function runShortcut(id: string) {
    if (!p.shortcutsOn || panel || closeTray !== undefined || shortcutOverlayOpen()) return
    if (id === 'palette') return launchPalette()
    const row = playerCommands(commandContext, { id: undefined, text: '' }, launchPalette).find(
      (a) => a.id === id
    )
    if (!row) return
    if (row.disabled) note({ kind: 'info', message: row.disabled })
    else row.run()
  }
  useEffect(() => {
    shortcut.current = (id) => {
      if (p.commandKeys[id]?.global) runShortcut(id)
    }
  })
  useEffect(() => {
    if (role === 'main') return api.onCommandShortcut((id) => shortcut.current(id))
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        closeTray !== undefined ||
        panel === 'commands'
      )
        return
      if (document.querySelector('.popup-layer:not([inert]) > .bili-details-backdrop')) return
      if (e.key === 'Escape' && (e.repeat || document.querySelector('dialog:modal'))) return
      const value = chord(e)
      const zoom =
        role === 'main' &&
        (s.windowing?.platform === 'darwin' ? e.metaKey : e.ctrlKey) &&
        !e.altKey &&
        ['+', '=', '-', '0'].includes(e.key) &&
        !(value && p.shortcutsOn && bindings.some((k) => p[k] === value))
      // 桌面设置页自行处理所示缩放快捷键，打开内层选择器时也须屏蔽其他快捷键。
      const zoomSettings = zoom && (panel === 'settings' || panel.startsWith('settings:'))
      if (
        e.key !== 'Escape' &&
        ((panel && !zoomSettings) || blockedShortcut(e, zoomSettings ? 'zoom' : undefined))
      )
        return
      const editing = editingShortcut(e)
      const id = role === 'main' && p.shortcutsOn && !panel && commandForKey(p, value, mac)
      // 搜索栏允许默认命令面板快捷键。自定义按键不能覆盖文本编辑、焦点导航或输入法。
      const fromSearch =
        id === 'palette' &&
        value === defaultPaletteKey(mac) &&
        e.target instanceof HTMLInputElement &&
        e.target.closest('.lookup-field')
      if (id && !legacyBinding(id) && (!editing || fromSearch)) {
        e.preventDefault()
        if (!e.repeat) runShortcut(id)
        return
      }
      if (editing && e.key !== 'Escape') return
      if (e.key === 'Escape') {
        if (document.fullscreenElement && panel) {
          e.preventDefault()
          open('')
          return
        }
        if (document.fullscreenElement || document.querySelector('.comment-panel')) return
        if (role === 'main') send({ type: 'cancelProbe' })
        if (panel) open('')
        else if (role === 'mini') send({ type: 'mini' })
        else if (picking) setBrowse(false)
        else if (s.windowing?.fullscreen) send({ type: 'fullscreen' })
        else if (full) expand(false)
        else if (
          ((guide.active && guide.onPage) || document.querySelector('.qs-inline')) &&
          !document.querySelector('.popup-menu, dialog[open]')
        )
          guide.close()
        // 页面可能仍需用 Esc 退出选择或临时工具栏，播放时钟和页面更新会改变监听器顺序。
        else return
      } else {
        if (zoom) {
          e.preventDefault()
          send({ type: 'uiZoom', direction: e.key === '0' ? 0 : e.key === '-' ? -1 : 1 })
          return
        }
        if (!p.shortcutsOn) return
        const action = value && bindings.find((k) => p[k] === value)
        if (action && e.repeat && !['keyUp', 'keyDown', 'keyForward', 'keyRewind'].includes(action)) {
          e.preventDefault()
          return
        }
        if (action === 'keyFull') {
          if (role === 'main' && !document.fullscreenElement && !document.querySelector('.video')) {
            e.preventDefault()
            if (!e.repeat) send({ type: 'fullscreen' })
          }
          return
        }
        if (action === 'keyPrev' || action === 'keyNext')
          send({ type: action === 'keyPrev' ? 'previous' : 'next' })
        else if (action === 'keyForward' || action === 'keyRewind')
          send({
            type: 'seek',
            session: s.session,
            time:
              (role === 'mini' ? miniPosition(s) : time) +
              (action === 'keyForward' ? 1 : -1) * (t?.video ? p.videoSeek : p.seekStep)
          })
        else if (action === 'keyUp' || action === 'keyDown')
          send({ type: 'volumeStep', direction: action === 'keyUp' ? 1 : -1 })
        else if (action === 'keyMute') set({ mute: !p.mute })
        else if (action === 'keyDesktop') send({ type: 'desktop' })
        else if (action === 'keyMini') send({ type: 'mini' })
        else if (action === 'keyHome') send({ type: 'main' })
        else if (
          action === 'keyToggle' ||
          (e.key === ' ' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
            !(e.target as HTMLElement).closest('button, [role="button"], [role="checkbox"], a[href]'))
        ) {
          if (!e.repeat) send({ type: 'toggle' })
        } else return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel, s, time, total, full, picking, p, closeTray])
  const { tools: barTools, shortcuts } = useMemo(() => barGroups(p.barLayout), [p.barLayout])
  const shortcutRows = useMemo(() => {
    if (!shortcuts.length || role !== 'main' || animated || picking) return []
    const rows = playerCommands(commandContext, { id: undefined, text: '' }, launchPalette)
    return shortcuts.flatMap(({ id, hover }) => {
      const row = rows.find(action => action.id === id)
      return row ? [{ ...row, hover }] : []
    })
  }, [shortcuts, role, s, animated, picking, en, guide.liked, total])
  return {
    paletteKey, paletteShortcut, commandPicks, commandInput, listControls, videoControls,
    qualityTrigger, commandContext, launchPalette, barTools, shortcutRows
  }
}
