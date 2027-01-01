/**
 * 大幅跳转后，浏览器可能已把卡片外框移进视口，内部按钮仍被 content-visibility 跳过。
 * 仅在跨屏时提前绘制目标行。平常滚动和打开菜单仍由浏览器管理屏外卡片。
 */
export function revealTilesOnJump(grid: HTMLDivElement | null) {
  const view = grid?.closest<HTMLElement>('.catalogue-scroll')
  if (!grid || !view) return
  let previous = view.scrollTop
  let frame = 0
  const revealed: HTMLElement[] = []
  const release = () => {
    cancelAnimationFrame(frame)
    for (const tile of revealed) tile.style.removeProperty('content-visibility')
    revealed.length = 0
  }
  const onScroll = () => {
    const distance = Math.abs(view.scrollTop - previous)
    previous = view.scrollTop
    if (distance < view.clientHeight || !grid.matches('.detail-navigation ~ .tiles')) return
    release()
    const { top, bottom } = view.getBoundingClientRect()
    // 按网格行的实际底边定位，兼容列数变化和分数缩放，避免逐个测量整份名单。
    const cards = grid.children
    let start = 0
    let end = cards.length
    while (start < end) {
      const mid = Math.floor((start + end) / 2)
      if (cards[mid].getBoundingClientRect().bottom <= top) start = mid + 1
      else end = mid
    }
    for (let i = start; i < cards.length; i++) {
      const tile = cards[i]
      if (tile.getBoundingClientRect().top >= bottom) break
      if (tile instanceof HTMLElement && tile.matches('.tile[data-result-id]:not(.chart-feature)') &&
          tile.firstElementChild?.checkVisibility({ contentVisibilityAuto: true }) === false)
        revealed.push(tile)
    }
    if (!revealed.length) return
    for (const tile of revealed) tile.style.contentVisibility = 'visible'
    // 当前帧先绘制按钮，下一帧再交回自动管理。连续跳转和卸载均须清理上一批。
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(release) })
  }
  view.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    view.removeEventListener('scroll', onScroll)
    release()
  }
}
