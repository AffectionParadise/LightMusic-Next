import { SearchX, StepBack as ActionStepBack } from 'lucide-react'
import { useState } from 'react'
import { markSelector, markText, type PlaybackTools } from '../../../../shared/playbackTools'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { EmptyState } from '../../ui/EmptyState'
import { ClearField } from '../../ui/Inputs'
import { SettingRow } from '../settings/SettingExplanation'
import { helpTip } from '../settings/settingHelp'
import { ToolHeading } from './ToolHeading'
import { chapterLoopActive, fmt, type PlaybackToolAction } from './playbackToolsModel'

export function PlaybackMarks({ tools, tab, en, time, duration, cmd, seek, name, rename }: {
  tools: PlaybackTools
  tab: 'study' | 'chapters'
  en: boolean
  time: number
  duration: number
  cmd: PlaybackToolAction
  seek: (point: number) => void
  name: string
  rename: (value: string) => void
}) {
  const cn = (zh: string, english: string) => en ? english : zh
  // 切换分栏时清空筛选，尚未提交的书签名称仍由面板保留。
  const [filter, search] = useState('')
  const marks = tab === 'study' ? tools.notes.marks : tools.chapters
  const query = filter.trim().toLowerCase()
  const filtered = query ? marks.filter((x) => markText(x).toLowerCase().includes(query)) : marks
  return (
    <section className="tool-section">
      {tab === 'study' ? (
        <>
          <ToolHeading pref="playbackMarks" title={cn('书签', 'Bookmarks')} en={en} />
          <form
            className="media-actions"
            onSubmit={(e) => {
              e.preventDefault()
              cmd('mark', time, name)
              rename('')
            }}
          >
            <ClearField
              value={name}
              maxLength={150}
              aria-label={cn('书签名称', 'Bookmark name')}
              clearLabel={cn('清空书签名称', 'Clear bookmark name')}
              placeholder={cn('书签名称', 'Bookmark name')}
              change={rename}
            />
            <button type="submit">
              <Icon name="bookmarkAdd" />
              {cn('添加书签', 'Bookmark')} · {fmt(time)}
            </button>
          </form>
        </>
      ) : (
        <>
          <ToolHeading pref="playbackChapters" title={cn('章节列表', 'Chapter list')} en={en}>
            <button onClick={() => cmd('importChapters')}><Icon name="importChapters" size={15} cls="action-symbol" />
              {cn('导入章节', 'Import chapters')}
            </button>
          </ToolHeading>
          <SettingRow
            pref="chapterStop"
            title={
              tools.stopAt
                ? cn('停止于 ', 'Stop at ') + fmt(tools.stopAt)
                : cn('本章结束时暂停', 'Pause after chapter')
            }
            en={en}
          >
            <input type="checkbox" checked={!!tools.stopAt} onChange={() => cmd('chapterEnd')} />
          </SettingRow>
          <Reveal>
            {!marks.length && (
              <p>
                {cn(
                  '暂无章节。开启暂停后，播放会在本曲结尾停止。',
                  'No chapters yet. Enable the switch to pause at the end of this track.'
                )}
              </p>
            )}
          </Reveal>
        </>
      )}
      <Reveal>
        {(marks.length > 8 || filter) && (
          <ClearField
            aria-label={cn('筛选', 'Filter')}
            clearLabel={cn('清除筛选', 'Clear filter')}
            placeholder={cn('筛选', 'Filter')}
            value={filter}
            change={search}
          />
        )}
      </Reveal>
      <Reveal>
        {filter && !filtered.length && (
          <EmptyState
            compact
            icon={SearchX}
            title={cn('没有匹配项', 'No matches')}
            description={cn('清除筛选后查看全部标记。', 'Clear the filter to view all markers.')}
          />
        )}
      </Reveal>
      {filtered.map((x) => {
        const looping = tab === 'chapters' && chapterLoopActive(tools, x, duration)
        const { pregap } = x
        return (
          <div className="media-mark" key={x.time + ':' + markSelector(x)}>
            <button onClick={() => seek(x.time)} data-tip={cn('跳转到 ', 'Seek to ') + fmt(x.time) + ' · ' + markText(x)}>
              <Icon name="cueSeek" />
              {x.moment?.kind === 'tag' ? cn('标签', 'Tag') :
                x.moment?.kind === 'untimed' ? cn('评论', 'Comment') : fmt(x.time)} <b>{markText(x)}</b>
            </button>
            {tab === 'chapters' && pregap != null && (
              <button onClick={() => seek(pregap)}><ActionStepBack size={15} aria-hidden="true" className="action-symbol" />{cn('前间隙', 'Pregap')}</button>
            )}
            {tab === 'chapters' && (
              <button
                {...helpTip('chapterRepeat', en)}
                aria-pressed={looping}
                onClick={() => looping ? cmd('clearLoop') : cmd('chapterLoop', x.time)}
              ><Icon name="chapterLoop" size={15} cls="action-symbol" />
                {cn('循环本章', 'Loop chapter')}
              </button>
            )}
            {tab === 'study' && (
              <button
                aria-label={cn('删除书签', 'Remove bookmark')}
                onClick={() => cmd('unmark', x.time, markSelector(x))}
              >
                <Icon name="bookmarkDelete" />
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}
