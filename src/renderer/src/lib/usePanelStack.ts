import { useCallback, useMemo, useState } from 'react'

type Entry = { name: string }

// 菜单、命令面板等属于一次性入口，只有承载浏览位置或编辑状态的窗口需要保留。
const parents = new Set([
  'settings',
  'guide',
  'info',
  'queue',
  'foliaTools',
  'foliaSegmentation',
  'foliaTheme'
])
const kind = (name: string) => name.split(':', 1)[0]

export function nextPanels(stack: Entry[], name: string, owner?: Entry): Entry[] {
  const top = stack.at(-1)
  // 已退场的窗口仍可能收到异步结果，不能用它关闭或覆盖新窗口。
  if (owner && owner !== top) return stack
  if (!name) return stack.slice(0, -1)
  if (top?.name === name) return stack
  const next = { name }
  if (!top || name === 'commands' || name === 'donate') return [next]
  const current = kind(top.name)
  if (current === 'sourceChoice' && name === 'info' && stack.length > 1) return stack.slice(0, -1)
  const ancestor = stack.findIndex((item) => kind(item.name) === kind(name))
  if (ancestor !== -1) {
    // 同一工具内的切页只替换当前路由。返回祖先时沿用原窗口，避免形成循环。
    if (ancestor < stack.length - 1) return stack.slice(0, ancestor + 1)
    return [...stack.slice(0, -1), next]
  }
  return parents.has(current) ? [...stack, next] : [...stack.slice(0, -1), next]
}

export function usePanelStack() {
  const [stack, change] = useState<Entry[]>([])
  const open = useCallback((name: string) => change((current) => nextPanels(current, name)), [])
  const reset = useCallback((name = '') => change(name ? [{ name }] : []), [])
  const frames = useMemo(
    () =>
      stack.map((entry) => ({
        panel: entry.name,
        open: (name: string) => change((current) => nextPanels(current, name, entry))
      })),
    [stack]
  )
  return { panel: stack.at(-1)?.name ?? '', frames, open, reset }
}
