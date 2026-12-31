import { createPortal } from 'react-dom'
import { preparePanels } from './panels'
import { prepareControls, WorkspaceInput } from './controls'
import { guideStep } from './labels'
import { setupInteraction } from './interaction'
import { prepareCompact } from './compact'
import { setupLineCards } from './lineCards'
import { moveSegment } from '../../renderer/src/ui/Segments'
import {
  ArrowUpFromLine, AudioLines, ChevronLeft, ChevronRight, CircleHelp, Clapperboard, FileMusic, FolderOpen, Info,
  ListMusic, Menu, Mic2, Minus, MonitorPlay, Music2, Palette, Pause, Play, Plus, RotateCcw, Save, Shuffle, Sparkles,
  Timer, Undo2, Volume2, VolumeX, X
} from 'lucide-react'

const byId = id => document.getElementById(id)
const one = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))

// 保留原版绑定的元素与事件。图标只挂到专用的子节点，不接管歌词、画布或文件选择。
function mountIcon(target, glyph) {
  const slot = document.createElement('span')
  slot.className = 'pv-symbol'
  slot.setAttribute('aria-hidden', 'true')
  target.prepend(slot)
  return createPortal(glyph, slot)
}

function decorate(engine, t) {
  const icons = []
  function symbol(id, Glyph, label) {
    const el = byId(id)
    if (label) {
      el.setAttribute('aria-label', label)
      el.dataset.tip ||= el.getAttribute('title') || label
      el.textContent = ''
      el.classList.add('pv-icon')
    }
    icons.push(mountIcon(el, <Glyph size={16} />))
  }
  for (const [id, Glyph] of [['songTitle', Music2], ['songArtist', Mic2]]) {
    const field = byId(id)
    const label = document.createElement('label')
    field.before(label)
    label.append(field)
    icons.push(mountIcon(label, <Glyph size={15} />))
  }
  icons.push(mountIcon(byId('fileProject').closest('label'), <FolderOpen size={16} />))
  for (const [id, Glyph] of [['btnSave', Save], ['btnAE', Clapperboard], ['btnOmakase', Sparkles],
    ['btnOmakaseTop', Sparkles], ['btnShuffle', Shuffle], ['btnUndoEdit', Undo2]]) symbol(id, Glyph)
  symbol('btnTour', CircleHelp, t('简易模式导览', 'Simple mode tour'))
  symbol('btnTerms', Info, t('使用说明', 'About Text PV'))
  for (const button of all('.terms-open.link')) icons.push(mountIcon(button, <Info size={16} />))
  symbol('btnReset', RotateCcw, t('重置工程', 'Reset project'))
  symbol('btnMenu', Menu, t('工程菜单', 'Project menu'))
  symbol('btnPrev', ChevronLeft, t('上一个方案', 'Previous variation'))
  symbol('btnNext', ChevronRight, t('下一个方案', 'Next variation'))
  symbol('tlIn', Plus, t('放大时间轴', 'Zoom in'))
  symbol('tlOut', Minus, t('缩小时间轴', 'Zoom out'))
  symbol('cutPickClose', X, t('关闭镜头手法', 'Close shot techniques'))
  const play = byId('btnPlay')
  const volume = byId('btnMute')
  for (const button of [play, volume]) {
    button.textContent = ''
    button.classList.add('pv-icon')
  }
  icons.push(mountIcon(play, <><Play fill="currentColor" size={16} /><Pause fill="currentColor" size={16} /></>))
  icons.push(mountIcon(volume, <><Volume2 size={17} /><VolumeX size={17} /></>))
  engine.playState = playing => {
    play.dataset.active = String(playing)
    play.ariaLabel = playing ? t('暂停', 'Pause') : t('播放', 'Play')
    play.dataset.tip = play.ariaLabel + t(' · 空格', ' · Space')
  }
  engine.playState(false)
  engine.volumeState = (muted, level) => {
    engine.rangeValue(byId('vol'), Math.round(level * 100))
    volume.dataset.active = String(muted || !level)
    volume.ariaLabel = t('预览静音', 'Mute preview')
    volume.dataset.tip = muted ? t('恢复预览声音', 'Unmute preview') : t('静音预览，不影响导出', 'Mute preview only')
  }
  const title = document.createElement('strong')
  title.textContent = t('时间轴', 'Timeline')
  title.dataset.tip = t('拖动上方刻度调整时间，按住 Shift 暂停吸附。滚轮缩放。', 'Drag markers to retime. Hold Shift to bypass snapping. Scroll to zoom.')
  icons.push(mountIcon(title, <AudioLines size={16} />))
  one('.tl-bar').prepend(title)
  for (const [i, Glyph] of [ListMusic, FileMusic, Timer].entries()) {
    icons.push(mountIcon(all('.sec-h h2')[i], <Glyph size={16} />))
  }
  return icons
}

function setupTabs(t) {
  const tabs = one('.tabs')
  const strip = document.createElement('div')
  strip.className = 'pv-tabs'
  tabs.before(strip)
  strip.append(tabs)
  tabs.classList.add('segments')
  tabs.ariaLabel = t('画面与导出', 'Visuals and output')
  const buttons = all('.tabs button')
  if (document.documentElement.lang === 'en') {
    const tech = one('[data-tab=tech]')
    tech.ariaLabel = 'Techniques'
    tech.textContent = 'Tools'
  }
  tabs.style.setProperty('--count', buttons.length)
  function select(index) {
    tabs.style.setProperty('--index', index)
    buttons.forEach((item, i) => { item.tabIndex = i === index ? 0 : -1 })
  }
  buttons.forEach((item, i) => {
    const pane = one('[data-pane="' + item.dataset.tab + '"]')
    item.id = 'pv-tab-' + item.dataset.tab
    pane.id = 'pv-pane-' + item.dataset.tab
    pane.setAttribute('role', 'tabpanel')
    pane.setAttribute('aria-labelledby', item.id)
    item.setAttribute('aria-controls', pane.id)
    item.addEventListener('click', () => {
      select(i)
      // 切换时不把手法库的深滚动位置带到另一个短面板。
      one('.col-right').scrollTop = 0
    })
  })
  tabs.addEventListener('keydown', moveSegment)
  select(0)
}

function setupModes(t) {
  const app = byId('app')
  const menu = byId('btnMenu')
  const tabs = one('.modes')
  byId('modeMobile').textContent = document.documentElement.lang === 'en' ? 'Compact' : '紧凑'
  tabs.classList.add('segments')
  one('.acts').append(byId('btnTour'))
  // 让紧凑栏的键盘顺序与视觉顺序相同，工程菜单展开后下一站就是歌名。
  byId('btnOmakaseTop').before(tabs)
  tabs.ariaLabel = t('界面模式', 'Editor mode')
  tabs.addEventListener('keydown', moveSegment)
  const options = [...tabs.querySelectorAll('button')]
  one('.proj').id = 'pv-project'
  one('.acts').id = 'pv-actions'
  menu.setAttribute('aria-controls', 'pv-project-panel')
  const headers = all('.sec-h h2')
  function sync() {
    const mobile = app.classList.contains('is-mobile')
    for (const option of options) option.tabIndex = option.ariaPressed === 'true' ? 0 : -1
    for (const h of headers) {
      if (mobile) {
        h.setAttribute('role', 'button')
        h.tabIndex = 0
        h.ariaExpanded = String(!h.closest('.sec').classList.contains('fold'))
      } else {
        for (const key of ['role', 'tabindex', 'aria-expanded']) h.removeAttribute(key)
      }
    }
  }
  for (const h of headers) {
    h.addEventListener('keydown', e => {
      if (!e.isComposing && h.tabIndex === 0 && ['Enter', ' '].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        h.click()
      }
    })
  }
  const observer = new MutationObserver(sync)
  for (const el of [app, ...all('.sec')]) observer.observe(el, { attributes: true, attributeFilter: ['class'] })
  observer.observe(tabs, { attributes: true, attributeFilter: ['aria-pressed'], subtree: true })
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true })
  document.addEventListener('click', event => {
    if (app.classList.contains('menu-open') && !event.target.closest('.bar, .pv-jump')) menu.click()
  })
}

function SectionLinks({ t }) {
  const jump = section => {
    const app = byId('app')
    if (app.classList.contains('menu-open')) byId('btnMenu').click()
    const easy = app.classList.contains('is-easy')
    let target
    if (section === 'preview') {
      window.scrollTo({ top: 0 })
      target = byId('btnPlay')
    } else if (section === 'lyrics') {
      target = byId('lyrics')
      if (target.closest('.fold')) target.closest('.sec').querySelector('h2').click()
    } else if (easy) {
      target = section === 'export' ? byId('eAspect') : one('.theme-row select')
    } else {
      target = one(section === 'export' ? '[data-tab=out]' : '[data-tab=style]')
      target.click()
    }
    target.focus({ preventScroll: true })
    if (section === 'preview') target.scrollIntoView({ block: 'nearest' })
    else {
      const group = target.closest('.sec,.easy-sec,.easy-hero,.col-right')
      group.scrollIntoView({ block: 'start' })
      target.scrollIntoView({ block: 'nearest' })
    }
  }
  return [
    ['preview', MonitorPlay, t('预览', 'Preview')],
    ['lyrics', ListMusic, t('歌词', 'Lyrics')],
    ['style', Palette, t('画面', 'Visuals')],
    ['export', ArrowUpFromLine, t('导出', 'Export')]
  ].map(([section, Icon, label]) => <button key={section} type="button" data-jump={section}
    onClick={() => jump(section)}><Icon size={15} aria-hidden />{label}</button>)
}

// 全曲视图中相邻行可能只隔几个像素。所有拖柄照常绘制，行号给当前拖动或悬停项让位。
function timelineLabels(ctx, width, dpr, lines, view, position, interlude) {
  const digit = ctx.measureText('0').width
  const gap = 4 * dpr
  const pointed = lines[view.drag >= 0 ? view.drag : view.hover]
  const active = pointed && position(pointed.start) >= 0 && position(pointed.start) <= width ? pointed : null
  const label = line => String(line.index + 1).padStart(2, '0') + (line.interlude ? ' ' + interlude : '')
  const measure = (line, text) => line.interlude ? ctx.measureText(text).width : digit * text.length
  const activeLeft = active
    ? Math.min(position(active.start) + gap, width - measure(active, label(active)) - dpr)
    : Infinity
  let next = 0
  return (line, x) => {
    const text = label(line)
    const left = line === active ? Math.max(dpr, activeLeft) : x + gap
    const right = left + measure(line, text)
    if (line !== active && (left < next || right > width - dpr ||
      (active && line.index < active.index && right + gap > activeLeft))) return null
    next = right + gap * 2
    return { text, left }
  }
}

export function setAppearance(engine, t, { colors, day, reduce, corners, cardMaterial, cardTint }) {
  const html = document.documentElement
  for (const [key, value] of Object.entries(colors)) {
    if (value && CSS.supports('color', value)) html.style.setProperty('--pv-' + key, value)
    else html.style.removeProperty('--pv-' + key)
  }
  html.classList.toggle('pv-day', day)
  html.dataset.cardMaterial = cardMaterial ?? 'classic'
  html.dataset.cardTint = cardTint ?? 1
  html.toggleAttribute('data-card-light', day)
  for (const key of ['small', 'large']) html.classList.toggle('corners-' + key, key === corners)
  const still = reduce || matchMedia('(prefers-reduced-motion: reduce)').matches
  html.classList.toggle('pv-still', still)
  byId('app').classList.toggle('reduce', still)
  // 时间轴是独立画布。仅在外观改变时重读样式，不改工程配色，也不重新编排预览帧。
  const css = getComputedStyle(html)
  const color = key => css.getPropertyValue('--' + key).trim()
  engine.timeline = {
    labels: (ctx, width, dpr, lines, view, position) =>
      timelineLabels(ctx, width, dpr, lines, view, position, t('间奏', 'Interlude')),
    surface: color('panel'), wave: color('line'), beat: color('line2'), marker: color('faint'),
    accent: color('accent'), text: color('fg'), index: color('muted'), manual: color('highlight'),
    selection: color('pv-range'), loop: color('pv-loop')
  }
}

export function prepareWorkspace(engine, t) {
  prepareControls(engine, t)
  setupModes(t)
  setupTabs(t)
  setupInteraction(engine, t)
  setupLineCards(engine, t)
  const arrange = document.createElement('div')
  arrange.className = 'pv-arrange'
  const transport = one('.transport')
  transport.after(arrange)
  arrange.append(one('.hist-btns'), byId('btnShuffle'), one('.transport .themeSel'), byId('btnOmakase'))
  // 紧凑模式把历史按钮留在播放行，普通模式则跟随机编排放在一起。
  const history = one('.hist-btns')
  byId('btnNext').before(byId('histPos'))
  const nav = document.createElement('nav')
  nav.id = 'pv-jump'
  nav.className = 'pv-jump'
  nav.ariaLabel = t('定位到编辑区', 'Go to editor section')
  const bar = one('.bar')
  const sheet = document.createElement('section')
  sheet.id = 'pv-project-panel'
  sheet.className = 'pv-project-panel'
  sheet.ariaLabel = t('工程与导航', 'Project and navigation')
  const project = one('.proj')
  const actions = one('.acts')
  const menu = byId('btnMenu')
  const app = byId('app')
  bar.after(nav)
  // 表单含标题输入和文件选择。保留原节点及其绑定，同时把展开区域移出预览的尺寸计算。
  const relocate = () => {
    if (app.classList.contains('is-mobile')) {
      if (!sheet.isConnected) {
        transport.append(history)
        sheet.append(project, actions, nav)
        bar.append(sheet)
      }
      const expanded = app.classList.contains('menu-open')
      if (expanded && sheet.inert) sheet.scrollTop = 0
      sheet.inert = !expanded
      sheet.ariaHidden = String(sheet.inert)
    } else if (sheet.isConnected) {
      arrange.prepend(history)
      one('.modes').before(project)
      bar.append(actions)
      bar.after(nav)
      sheet.remove()
    }
  }
  const modes = new MutationObserver(relocate)
  modes.observe(byId('modeMobile'), { attributes: true, attributeFilter: ['aria-pressed'] })
  modes.observe(menu, { attributes: true, attributeFilter: ['aria-expanded'] })
  sheet.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || e.isComposing) return
    const list = [...sheet.querySelectorAll('input,button,[tabindex]')].filter(el =>
      !el.disabled && el.tabIndex >= 0 && el.offsetWidth)
    if (e.target !== (e.shiftKey ? list[0] : list.at(-1))) return
    e.preventDefault()
    menu.click()
    menu.focus({ preventScroll: true })
  })
  window.addEventListener('pagehide', () => modes.disconnect(), { once: true })
  const icons = decorate(engine, t)
  icons.push(<WorkspaceInput key="input" />, preparePanels(engine, t), ...prepareCompact(t),
    createPortal(<SectionLinks t={t} />, nav))
  // 下拉框展开时事件可能来自 option。让浏览器处理选择和关闭，禁止把按键传给时间轴和返回操作。
  document.addEventListener('keydown', e => {
    if (e.target.closest('select:open, option')) e.stopPropagation()
  }, true)
  engine.guideKey = e => {
    if (e.key === 'Enter' && e.target.closest('button')) {
      e.stopPropagation()
      return true
    }
    if (e.key !== 'Tab') return false
    const items = all('#tour button:enabled')
    const index = items.indexOf(document.activeElement)
    e.preventDefault()
    e.stopPropagation()
    items[(index + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus()
    return true
  }
  engine.guideStep = guideStep
  engine.tapControl = e => {
    if (!['Enter', 'Space', 'Tab'].includes(e.code)) return false
    if (e.code === 'Tab' && e.shiftKey) return true
    return e.target.id !== 'tapBtn' && e.target.matches('input,select,textarea,button,summary,[role=button]')
  }
  engine.controlKey = e => {
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return true
    return e.code === 'Space' && e.target.matches('button,summary,input[type=checkbox],[role=button]')
  }
  function dismiss() {
    if (byId('app').classList.contains('menu-open')) {
      byId('btnMenu').click()
      byId('btnMenu').focus()
    } else if (!byId('cutPick').hidden) {
      byId('cutPickClose').click()
    } else return false
    return true
  }
  return { icons, dismiss }
}
