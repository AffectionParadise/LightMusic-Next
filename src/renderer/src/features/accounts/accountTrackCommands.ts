import { accountBatchLimit, accountItemLimit } from '../../../../shared/sourceAccounts'
import type { AccountRequest, PersonalItem, PersonalLink, PersonalAction } from '../../../../shared/sourceAccounts'
import type { AccountRevision } from './accountRequestModel'
import { accountPlaybackItems } from './accountItemModel'
import { accountError } from './accountMessages'

type TrackCommands = {
  base: AccountRevision
  busy: boolean
  songs: PersonalItem[]
  en: boolean
  run: (q: AccountRequest, child?: boolean, after?: { prepared: () => void }) => Promise<void>
  show: (message: string) => void
}

// 批量操作检查所选行，连续播放则按当前媒体类型保留整份列表和起始位置。
export function accountTrackCommands({ base, busy, songs, en, run, show }: TrackCommands) {
  const cn = (zh: string, english: string) => en ? english : zh
  function act(action: PersonalAction, items: PersonalItem[]) {
    if (!items.length || items.length > accountBatchLimit || busy) return
    if (action === 'play' || action === 'insert' || action === 'append') {
      items = accountPlaybackItems(items)
      if (!items.length) return show(accountError('unavailable', en))
    }
    void run({ ...base, op: 'tracks', action, keys: items.map((x) => x.key) })
  }
  function link(item: PersonalItem, target: PersonalLink, artistIndex?: number) {
    if (!busy) void run({ ...base, op: 'link', target, key: item.key, artistIndex })
  }
  function playFrom(item: PersonalItem) {
    if (busy) return
    if (item.unavailable) return show(accountError('unavailable', en))
    const keys = songs.filter((song) => !!song.video === !!item.video).map((song) => song.key)
    if (!keys.includes(item.key) || keys.length > accountItemLimit) {
      show(
        cn(
          '列表过长或已变化，请刷新或选择部分歌曲播放。',
          'List too long or changed. Refresh or play a selection.'
        )
      )
      return
    }
    void run({ ...base, op: 'play', key: item.key, keys })
  }
  function prepare(items: PersonalItem[], prepared: () => void) {
    if (busy || !items.length || items.length > accountBatchLimit || items.some((item) => !item.media)) return
    void run({ ...base, op: 'tracks', action: 'prepare', keys: items.map((item) => item.key) }, false, {
      prepared
    })
  }
  return { act, link, playFrom, prepare }
}
