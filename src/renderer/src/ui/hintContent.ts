import { validationHint } from './ValidatedForm'

export type Trigger = HTMLElement | SVGElement

export const actions = 'button,[role="button"],[role="switch"],[role="tab"],[role="link"],a[href],summary'
export const pressTargets = actions + ',[tabindex]:not(input,textarea,select,[contenteditable])'
export const triggers = '[data-tip],:is(' + actions + '):is([aria-label],[aria-labelledby])'

// 空白画中画窗口可能采用怪异模式，即使按钮悬停和命中检测一致，单独的悬停选择器仍可能漏检。
export const hoveredTrigger = ':is(' + triggers + ',input,textarea):hover'

export function accessibleName(target: Trigger) {
  const ids = target.getAttribute('aria-labelledby')?.trim().split(/\s+/)
  const external = ids
    ?.map((id) => target.ownerDocument.getElementById(id)?.textContent?.trim())
    .filter(Boolean)
    .join(' ')
  return external || target.getAttribute('aria-label')?.trim()
}

function hintText(target: Trigger) {
  if (target.dataset.tip !== undefined) return target.dataset.tip.trim()
  if (!target.matches(actions)) return
  // 标记、图标和当前断点下已隐藏的说明均不算可见标签。停留计时结束后再读布局。
  const caption = 'innerText' in target ? target.innerText.trim() : target.textContent?.trim()
  if (caption && !/^(?:\d+\+?|[×+−…⋯←→↑↓])$/.test(caption)) return
  return accessibleName(target)
}

function copyBlock(text: string) {
  const copy = document.createElement('span')
  copy.className = 'hint-copy'
  copy.textContent = text
  return copy
}

export function content(tip: HTMLElement, target: Trigger) {
  const issue = validationHint(target)
  if (issue) {
    tip.dataset.kind = 'validation'
    tip.replaceChildren(copyBlock(issue))
    return true
  }
  const text = hintText(target)
  if (!text) return false
  const label = accessibleName(target)
  const detail = target.getAttribute('aria-description')?.trim()
  const key = (target.dataset.tipKey || target.getAttribute('aria-keyshortcuts'))?.trim()
  const heading = label && detail && text === label + ' · ' + detail
  tip.dataset.kind = key ? 'shortcut' : heading ? 'help' : 'label'
  if (key) {
    const caption = target.dataset.tipKey && label ? label : text
    const keys = target.dataset.tipKey ? [key] : key.trim().split(/\s+/)
    const badges = keys.map((value) => {
      const badge = document.createElement('kbd')
      badge.textContent = value.replace(
        /Arrow(Left|Right|Up|Down)/g,
        (_, direction: string) =>
          (({ Left: '←', Right: '→', Up: '↑', Down: '↓' }) as Record<string, string>)[direction]
      )
      return badge
    })
    const shortcuts = document.createElement('span')
    shortcuts.className = 'hint-keys'
    shortcuts.dir = 'ltr'
    shortcuts.append(...badges)
    tip.replaceChildren(copyBlock(caption), shortcuts)
  } else if (heading && label && detail && detail !== label) {
    if (/^\d{1,9}\+?$/.test(detail)) {
      tip.dataset.kind = 'count'
      const count = document.createElement('b')
      count.textContent = detail
      tip.replaceChildren(copyBlock(label), count)
      return true
    }
    const title = document.createElement('strong')
    title.textContent = label
    tip.replaceChildren(title, copyBlock(detail))
  } else tip.replaceChildren(copyBlock(text))
  return true
}

export const openMenu =
  'select:open, .popup-menu:not([inert]), [role="menu"]:popover-open, #lookup-suggestions, .desk-choices'
export const blocked =
  openMenu + ', option, optgroup, [role="menu"], .menu-exit, .folia-ai-model-options, [inert], .volume output:not(:has(.exact-editor))'
