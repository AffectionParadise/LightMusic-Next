/**
 * 大幅跳转后，浏览器可能已把卡片或歌曲行移进视口，内部按钮仍被 content-visibility 跳过。
 * 仅在跨屏时提前绘制目标行。平常滚动和打开菜单仍由浏览器管理屏外卡片。
 */
export function revealResultsOnJump(list: HTMLDivElement | null) {
  const view = list?.closest<HTMLElement>('.catalogue-scroll')
  if (!list || !view) return
  let previous = view.scrollTop
  let frame = 0
  const revealed: HTMLElement[] = []
  const release = () => {
    cancelAnimationFrame(frame)
    for (const row of revealed) row.style.removeProperty('content-visibility')
    revealed.length = 0
  }
  const onScroll = () => {
    const distance = Math.abs(view.scrollTop - previous)
    previous = view.scrollTop
    if (distance < view.clientHeight || !list.childElementCount) return
    const songs = list.classList.contains('song-results')
    if (!songs && !list.matches('.detail-navigation ~ .tiles')) return
    const selector = songs
      ? '.track-line[data-result-index]:not(.lyric-result)'
      : '.tile[data-result-id]:not(.chart-feature)'
    release()
    const { top, bottom } = view.getBoundingClientRect()
    // 按网格行的实际底边定位，兼容列数变化和分数缩放，避免逐个测量整份名单。
    const rows = list.children
    let start = 0
    let end = rows.length
    while (start < end) {
      const mid = Math.floor((start + end) / 2)
      if (rows[mid].getBoundingClientRect().bottom <= top) start = mid + 1
      else end = mid
    }
    for (let i = start; i < rows.length; i++) {
      const row = rows[i]
      if (row.getBoundingClientRect().top >= bottom) break
      if (row instanceof HTMLElement && row.matches(selector) &&
          row.firstElementChild?.checkVisibility({ contentVisibilityAuto: true }) === false)
        revealed.push(row)
    }
    if (!revealed.length) return
    for (const row of revealed) row.style.contentVisibility = 'visible'
    // 当前帧先绘制按钮，下一帧再交回自动管理。连续跳转和卸载均须清理上一批。
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(release) })
  }
  view.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    view.removeEventListener('scroll', onScroll)
    release()
  }
}
