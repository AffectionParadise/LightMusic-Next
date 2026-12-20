import { parseHintRegions, visibleRegions } from '../../../../shared/hintRegions'

// Folia documents are sandboxed. Translate the host's visible regions
// into frame-local coordinates over the existing private message port.
export function watchFrameRegions(frame: HTMLIFrameElement, port: MessagePort) {
  let previous = ''
  const send = () => {
    if (!frame.isConnected) return
    const host = parseHintRegions(document.documentElement.dataset.hintRegions)
    const regions = host?.length
      ? visibleRegions(
          frame.getBoundingClientRect(),
          host.map(([l, t, r, b]) => ({
            x: l * innerWidth,
            y: t * innerHeight,
            width: (r - l) * innerWidth,
            height: (b - t) * innerHeight
          }))
        )
      : host
    const value = regions ? JSON.stringify(regions) : ''
    if (previous === value) return
    previous = value
    port.postMessage({ hintRegions: value })
  }
  const move = new MutationObserver(send)
  move.observe(document.documentElement, { attributes: true, attributeFilter: ['data-hint-regions'] })
  const resize = new ResizeObserver(send)
  resize.observe(frame)
  window.addEventListener('resize', send)
  send()
  return () => {
    window.removeEventListener('resize', send)
    move.disconnect()
    resize.disconnect()
  }
}
