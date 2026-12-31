import { type ReactNode, Children, isValidElement } from 'react'
import { type SettingsTab, type SearchItem, type SettingSection, tabs } from './settingsSections'
import { explanations, type SettingKey } from './settingHelp'

// 仅检查声明式标签，禁止仅为构建搜索索引就挂载未激活页面及音频预览。
export type SearchHit = {
  tab: SettingsTab; index: number; title: string; word?: string; activate?: () => void
  help?: string; byHelp?: boolean
}
function labels(content: ReactNode, words: string[], settings: SearchItem[]) {
  Children.forEach(content, (child) => {
    if (typeof child === 'string') words.push(child)
    else if (isValidElement<{ title?: string; children?: ReactNode; pref?: string }>(child)) {
      const { title, children, pref } = child.props
      if (title) words.push(title)
      if (title && pref) settings.push({ label: title, pref })
      if (children && child.type !== 'button') labels(children, words, settings)
    }
  })
}
export function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·/、_-]/g, '')
}

export function searchSettings(
  pages: Record<SettingsTab, SettingSection[]>, heading: (id: SettingsTab) => string, terms: string[], en: boolean
) {
  const query = terms.join('')
  const matches = (text: string) => {
    const value = normalize(text)
    return terms.every((term) => value.includes(term))
  }
  const exact: SearchHit[] = []
  const partial: SearchHit[] = []
  const related: SearchHit[] = []
  const destinations: SearchHit[] = []
  const descriptions: SearchHit[] = []
  for (const tab of tabs) {
    const name = heading(tab)
    pages[tab].forEach(({ title, entries, body, keywords }, index) => {
      const location = { tab, index, title }
      if ((!index && normalize(name) === query) || normalize(title) === query) destinations.push(location)
      const words: string[] = []
      const items: SearchItem[] = []
      labels(body, words, items)
      for (const entry of entries ?? []) items.push(typeof entry === 'string' ? { label: entry } : entry)
      // 嵌套组件也可能通过声明式行公开标签。限制在局部去重，保留不同上下文的同名项。
      const seen = new Set<string>()
      const described = new Set<string>()
      for (const { label, pref = '', aliases = '', activate } of items) {
        const key = normalize(label)
        if (seen.has(key)) continue
        const help = Object.hasOwn(explanations, pref) ? explanations[pref as SettingKey][en ? 1 : 0] : undefined
        if (!matches([label, pref, aliases].join(' '))) {
          // 只为实际可到达的条目提供说明搜索，主题词和原有精确命中优先。
          if (query.length > 1 && help && !described.has(key) && matches(label + ' ' + help)) {
            described.add(key)
            descriptions.push({ ...location, word: label, activate, help, byHelp: true })
          }
          continue
        }
        seen.add(key)
        const bucket = key === query ? exact : partial
        bucket.push({ ...location, word: label, activate, help })
      }
      if (!seen.size && matches([name, title, keywords, ...words].join(' '))) related.push(location)
    })
  }
  if (exact.length) return exact
  if (!destinations.length && !partial.length && !related.length) return descriptions
  // 「显示」等短分区名不能遮蔽匹配控件。页面名优先于内部键，避免混淆「桌面」与「桌面歌词」。
  return destinations.length ? [...destinations, ...partial] : [...partial, ...related]
}
