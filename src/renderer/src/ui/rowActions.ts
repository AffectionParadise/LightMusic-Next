import type { MouseEvent } from 'react'

const controls = [
  'button', 'a', 'input', 'select', 'textarea', 'label', 'summary',
  '[contenteditable="true"]', '[role="button"]', '[role="link"]', '[role="checkbox"]',
  '[role="switch"]', '[role="radio"]', '[role="combobox"]', '[role="slider"]'
].join(',')

// 嵌套控件即使拦住两次点击，独立的双击事件仍可冒泡。传送菜单的事件也会沿 React 树返回所属行。
export function isRowContent({ target, currentTarget }: MouseEvent<HTMLElement>) {
  return target instanceof Element && currentTarget.contains(target) && !target.closest(controls)
}

// 滚动、排序或虚拟化后第二次点击可能落在另一行。标题和节点均不能单独标识录音。每个文档只记录一次首击，
// 不保留行引用。
const pending = new WeakMap<Document, { node: WeakRef<HTMLElement>; key: string; paired: boolean }>()

export function captureRowClick(e: MouseEvent<HTMLElement>, key: string) {
  const node = e.currentTarget
  const doc = node.ownerDocument
  const first = pending.get(doc)
  pending.delete(doc)
  if (e.button !== 0 || !isRowContent(e)) return
  if (e.detail === 1) pending.set(doc, { node: new WeakRef(node), key, paired: false })
  else if (e.detail === 2 && first && !first.paired && first.key === key && first.node.deref() === node) {
    first.paired = true
    pending.set(doc, first)
  }
}

export function isRowDoubleClick(e: MouseEvent<HTMLElement>, key: string) {
  const doc = e.currentTarget.ownerDocument
  const pair = pending.get(doc)
  pending.delete(doc)
  return !!pair?.paired && pair.key === key && pair.node.deref() === e.currentTarget && isRowContent(e)
}
