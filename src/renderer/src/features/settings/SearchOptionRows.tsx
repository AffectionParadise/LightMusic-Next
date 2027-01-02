import type { State } from '../../../../shared/model'
import { useRef, useState } from 'react'
import { selectableSources, songChannels } from '../../../../shared/sources'
import { searchKinds } from '../../../../shared/lookup'
import { sourceName, sourcesFor } from '../../../../shared/catalogue'
import { ChoiceSetting, SettingExplanation } from './SettingExplanation'
import { askUser } from '../../ui/DecisionDialog'
import { SegmentSetting } from '../../ui/Controls'
import { effectiveRetention, previewRetention } from '../../ui/browseMemory'
import { clearCommandUsage } from '../commands/useCommandUsage'
import type { SettingControls } from './SettingControls'
import './searchOptions.css'

export function SearchPrivacySummary({s, en}: {s: State; en: boolean}) {
  const p = s.prefs
  const records = p.searchLimit > 0 && !p.pauseSearchHistoryInPrivate
  const suggestions = p.suggest && !p.pauseSuggestionsInPrivate
  return <small>{en
    ? `During private playback, searches are ${records ? 'saved' : 'not saved'} and online suggestions are ${suggestions ? 'enabled' : 'paused'}.`
    : `私密播放时${records ? '仍保存' : '不保存'}搜索记录，${suggestions ? '仍请求' : '暂停'}联网建议。`}</small>
}

const supported = new Set(searchKinds.flatMap(kind => kind === 'music' ? [...songChannels] : sourcesFor(kind)))
const choices = selectableSources.filter(code => supported.has(code))

function SourceSelection({p, cn, set}: SettingControls) {
  const skip = p.searchExcludedSources.split(',').filter(Boolean)
  const count = choices.filter(id => !skip.includes(id)).length
  const change = (id: string) => set({ searchExcludedSources:
    (skip.includes(id) ? skip.filter(key => key !== id) : [...skip, id]).join(',') })
  return <div className="lookup-source-selection">
    <div className="lookup-source-options">
      {choices.map(id => (
        <label key={id}>
          <input type="checkbox" checked={!skip.includes(id)} onChange={() => change(id)} />
          <span>{sourceName(id)}</span>
        </label>
      ))}
    </div>
    <div className="lookup-source-summary">
      <small role="status">{count} / {choices.length} · {cn('重新搜索后生效，单独搜索不受影响。', 'Applies to new combined searches only.')}</small>
      <button type="button" className="pill" disabled={!skip.length}
        onClick={() => set({searchExcludedSources: ''})}>{cn('恢复全部音源', 'Restore all sources')}</button>
    </div>
  </div>
}

export function searchOptionRows(controls: SettingControls) {
  const {p, cn, check, en, segmented, set} = controls
  return <>
    {check('pauseSearchHistoryInPrivate', cn('私密播放时不新增搜索记录', 'Pause search history in private playback'), !p.searchLimit)}
    {!p.searchLimit && <small>{cn('搜索记录上限为 0，已不保存搜索。', 'The history limit is zero. Searches are not saved.')}</small>}
    {check('pauseSuggestionsInPrivate', cn('私密播放时暂停联网建议', 'Pause online suggestions in private playback'), !p.suggest)}
    <ChoiceSetting pref="suggestionDelayMs" title={cn('输入停顿后请求建议', 'Suggestion delay')} en={en}
      options={[[200, '200 ms'], [300, '300 ms'], [600, '600 ms']]} disabled={() => !p.suggest}
      value={p.suggestionDelayMs} change={suggestionDelayMs => set({suggestionDelayMs})} />
    <SettingExplanation pref="searchExcludedSources" en={en} title={cn('综合搜索参与音源', 'Combined search sources')}
      detail={<SourceSelection {...controls} />} />
    {segmented('searchAssistance', cn('综合歌曲匹配辅助', 'Combined song matching'), [
      ['off', cn('关闭辅助', 'Off')], ['spelling', cn('仅拼写', 'Spelling')], ['pinyin', cn('拼写与拼音', 'Spelling & pinyin')]
    ])}
    {check('autoLoadNetworkPages', cn('网络列表自动加载下一页', 'Load more online results automatically'))}
    {segmented('discoveryRepeat', cn('本地相似推荐', 'Local recommendations'), [
      ['ignore', cn('忽略近期', 'Ignore history')], ['standard', cn('标准', 'Standard')], ['less', cn('减少重复', 'Less repetition')]
    ])}
  </>
}

function ClearCommands({cn}: Pick<SettingControls, 'cn'>) {
  const [message, show] = useState('')
  async function clear() {
    const title = cn('清除命令使用记录', 'Clear command history')
    if (await askUser({kind: 'settings', danger: true, title,
      description: cn('清除已保存和本次使用的最近命令及频次，保留置顶。', 'Clear saved and session recents and counts. Keep pins.'),
      confirm: cn('清除', 'Clear')}) !== 'confirm') return
    show(clearCommandUsage() ? cn('已清除使用记录', 'History cleared') : cn('无法更新本机记录，请重试。', 'Could not update local history. Try again.'))
  }
  return <div className="lookup-source-summary">
    <small role="status">{message || cn('切换模式保留已保存的记录。', 'Switching mode keeps your saved history.')}</small>
    <button className="pill" type="button" onClick={() => void clear()}>{cn('清除命令使用记录', 'Clear command history')}</button>
  </div>
}

export function commandOptionRows({cn, segmented}: SettingControls) {
  return <>
    {segmented('commandUsage', cn('命令面板使用记录', 'Command palette history'), [
      ['remember', cn('记住记录', 'Remember')], ['session', cn('仅本次', 'Session')], ['pinned', cn('仅置顶', 'Pins only')]
    ])}
    <ClearCommands cn={cn} />
  </>
}

function RetentionControl({p, cn, set, title}: SettingControls & {title: string}) {
  const [message, show] = useState('')
  const [busy, wait] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const active = effectiveRetention()
  async function choose(days: typeof p.browseRetentionDays) {
    if (busy) return
    show('')
    if (days >= active) return set({browseRetentionDays: days})
    const plan = previewRetention(days)
    const failed = cn('无法应用更改，原记录保留，请重新确认。', 'Could not apply. Records kept. Please review again.')
    wait(true)
    try {
      const answer = await askUser({ kind: 'settings', danger: true, title: cn('缩短浏览位置保留期', 'Shorten retention'),
        description: cn(`仅保留最近 ${days} 天的浏览记忆，将清除 ${plan.count} 条旧记录。搜索记录和播放历史不受影响。`,
          `Keep the last ${days} days and remove ${plan.count} older entries. Search and playback history are unaffected.`),
        confirm: cn('确认更改', 'Confirm') })
      if (answer !== 'confirm' || !host.current?.isConnected) return
      if (!plan.current()) return show(failed)
      const error = await window.light.send({type: 'settings', patch: {browseRetentionDays: days}})
      if (error || !plan.confirm()) show(failed)
    } catch { show(failed) }
    finally { wait(false) }
  }
  return <div ref={host} className="lookup-retention">
    <SegmentSetting title={title} value={String(active)} disabled={() => busy}
      options={[7, 30, 90].map(n => [String(n), n + cn(' 天', ' days')])}
      change={raw => void choose(raw === '7' ? 7 : raw === '30' ? 30 : 90)} />
    {(message || p.browseRetentionDays < active) && <small role="status">
      {message || cn('尚未缩短保留期。请重新选择并确认。', 'To shorten retention, select a period and confirm.')}
    </small>}
  </div>
}

export function memoryOptionRows(controls: SettingControls) {
  const title = controls.cn('浏览位置保留期', 'Browsing retention')
  return <SettingExplanation pref="browseRetentionDays" title={title} en={controls.en}>
    <RetentionControl {...controls} title={title} />
  </SettingExplanation>
}
