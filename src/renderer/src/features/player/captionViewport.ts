// 普通字幕让点击穿透到视频。仅长字幕接管滚动和方向键，换句时回到首行或首列。
export function watchCaption(cue: HTMLDivElement | null) {
  if (!cue) return
  const size = new ResizeObserver(() => {
    if (cue.scrollHeight > cue.clientHeight + 1 ||
        (cue.classList.contains('cue-plane') && cue.scrollWidth > cue.clientWidth + 1))
      cue.tabIndex = 0
    else cue.removeAttribute('tabindex')
  })
  const update = () => {
    size.disconnect()
    cue.scrollTo(0, 0)
    size.observe(cue)
    for (const row of cue.children) size.observe(row)
  }
  const changes = new MutationObserver(update)
  changes.observe(cue, { childList: true, characterData: true, subtree: true })
  update()
  return () => {
    changes.disconnect()
    size.disconnect()
  }
}
