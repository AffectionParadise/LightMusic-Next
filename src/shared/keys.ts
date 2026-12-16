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
export function chord(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>) {
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key
  if (!/^(?:Arrow(Up|Down|Right|Left)|[A-Z0-9]|F(?:[1-9]|1[0-2])|Home|End|PageDown|PageUp)$/.test(key))
    return ''
  return [e.ctrlKey && 'Ctrl', e.metaKey && 'Meta', e.altKey && 'Alt', e.shiftKey && 'Shift', key]
    .filter(Boolean)
    .join('+')
}
export function allowedKey(key: string) {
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
