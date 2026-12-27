// The style dialog has an opaque panel underneath its artwork. When it
// covers the reader's entire ink column, keep layout, cue and word clocks
// alive, but don't rasterize a second copy under that panel.
export function watchReaderCover(dialog: HTMLElement, list: HTMLElement) {
  const shade = dialog.parentElement!
  let disposed = false
  let pending = 0
  function restore() {
    list.removeAttribute('data-covered')
  }
  function sync() {
    if (disposed) return
    cancelAnimationFrame(pending)
    const moving = [shade, dialog].some(node => node.getAnimations().some(a => {
      if (a.playState !== 'running' && !a.pending) return false
      // Track artwork cross-fades inside an opaque panel. They don't
      // uncover the reader, even when a new sidecar mounts mid-blend.
      const effect = a.effect
      return !(effect instanceof KeyframeEffect && effect.getKeyframes().some(key => '--dialog-reveal' in key))
    }))
    if (moving) {
      restore()
      pending = requestAnimationFrame(sync)
      return
    }
    const css = getComputedStyle(dialog)
    const panel = dialog.getBoundingClientRect()
    const lyrics = list.getBoundingClientRect()
    const row = list.querySelector<HTMLElement>('.line:not([data-wait])')
    if (!row || !lyrics.height || !lyrics.width || dialog.closest('[inert]') ||
      css.opacity !== '1' || getComputedStyle(shade).opacity !== '1' ||
      css.visibility !== 'visible' || css.backgroundColor === 'transparent' ||
      css.backgroundColor.includes('/') || css.backgroundColor.startsWith('rgba(')) {
      restore()
      return
    }
    // The text starts inside the stamp gutter and row padding. Exclude
    // rounded corners from the usable width, including large custom radii.
    const inset = getComputedStyle(list)
    const padding = getComputedStyle(row)
    const left = lyrics.left + parseFloat(inset.paddingLeft) + parseFloat(padding.paddingLeft)
    const right = lyrics.right - parseFloat(inset.paddingRight) - parseFloat(padding.paddingRight)
    const radius = Math.max(...[css.borderTopLeftRadius, css.borderTopRightRadius,
      css.borderBottomLeftRadius, css.borderBottomRightRadius].map(parseFloat))
    // At fractional zoom two edges can differ by a single layout unit
    // while occupying the very same device pixel.
    const pixel = (v: number) => Math.round(v * window.devicePixelRatio)
    list.toggleAttribute('data-covered', pixel(panel.top) <= pixel(lyrics.top) && pixel(panel.bottom) >= pixel(lyrics.bottom) &&
      left < right && panel.left + radius <= left && panel.right - radius >= right)
  }
  const observer = new ResizeObserver(sync)
  for (const el of [dialog, list, shade]) observer.observe(el)
  window.addEventListener('resize', sync)
  sync()
  return () => {
    disposed = true
    cancelAnimationFrame(pending)
    observer.disconnect()
    window.removeEventListener('resize', sync)
    restore()
  }
}
