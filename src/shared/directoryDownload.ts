import { supports, type BrowseKind } from './catalogue'
import type { Entity } from './model'
import { firstParty } from './sources'

// 不同资料页可能打开录音列表、嵌套歌单或图库。
const recordings = new Set(['BI', 'FS', 'HK', 'ME', 'XM', 'HF', 'GG'])
export function directoryKind(item: Entity): BrowseKind | undefined {
  const source = item.source || 'NC'
  if (!item.id || !firstParty.includes(source)) return
  if (item.kind === 'user' && !recordings.has(source)) return
  if (source === 'ME' && item.kind === 'artist' && item.id.startsWith('org_')) return
  // 汽水搜索建议与完整结果一样，包含可用的实体 ID。
  if (item.suggestion && source !== 'QS') return
  const kind = `${item.kind}Id` as const
  return supports(source, kind) ? kind : undefined
}
