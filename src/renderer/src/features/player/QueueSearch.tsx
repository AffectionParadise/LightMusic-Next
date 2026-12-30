import { iconHint } from '../../ui/Tooltip'
import { type Ref } from 'react'
import { Icon } from '../../ui/Controls'
import { FieldClear, FilterInput } from '../../ui/Inputs'
import { type Tab } from './useQueueResults'

type QueueSearchProps = {
  en: boolean
  search: Ref<HTMLInputElement>
  query: string
  input: (value: string) => void
  go: (step: number) => void
  searching: boolean
  count: number
  hit: number
  tab: Tab
  showAll: () => void
}

export function QueueSearch({ en, search, query, input, go, searching, count, hit, tab, showAll }: QueueSearchProps) {
  const cn = (zh: string, eng: string) => en ? eng : zh
  return (
    <div className="filter">
      <Icon name="queueSearch" />
      <FilterInput
        ref={search}
        value={query}
        onValue={input}
        placeholder={cn('查找队列', 'Find in queue')}
        aria-label={cn('查找队列', 'Find in queue')}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            go(e.shiftKey ? -1 : 1)
          }
        }}
      />
      <div className="qb-find-actions" data-active={searching} inert={!searching}
        onMouseDown={event => {
          if (document.activeElement === event.currentTarget.parentElement?.querySelector('input')) event.preventDefault()
        }}>
        {searching && count === 0 && tab !== 'all' ? (
          <button className="qb-note" {...iconHint(cn('在全部队列中查找', 'Find in all tracks'))}
            onClick={showAll}>
            <Icon name="queueSearch" size={15} />
            {cn('查找全部', 'Find in all')}
          </button>
        ) : searching && (
          <>
            <small aria-live="polite">
              {count ? Math.max(1, hit + 1) + '/' + count : cn('无匹配', 'No match')}
            </small>
            {count > 1 && (
              <button {...iconHint(cn('下一个匹配项', 'Next match'))} onClick={() => go(1)}>
                <Icon name="nextMatch" size={15} />
              </button>
            )}
          </>
        )}
      </div>
      <FieldClear visible={!!query} label={cn('清除查找', 'Clear search')} onClear={() => input('')} />
    </div>
  )
}
