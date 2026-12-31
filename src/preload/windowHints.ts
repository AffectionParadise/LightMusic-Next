import type { IpcRenderer } from 'electron'

export function installWindowHints(ipcRenderer: Pick<IpcRenderer, 'on' | 'send'>) {
  // WebView 可独立于 BrowserWindow 失焦，仅清除真实指针反馈，保留键盘导航和选区。
  function exitHover(event: Event) {
    if (event.isTrusted && document.documentElement?.matches(':hover:not([data-list-keys])'))
      ipcRenderer.send('hover-exit')
  }
  window.addEventListener('blur', exitHover)
  window.addEventListener('pointercancel', exitHover, true)
  document.addEventListener('visibilitychange', (event) => {
    if (document.hidden) exitHover(event)
  })
  ipcRenderer.on('hint-regions', (_, value: string) => {
    document.documentElement?.setAttribute('data-hint-regions', value)
  })
}
