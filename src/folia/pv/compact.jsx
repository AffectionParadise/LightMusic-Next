import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, SlidersHorizontal, Sparkles } from 'lucide-react'
import { DisclosureLabel } from '../../renderer/src/ui/Disclosure'

const byId = id => document.getElementById(id)

function PreferenceButton({ panel, t }) {
  const [open, setOpen] = useState(false)
  return <button id="pvPreferences" type="button" className="ghost" aria-expanded={open} aria-controls={panel.id}
    onClick={() => {
      panel.inert = open
      setOpen(!open)
    }}>
    <SlidersHorizontal size={16} aria-hidden />
    <DisclosureLabel expanded={open} more={t('生成与导出偏好', 'Generation and export')}
      less={t('收起偏好', 'Hide preferences')} />
    <ChevronDown size={16} aria-hidden />
  </button>
}

function groupPreferences(t) {
  const hero = document.querySelector('.easy-hero')
  const sets = hero.querySelector('.pick-sets')
  const options = document.createElement('section')
  options.className = 'pv-preferences'
  const trigger = document.createElement('div')
  const body = document.createElement('div')
  // 引擎启动时会通过 ID 绑定这些设置。折叠只改变可操作性，保留原节点和单曲状态。
  body.id = 'pvPreferenceFields'
  body.className = 'disclosure'
  body.inert = true
  const heading = (zh, en) => {
    const title = document.createElement('h3')
    title.textContent = t(zh, en)
    return title
  }
  const effects = byId('eGlobalFx').closest('label')
  const output = byId('pvLockEasy').closest('label')
  body.append(heading('沿用到其他歌曲', 'Reuse for other songs'), effects, output,
    heading('生成范围与排版', 'Effects and layout'), sets)
  options.append(trigger, body)
  byId('eCut').closest('.easy-sec').after(options)
  return createPortal(<PreferenceButton panel={body} t={t} />, trigger)
}

function labelAction(id, label, tip) {
  const button = byId(id)
  // 保留已挂载的共享图标及上游事件，只替换可见文案。
  for (const node of [...button.childNodes]) if (node.nodeType === Node.TEXT_NODE) node.remove()
  button.append(label)
  if (button.hasAttribute('aria-label')) button.ariaLabel = label
  button.dataset.tip = tip
  button.removeAttribute('title')
}

function compactActions() {
  const app = byId('app')
  const menu = byId('btnMenu')
  const generate = byId('btnOmakaseTop')
  const space = matchMedia('(max-width: 460px), (max-height: 300px)')
  // 菜单由模式切换逻辑挂载和卸载。复用原按钮，避免同一快捷操作重复执行或在小窗中消失。
  const layout = () => {
    const panel = app.querySelector('.pv-project-panel')
    const active = document.activeElement === generate
    if (panel && space.matches) {
      if (!panel.contains(generate)) panel.append(generate)
      if (active) menu.focus({ preventScroll: true })
    } else if (!generate.closest('.bar') || generate.closest('.pv-project-panel')) {
      menu.before(generate)
      if (active) {
        if (app.classList.contains('menu-open')) menu.click()
        generate.focus({ preventScroll: true })
      }
    }
  }
  const observer = new MutationObserver(layout)
  observer.observe(byId('modeMobile'), { attributes: true, attributeFilter: ['aria-pressed'] })
  space.addEventListener('change', layout)
  generate.addEventListener('click', () => {
    if (app.classList.contains('menu-open')) {
      menu.click()
      menu.focus({ preventScroll: true })
    }
  })
  window.addEventListener('pagehide', () => {
    observer.disconnect()
    space.removeEventListener('change', layout)
  }, { once: true })
}

export function prepareCompact(t) {
  compactActions()
  const generate = t('生成新方案', 'New variation')
  const hint = t('重新选择风格、配色、特效和编排 · R', 'Generate a new style, palette, effects and layout · R')
  for (const id of ['btnOmakaseBig', 'btnOmakaseTop', 'btnOmakase']) labelAction(id, generate, hint)
  labelAction('btnShuffle', t('只换编排', 'Shuffle layout'),
    t('保留风格、配色和锁定行，只重新编排镜头', 'Keep the style, palette and locked lines. Shuffle the shots.'))
  const button = byId('btnOmakaseBig')
  const slot = document.createElement('span')
  slot.className = 'pv-symbol'
  slot.ariaHidden = 'true'
  button.prepend(slot)
  const hero = button.closest('.easy-hero')
  const theme = hero.querySelector('.theme-row')
  button.before(theme)
  theme.querySelector('small').remove()
  const caption = hero.querySelector('.hint')
  caption.textContent = t('按主题更换风格、配色与编排。可在预览区返回上一个方案。', 'Change the style, palette and layout. Use Previous in the preview to go back.')
  theme.querySelector('select').dataset.tip = hint
  return [groupPreferences(t), createPortal(<Sparkles size={16} />, slot)]
}
