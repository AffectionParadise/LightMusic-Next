import type { Local } from '../../shared/model'
import type { AccountSource } from '../../shared/sourceAccounts'
import type { AccountRow } from './accountQueue'

export type AccountRows = { items: Map<string, AccountRow> }

export const nativeId = (t: Local) => String(t.remote?.id || '')

export function accountSong(entry: AccountRows, source: AccountSource, key: string) {
  const item = entry.items.get(key)
  if (!item || !('song' in item) || item.song.source !== source) throw Error('changed')
  return item
}

// 只有当前音源的在线歌曲可参与公开元数据匹配与云端收藏同步。视频、节目和本地文件各有独立身份。
export function isAccountRecording(song: Local, source: AccountSource) {
  return song.source === source && !song.path && !song.video && !song.remote?.programId && !!nativeId(song)
}
