import type { MouseEvent } from 'react'

const controls = [
  'button', 'a', 'input', 'select', 'textarea', 'label', 'summary',
  '[contenteditable="true"]', '[role="button"]', '[role="link"]', '[role="checkbox"]',
  '[role="switch"]', '[role="radio"]', '[role="combobox"]', '[role="slider"]'
].join(',')

// A nested control can stop both clicks and still bubble a separate dblclick.
// React also bubbles events from portalled menus back to their owning row.
export function isRowContent({ target, currentTarget }: MouseEvent<HTMLElement>) {
  return target instanceof Element && currentTarget.contains(target) && !target.closest(controls)
}

// Chromium can deliver a second click to a different row after scrolling,
// sorting or virtualization. Neither a title nor the DOM node alone identifies
// the recording. Keep one first click per document without retaining its row.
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
