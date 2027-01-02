const byId = id => document.getElementById(id)
const one = selector => document.querySelector(selector)
const lineControls = 'input, button, select'
const available = el => el && !el.disabled && !el.closest('[inert]') && el.offsetWidth

// 引擎会重建整张行表，记录行号、控件种类和分镜序号。焦点已交给别处时不再恢复。
function pointAt(el) {
  const row = el?.closest('#lineList .ln')
  if (!row) return
  const index = Array.prototype.indexOf.call(row.parentElement.children, row)
  const part = el.closest('.cut-pair')?.dataset.shot
  const kind = ['pv-row-toggle', 'time', 'ncut', 'lay', 'cut-lay', 'cut-time', 'edit', 'tapfrom', 'rng', 'dice', 'lock']
    .find(key => el.classList.contains(key)) || 'edit'
  return () => {
    const next = byId('lineList').children[index]
    if (!next) return
    const target = next.querySelector((part ? '[data-shot="' + part + '"] ' : '') + '.' + kind)
    return available(target) ? target : [...next.querySelectorAll('.pv-row-toggle, .ncut, .edit')].find(available)
  }
}

function lineEditing(engine) {
  const list = byId('lineList')
  // 快捷键不会触发鼠标点击时的失焦。先提交歌词或时间，再让引擎生成文件和草稿。
  engine.commitLine = () => {
    const input = list.querySelector('input:focus')
    if (!input) return
    const current = pointAt(input)
    input.blur()
    if (document.activeElement === document.body) current?.()?.focus({ preventScroll: true })
  }
  engine.beforeLines = () => {
    const current = pointAt(document.activeElement)
    if (!current) return
    const col = list.closest('.col-left')
    const top = col.scrollTop
    return () => {
      if (document.activeElement !== document.body) return
      const target = current()
      target?.focus({ preventScroll: true })
      col.scrollTop = top
      target?.scrollIntoView({ block: 'nearest' })
    }
  }
  // 数字框的 change 会在 Tab 交接过程中销毁原节点。先记住相邻项，提交后只推进一次。
  list.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || event.isComposing || !event.target.matches('input')) return
    const step = event.shiftKey ? -1 : 1
    const sibling = event.shiftKey ? 'previousElementSibling' : 'nextElementSibling'
    let next
    for (let row = event.target.closest('.ln'); row && !next; row = row[sibling]) {
      const items = [...row.querySelectorAll(lineControls)]
      const at = items.indexOf(event.target)
      const start = at >= 0 ? at + step : event.shiftKey ? items.length - 1 : 0
      for (let i = start; i >= 0 && i < items.length; i += step) {
        if (!available(items[i])) continue
        next = pointAt(items[i])
        break
      }
    }
    if (!next) return
    event.preventDefault()
    event.target.blur()
    if (document.activeElement === document.body) next()?.focus()
  })
}

function tour(engine) {
  let saved
  engine.beginGuide = () => {
    saved = {
      mode: engine.ui.mode, menu: byId('app').classList.contains('menu-open'),
      sections: [...document.querySelectorAll('.sec')].map(el => [el, el.classList.contains('fold')]),
      y: window.scrollY, columns: [...document.querySelectorAll('.col-left,.col-right')].map(el => [el, el.scrollTop])
    }
  }
  engine.endGuide = setMode => {
    if (!saved) return
    const { mode, menu, y, columns, sections } = saved
    saved = null
    if (mode !== engine.ui.mode) setMode(mode)
    for (const [el, folded] of sections) el.classList.toggle('fold', folded)
    if (menu && !byId('app').classList.contains('menu-open')) byId('btnMenu').click()
    queueMicrotask(() => {
      if (!byId('tour').hidden) return
      window.scrollTo(0, y)
      for (const [el, top] of columns) el.scrollTop = top
      byId('btnTour').focus({ preventScroll: true })
    })
  }
  // 高度不足时将说明停在另一侧，保留目标在当前视口内的可见区域。
  engine.alignGuide = (spot, bubble, target) => {
    if (!target || byId('tour').hidden) return
    // 切换步骤时浏览器可能仍在过渡，当前画面位置不能代替上游刚计算出的停靠终点。
    const height = bubble.offsetHeight
    const plannedTop = parseFloat(bubble.style.top)
    let r = target.getBoundingClientRect()
    if (plannedTop + height + 4 <= r.top || plannedTop >= r.bottom + 4) return
    const below = r.top + r.height / 2 <= innerHeight / 2
    const y = below ? innerHeight - 6 - height : 6
    const start = below ? 4 : y + height + 6
    const end = below ? y - 6 : innerHeight - 4
    // 大缩放下上游先把目标滚到视口中央，可能只露出半个按钮。让小目标完整落在说明之外。
    if (r.height + 8 <= end - start && (r.top < start + 4 || r.bottom > end - 4)) {
      window.scrollBy({ top: (r.top + r.bottom - start - end) / 2, behavior: 'instant' })
      r = target.getBoundingClientRect()
    }
    const top = Math.max(start, r.top - 4)
    const bottom = Math.min(end, r.bottom + 4)
    bubble.style.top = y + 'px'
    spot.style.top = top + 'px'
    spot.style.height = Math.max(0, bottom - top) + 'px'
  }
}

export function setupInteraction(engine, t) {
  lineEditing(engine)
  tour(engine)
  engine.tapEmpty = () => {
    const input = byId('lyrics')
    if (input.closest('.fold')) input.closest('.sec').querySelector('h2').click()
    input.focus()
    engine.uiApi.toast(t('先输入歌词再同步', 'Enter lyrics before syncing'))
  }
  engine.focusCut = () => {
    const pick = byId('cutPick')
    const target = pick.querySelector('.tcard.is-on, .tcard[aria-pressed=true]') || pick.querySelector('.tcard')
    target?.focus()
  }
  // 同组卡片的名称和徽标来自固定注册表。预览每帧读取工程，事件回调读取当前镜头编号。
  // 只有换组或改变画幅需要重建画布。跟随播放时不夺走面板之外的焦点。
  engine.reuseShot = (grid, group, aspect, key, forced) => {
    const format = aspect || '16:9'
    if (!grid.firstChild || grid.dataset.group !== group || grid.dataset.aspect !== format) {
      grid.dataset.group = group
      grid.dataset.aspect = format
      return false
    }
    const previous = grid.querySelector('.tcard.is-on')
    // 装饰和转场的「无」是手动选择。自动编排本次没有效果时不能误标为手动关闭。
    const chosen = forced === 'none' && (group === 'decor' || group === 'trans')
      ? grid.firstElementChild : grid.querySelector('canvas[data-k="' + CSS.escape(key) + '"]')?.parentElement
    if (previous !== chosen) {
      previous?.classList.remove('is-on')
      chosen?.classList.add('is-on')
      if (grid.contains(document.activeElement)) engine.focusCut()
    }
    return true
  }
  engine.closeShot = (close, update) => {
    const group = one('#cutInfo button[aria-pressed=true]')?.dataset.g
    close()
    update()
    if (group) one('#cutInfo button[data-g="' + group + '"]')?.focus()
  }
}
