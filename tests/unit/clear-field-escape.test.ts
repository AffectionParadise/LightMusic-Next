import { expect, it, vi } from 'vitest'
import { ClearField } from '../../src/renderer/src/ui/Inputs'

function field(value: string, escapeValue?: string, composing = false) {
  const change = vi.fn()
  const result = ClearField({ value, change, escapeValue, clearLabel: '清空' })
  const [, input, button] = result.props.children
  const preventDefault = vi.fn()
  const stopPropagation = vi.fn()
  input.props.onKeyDown({ key: 'Escape', nativeEvent: { isComposing: composing }, preventDefault, stopPropagation })
  return { change, preventDefault, stopPropagation, clear: button.props.onClear }
}

it.each(['{title} - {artist}', '字体甲, 字体乙'])('Esc restores a saved draft without clearing %s on a second press', saved => {
  const unchanged = field(saved, saved)
  expect(unchanged.change).not.toHaveBeenCalled()
  expect(unchanged.preventDefault).not.toHaveBeenCalled()
  for (const draft of ['', '草稿']) {
    const first = field(draft, saved)
    expect(first.change).toHaveBeenCalledWith(saved)
    expect(first.preventDefault).toHaveBeenCalledOnce()
    expect(first.stopPropagation).toHaveBeenCalledOnce()
  }
  unchanged.clear()
  expect(unchanged.change).toHaveBeenCalledWith('')
})

it('keeps search clearing and IME composition independent of draft restoration', () => {
  expect(field('查询').change).toHaveBeenCalledWith('')
  const composing = field('草稿', '{title}', true)
  expect(composing.change).not.toHaveBeenCalled()
  expect(composing.stopPropagation).toHaveBeenCalledOnce()
  expect(composing.preventDefault).not.toHaveBeenCalled()
})
