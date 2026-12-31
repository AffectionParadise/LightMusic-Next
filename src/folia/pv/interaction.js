const byId = id => document.getElementById(id)
const one = selector => document.querySelector(selector)
const lineControls = 'input, button, select'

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
    return target?.offsetWidth ? target : next.querySelector('.ncut, .edit')
  }
}

function lineEditing(engine, t) {
  const list = byId('lineList')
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
    const items = [...list.querySelectorAll(lineControls)].filter(el => el.offsetWidth && !el.disabled)
    const next = pointAt(items[items.indexOf(event.target) + (event.shiftKey ? -1 : 1)])
    if (!next) return
    event.preventDefault()
    event.target.blur()
    if (document.activeElement === document.body) next()?.focus()
  })
  engine.rowToggle = (li, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'pv-row-toggle ghost'
    button.ariaLabel = t('第 ' + (index + 1) + ' 行工具', 'Tools for line ' + (index + 1))
    button.ariaExpanded = String(li.classList.contains('open'))
    button.onclick = () => li.click()
    li.querySelector('.meta').before(button)
    li.addEventListener('click', () => {
      const previous = list.querySelector('.pv-row-toggle[aria-expanded=true]')
      if (previous && previous !== button && !previous.closest('.ln').classList.contains('open'))
        previous.ariaExpanded = 'false'
      button.ariaExpanded = String(li.classList.contains('open'))
    })
  }
}

function tour(engine) {
  let saved
  engine.beginGuide = () => {
    saved = {
      mode: engine.ui.mode, menu: byId('app').classList.contains('menu-open'),
      y: window.scrollY, columns: [...document.querySelectorAll('.col-left,.col-right')].map(el => [el, el.scrollTop])
    }
  }
  engine.endGuide = setMode => {
    if (!saved) return
    const { mode, menu, y, columns } = saved
    saved = null
    if (mode !== engine.ui.mode) setMode(mode)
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
    const r = target.getBoundingClientRect()
    if (plannedTop + height + 4 <= r.top || plannedTop >= r.bottom + 4) return
    const below = r.top + r.height / 2 <= innerHeight / 2
    const y = below ? innerHeight - 6 - height : 6
    const top = Math.max(below ? 4 : y + height + 6, r.top - 4)
    const bottom = Math.min(below ? y - 6 : innerHeight - 4, r.bottom + 4)
    bubble.style.top = y + 'px'
    spot.style.top = top + 'px'
    spot.style.height = Math.max(0, bottom - top) + 'px'
  }
}

export function setupInteraction(engine, t) {
  lineEditing(engine, t)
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
  engine.closeShot = (close, update) => {
    const group = one('#cutInfo button[aria-pressed=true]')?.dataset.g
    close()
    update()
    if (group) one('#cutInfo button[data-g="' + group + '"]')?.focus()
  }
}
