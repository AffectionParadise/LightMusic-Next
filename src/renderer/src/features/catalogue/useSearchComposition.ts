import { useLayoutEffect, useRef, useState, type CompositionEvent, type KeyboardEvent } from 'react'
import { compositionKey } from '../../../../shared/keys'

type Session = {
  released: boolean
  discard: boolean
  start: number
  end: number
}

// 搜索框同时驱动建议、跨音源查询和草稿记忆。预编辑值只用于绘制输入框。
export function useSearchComposition(
  query: string, source: string, kind: string,
  edit: (value: string) => void, cancelPending: () => void, setEditing: (value: boolean) => void
) {
  const session = useRef<Session | null>(null)
  const [draft, compose] = useState<string>()
  const [clearing, keepClear] = useState(false)
  const composing = draft !== undefined
  const value = draft ?? query

  function reset() {
    session.current = null
    compose(undefined)
    keepClear(false)
  }
  useLayoutEffect(reset, [query, source, kind])

  function finish(field: HTMLInputElement, cancelled: boolean) {
    const current = session.current
    if (!current) return
    session.current = null
    compose(undefined)
    if (cancelled) {
      // 取消候选后还原原来的选区，不把已提交的结果重新变成待查询的草稿。
      if (document.activeElement === field && current.start !== current.end) {
        requestAnimationFrame(() => {
          if (!session.current && field === document.activeElement && field.value === query)
            field.setSelectionRange(current.start, current.end)
        })
      }
      return
    }
    if (field.value !== query) {
      edit(field.value)
      setEditing(document.activeElement === field)
    }
  }

  function start(e: CompositionEvent<HTMLInputElement>) {
    const field = e.currentTarget
    session.current = {
      released: false, discard: false, start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0
    }
    cancelPending()
    compose(field.value)
  }

  function end(e: CompositionEvent<HTMLInputElement>) {
    const current = session.current
    if (!current) return
    const field = e.currentTarget
    // 微软拼音点击切源时可能先结束组字，再派发 pointerdown。按键已松开且没有最终更新时，
    // 仍留在框中的拼音不是候选。按回车上屏和点选候选都会有新的按键或 compositionupdate。
    const implicit = current.released && field.value === draft && /[a-z]/i.test(e.data)
    if (implicit && field.parentElement?.querySelector('.field-clear:hover')) keepClear(true)
    finish(field, current.discard || implicit || e.data === '')
  }

  function keyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!session.current && !compositionKey(e.nativeEvent)) return false
    e.stopPropagation()
    if (session.current) {
      session.current.released = false
      if (e.key === 'Tab' || e.code === 'Escape' || e.key === 'Escape') session.current.discard = true
    }
    if (e.key === 'Enter' && !compositionKey(e.nativeEvent)) e.preventDefault()
    return true
  }

  function keyUp(e: KeyboardEvent<HTMLInputElement>) {
    if (!session.current) return
    // 系统可能只转交 Esc 抬起事件。此时就结束本轮，随后迟到的 compositionend 不得回填。
    if (e.key === 'Escape' || e.code === 'Escape') {
      finish(e.currentTarget, true)
      return
    }
    if (compositionKey(e.nativeEvent)) session.current.released = true
  }

  function pointerDown(target: Element) {
    if (session.current && target.closest('.source-picker, .lookup-tabs, .field-clear'))
      session.current.discard = true
    // 空框开始组字时，丢弃拼音不能让清空键在 pointerdown 与 click 之间失效。
    keepClear((composing || clearing) && !!target.closest('.field-clear'))
  }

  function change(text: string, native: boolean) {
    if (session.current) compose(text)
    else if (!native) {
      setEditing(true)
      edit(text)
    }
  }

  function update() {
    if (session.current) session.current.released = false
  }

  return { value, composing, clearing, keepClear, reset, start, update, end, keyDown, keyUp, pointerDown, change }
}
