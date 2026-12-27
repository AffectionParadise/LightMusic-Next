export const shortcuts = {
  keyToggle: 'Ctrl+F5',
  keyPrev: 'Ctrl+ArrowLeft',
  keyNext: 'Ctrl+ArrowRight',
  keyRewind: 'Ctrl+Alt+ArrowLeft',
  keyForward: 'Ctrl+Alt+ArrowRight',
  keyFull: 'F11',
  keyUp: 'Ctrl+ArrowUp',
  keyDown: 'Ctrl+ArrowDown',
  keyMute: 'Ctrl+M',
  keyDesktop: 'Ctrl+L',
  keyMini: 'Ctrl+Shift+M',
  keyHome: 'Ctrl+Shift+H'
}
export type Binding = keyof typeof shortcuts
export const bindings = Object.keys(shortcuts) as Binding[]
export function chord(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'> & { code?: string }
) {
  // Option-modified letters, shifted digits and non-Latin layouts can report
  // a symbol instead of the accelerator's letter or digit.
  if ((e.key === ' ' || e.code === 'Space') && e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey)
    return 'Alt+Space'
  const typed = e.key.length === 1 ? e.key.toUpperCase() : e.key
  const key = /^[A-Z0-9]$/.test(typed)
    ? typed
    : /^(Key[A-Z]|Digit[0-9])$/.test(e.code ?? '')
      ? e.code!.slice(-1)
      : typed
  if (!/^(?:Arrow(Up|Down|Right|Left)|[A-Z0-9]|F(?:[1-9]|1[0-2])|Home|End|PageDown|PageUp)$/.test(key))
    return ''
  return [e.ctrlKey && 'Ctrl', e.metaKey && 'Meta', e.altKey && 'Alt', e.shiftKey && 'Shift', key]
    .filter(Boolean)
    .join('+')
}
// Chromium may send VK_PROCESSKEY on the first or last IME keystroke
// before/after the DOM composition session.
export function compositionKey(e: KeyboardEvent) {
  return e.isComposing || e.keyCode === 229
}

export function editingShortcut(e: KeyboardEvent) {
  return e
    .composedPath()
    .some(
      (node) =>
        node instanceof HTMLElement &&
        (node.isContentEditable ||
          node.matches(
            'input, select, textarea, [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"], [role="slider"], [role="listbox"]'
          ))
    )
}

// Exiting overlays remain mounted for the fade. Their inert ancestor has
// already returned focus, so only an interactive layer can own the keyboard.
type ShortcutOwner = 'recordings' | 'zoom'
export function shortcutOverlayOpen(owner?: ShortcutOwner) {
  const overlay = ':is(dialog[open], .popup-menu, .backdrop, .comment-panel, select:open):not([inert], [inert] *)'
  if (owner === 'zoom') {
    return !!document.querySelector(overlay + ':not(.settings:has(.pref-page[data-page="desktop"]))')
  }
  // The recorder shortcuts also switch/close the monitor and open it from
  // its settings page. Other dialogs and native pickers still own their keys.
  return !!document.querySelector(
    owner === 'recordings'
      ? overlay + ':not(.dev-overlay, .settings:has(.pref-page[data-page="developer"]))'
      : overlay
  )
}

export function blockedShortcut(e: KeyboardEvent, owner?: ShortcutOwner) {
  return (
    e.defaultPrevented ||
    compositionKey(e) ||
    e.key === 'Dead' ||
    e.getModifierState('AltGraph') ||
    shortcutOverlayOpen(owner)
  )
}

export function allowedKey(key: string) {
  if (key === 'Alt+Space') return true
  return (
    /^(?:Ctrl\+)?(?:Meta\+)?(?:Alt\+)?(?:Shift\+)?(?:Arrow(Up|Down|Right|Left)|[A-Z0-9]|F(?:[1-9]|1[0-2])|Home|End|PageDown|PageUp)$/.test(
      key
    ) && !['Ctrl+A', 'Ctrl+F', 'Alt+F4', 'Ctrl+R', 'Ctrl+W'].includes(key)
  )
}
export function validProxy(value: string) {
  if (!value) return true
  try {
    const u = new URL(value)
    return (
      /^https?:$/.test(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.hash &&
      !u.search &&
      u.pathname === '/' &&
      !!u.hostname &&
      value.length <= 200
    )
  } catch {
    return false
  }
}
