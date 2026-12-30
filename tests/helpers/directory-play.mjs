import assert from 'node:assert/strict'

// 对照封面核对实际可点击区域，排除下方卡片文字。
export async function checkDirectoryPlay(card, inset = 8) {
  const art = card.locator('.tile-art, .music-art, .fav-open img')
  const target = card.locator('.tile-play')
  await card.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const hero = await art.evaluate((el) => getComputedStyle(el).display === 'contents')
  if (hero) await card.locator('button').first().hover()
  else if (await art.evaluate(el => el.matches('.fav-open img'))) {
    // 收藏混排用整行按钮打开详情。仍从真实封面取样，不能强制穿过按钮悬停底图。
    const visit = card.locator('.fav-open > .fav-visit')
    const position = await visit.evaluate(button => {
      const cover = button.parentElement.querySelector('img').getBoundingClientRect()
      const box = button.getBoundingClientRect()
      return { x: cover.left + 7 - box.left, y: cover.top + 7 - box.top }
    })
    await visit.hover({ position })
  } else if (inset === 2) await art.hover({ position: { x: 7, y: 7 } })
  else if (await art.evaluate(el => {
    const list = el.closest('.catalogue-scroll')
    return list && el.getBoundingClientRect().height > list.clientHeight
  })) {
    // 放大后封面可能高于滚动区。自动居中整张封面会把右下角的播放按钮滚到回顶浮层下面。
    const point = await target.evaluate(button => {
      button.scrollIntoView({ block: 'center', behavior: 'instant' })
      const r = button.getBoundingClientRect()
      const x = r.left - 8
      const y = r.top + r.height / 2
      const cover = button.parentElement.querySelector('.tile-art, .music-art')
      return { x, y, visible: cover.contains(document.elementFromPoint(x, y)) }
    })
    assert.ok(point.visible, '播放按钮旁的封面必须能接收指针')
    await card.page().mouse.move(point.x, point.y)
  } else await art.hover()
  await target.evaluate(async (button) => {
    await Promise.allSettled(button.getAnimations().map((anim) => anim.finished))
  })
  const state = await target.evaluate((button) => {
    const card = button.parentElement
    const art = card.querySelector('.tile-art, .music-art, .fav-open img')
    const frame = (
      getComputedStyle(art).display === 'contents' ? card.firstElementChild : art
    ).getBoundingClientRect()
    const r = button.getBoundingClientRect()
    const count = card.querySelector('.play-count')?.getBoundingClientRect()
    return {
      right: Math.round(frame.right - r.right),
      bottom: Math.round(frame.bottom - r.bottom),
      opacity: getComputedStyle(button).opacity,
      hit: button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
      clear: !count || count.right <= r.left || count.bottom <= r.top,
      icon: button.querySelector('[data-icon]')?.dataset.icon
    }
  })
  assert.deepEqual(state, { right: inset, bottom: inset, opacity: '1', hit: true, clear: true, icon: 'playSolid' })
  return target
}
