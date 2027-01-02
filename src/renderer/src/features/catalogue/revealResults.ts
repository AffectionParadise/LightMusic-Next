/**
 * 大幅跳转后，浏览器可能已把卡片或歌曲行移进视口，内部按钮仍被 content-visibility 跳过。
 * 跨屏时立即检查目标行，合并滚动结束后再确认可见行。屏外卡片仍由浏览器管理。
 */
export function revealResultsOnJump(list: HTMLDivElement | null) {
  const view = list?.closest<HTMLElement>('.catalogue-scroll')
  if (!list || !view) return
  let previous = view.scrollTop
  let frame = 0
  let settle = 0
  const revealed: HTMLElement[] = []
  const release = () => {
    cancelAnimationFrame(frame)
    for (const row of revealed) row.style.removeProperty('content-visibility')
    revealed.length = 0
  }
  const reveal = () => {
    if (!list.childElementCount) return
    const songs = list.classList.contains('song-results')
    if (!songs && !list.matches('.detail-navigation ~ .tiles')) return
    const selector = songs
      ? '.track-line[data-result-index]:not(.lyric-result)'
      : '.tile[data-result-id]:not(.chart-feature)'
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
    const active = revealed.length
    for (let i = start; i < rows.length; i++) {
      const row = rows[i]
      if (row.getBoundingClientRect().top >= bottom) break
      if (row instanceof HTMLElement && row.matches(selector) &&
          row.firstElementChild?.checkVisibility({ contentVisibilityAuto: true }) === false)
        revealed.push(row)
    }
    if (revealed.length === active) return
    cancelAnimationFrame(frame)
    for (let i = active; i < revealed.length; i++) revealed[i].style.contentVisibility = 'visible'
    // 当前帧先绘制按钮，下一帧再交回自动管理。连续跳转和卸载均须清理上一批。
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(release) })
  }
  const onScroll = () => {
    const distance = Math.abs(view.scrollTop - previous)
    previous = view.scrollTop
    if (distance >= view.clientHeight) {
      release()
      reveal()
    }
    clearTimeout(settle)
  }
  const onScrollEnd = () => {
    // 同帧内往返可能合并为短距离滚动，浏览器在本帧布局完成后才跳过绘制。
    // 只在滚动停止后复查，避免每个滚轮事件都测量网格。
    clearTimeout(settle)
    settle = window.setTimeout(reveal, 0)
  }
  view.addEventListener('scroll', onScroll, { passive: true })
  view.addEventListener('scrollend', onScrollEnd)
  return () => {
    view.removeEventListener('scroll', onScroll)
    view.removeEventListener('scrollend', onScrollEnd)
    clearTimeout(settle)
    release()
  }
}
