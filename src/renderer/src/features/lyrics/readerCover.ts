// 样式弹窗的实色底板完全遮住歌词列时，保留布局、句和词时钟，不重复栅格化被挡内容。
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
      // 封面在不透明面板内交叉淡化，中途挂载新歌词也不会露出阅读器。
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
    // 文字起点计入时间戳栏和行内边距，可用宽度扣除圆角，包括自定义的大圆角。
    const inset = getComputedStyle(list)
    const padding = getComputedStyle(row)
    const left = lyrics.left + parseFloat(inset.paddingLeft) + parseFloat(padding.paddingLeft)
    const right = lyrics.right - parseFloat(inset.paddingRight) - parseFloat(padding.paddingRight)
    const radius = Math.max(...[css.borderTopLeftRadius, css.borderTopRightRadius,
      css.borderBottomLeftRadius, css.borderBottomRightRadius].map(parseFloat))
    // 分数缩放下相差一个布局单位的边缘可能落在同一物理像素。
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
