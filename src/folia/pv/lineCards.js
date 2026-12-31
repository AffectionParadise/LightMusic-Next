// 时间框与逐行操作仍由原编辑器持有。摘要只在重排行表时读取一次，不随播放时钟重复写入。
function addSummary(row, t) {
  const summary = document.createElement('div')
  summary.className = 'pv-line-summary'
  const time = row.querySelector('.time')
  const unit = document.createElement('span')
  unit.textContent = t('秒', 's')
  summary.append(time, unit)
  const count = row.querySelectorAll('.cut-pair').length
  const shots = document.createElement('span')
  shots.className = 'pv-line-shots'
  shots.textContent = t(count + ' 镜头', count + (count === 1 ? ' shot' : ' shots'))
  summary.append(shots)
  for (const [selector, label] of [['.lock', t('已锁定', 'Locked')], ['.rng', t('导出范围', 'In range')]]) {
    if (row.querySelector(selector)?.ariaPressed !== 'true') continue
    const tag = document.createElement('span')
    tag.className = 'pv-line-state'
    tag.textContent = label
    summary.append(tag)
  }
  row.querySelector('.meta').before(summary)
}

// 展开下方的一行时，原行在它上方收起。持续补偿该段高度，避免第二次点击落在别的行。
function keepPosition(row, previous, column) {
  const y = row.getBoundingClientRect().top
  const scroll = column.scrollHeight > column.clientHeight && getComputedStyle(column).overflowY !== 'visible'
    ? column : document.scrollingElement
  const resize = new ResizeObserver(() => {
    if (!row.isConnected) return
    const dy = row.getBoundingClientRect().top - y
    if (Math.abs(dy) > 0.5) scroll.scrollTop += dy
  })
  const input = new AbortController()
  const finish = () => {
    input.abort()
    resize.disconnect()
  }
  resize.observe(previous)
  for (const key of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
    window.addEventListener(key, finish, { capture: true, passive: true, signal: input.signal })
  }
  return () => {
    const animations = previous.getAnimations()
    if (!animations.length) scroll.scrollTop += row.getBoundingClientRect().top - y
    Promise.allSettled(animations.map(item => item.finished)).then(finish)
  }
}

export function setupLineCards(engine, t) {
  const list = document.getElementById('lineList')
  const mode = document.getElementById('modeMobile')
  const all = document.createElement('button')
  all.type = 'button'
  all.id = 'pvExpandAll'
  all.className = 'ghost small'
  all.setAttribute('aria-controls', list.id)
  const info = document.getElementById('linesInfo')
  const header = info.closest('.sec-h').querySelector('h2')
  info.after(all)

  // 编辑位置与播放位置相互独立。单行模式跟随用户选择，切到紧凑模式时仍使用原有 openLine。
  let selected = 0
  let expanded = false
  const mobile = () => mode.ariaPressed === 'true'
  function update(row, index) {
    const current = selected === index
    const open = mobile() ? row.classList.contains('open') : expanded || current
    row.classList.toggle('pv-expanded', current)
    row.querySelector('.pv-row-toggle').ariaExpanded = String(open)
    const meta = row.querySelector('.meta')
    meta.inert = !open
    meta.ariaHidden = String(!open)
  }
  function refresh() {
    // 窄屏的计数可能折到下一行，放入标题使整行共享点击、悬停和键盘焦点。
    if (mobile() && !header.contains(info)) header.append(info)
    else if (!mobile() && header.contains(info)) header.after(info)
    list.classList.toggle('pv-all', expanded)
    all.ariaPressed = String(expanded)
    all.textContent = expanded ? t('聚焦单行', 'Focus one') : t('全部展开', 'Expand all')
    all.dataset.tip = expanded ? t('只展开当前编辑行', 'Show tools for the selected line only')
      : t('展开每一行的镜头与工具', 'Show shots and tools for all lines')
    Array.from(list.children).forEach(update)
  }
  all.addEventListener('click', () => {
    expanded = !expanded
    if (selected < 0) selected = 0
    refresh()
  })
  refresh()
  const observer = new MutationObserver(refresh)
  observer.observe(mode, { attributes: true, attributeFilter: ['aria-pressed'] })
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true })

  engine.rowToggle = (row, index) => {
    const meta = row.querySelector('.meta')
    meta.id = 'pv-line-tools-' + index
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'pv-row-toggle ghost'
    button.ariaLabel = t('第 ' + (index + 1) + ' 行工具', 'Tools for line ' + (index + 1))
    button.setAttribute('aria-controls', meta.id)
    // 仅紧凑模式由引擎保存 openLine。详细模式的展开不会跳转播放时间。
    button.onclick = () => { if (mobile()) row.click() }
    meta.before(button)
    addSummary(row, t)
    row.dataset.line = String(index)
    if (index === 0 && selected >= engine.ui.plan.lines.length) selected = 0
    update(row, index)
  }
  // 全部展开时的锁定、随机和时间提交会同步重建该行。在动作执行前记住最近的编辑位置。
  list.addEventListener('focusin', event => {
    if (!expanded || mobile()) return
    const row = event.target.closest('.ln')
    if (!row || list.children[selected] === row) return
    list.children[selected]?.classList.remove('pv-expanded')
    selected = Number(row.dataset.line)
    row.classList.add('pv-expanded')
  })
  list.addEventListener('click', event => {
    if (event.target.closest('.pv-row-toggle') && mobile()) return
    const row = event.target.closest('.ln')
    if (!row || !list.contains(row)) return
    const index = Number(row.dataset.line)
    if (mobile()) {
      const old = list.querySelector('.meta:not([inert])')?.closest('.ln')
      if (old && old !== row) update(old, Number(old.dataset.line))
      update(row, index)
      return
    }
    const previous = list.children[selected]
    const toggle = event.target.closest('.pv-row-toggle')
    if (expanded || toggle || event.target.matches('.txt')) {
      const anchor = !expanded && previous && index > selected
        ? keepPosition(row, previous.querySelector('.meta'), list.closest('.col-left')) : null
      const old = selected
      selected = toggle && selected === index ? -1 : index
      if (previous && previous !== row) update(previous, old)
      update(row, index)
      anchor?.()
    }
  })
}
