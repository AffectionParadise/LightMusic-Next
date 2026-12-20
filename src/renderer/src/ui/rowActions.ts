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
