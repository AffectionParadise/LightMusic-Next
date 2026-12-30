import { useMemo, useState } from 'react'
import { MenuButton } from '../../ui/Popups'
import { ClearField } from '../../ui/Inputs'
import { Segments } from '../../ui/Controls'
import { type MusicProps } from './MusicTools'
import { musicCareItemLimit } from '../../../../shared/localLibrary'
import { type Track } from '../../../../shared/model'

export function Grouping({ tracks, music, send, en }: Pick<MusicProps, 'music' | 'send' | 'en'> & { tracks: Track[] }) {
  const tr = (a: string, b: string) => en ? b : a
  const [by, setBy] = useState<'album' | 'artist'>('album')
  const [name, setName] = useState('')
  const groups = useMemo(() => {
    const known = new Map<string, { name: string; count: number; example: string }>()
    for (const { t } of music.source.rows) {
      const group = t.libraryGroup?.[by]
      if (!group) continue
      const existing = known.get(group.id)
      if (existing) existing.count++
      else known.set(group.id, { name: group.name, count: 1, example: t.title })
    }
    return [...known].sort((a, b) => a[1].name.localeCompare(b[1].name))
  }, [music.source.rows, by])
  if (!tracks.length || tracks.length > musicCareItemLimit || tracks.some(t => t.source || t.video)) return null
  const first = tracks[0].libraryGroup?.[by]
  const current = first && tracks.every(t => t.libraryGroup?.[by]?.id === first.id) ? first : undefined
  function apply(target?: string, name?: string) {
    music.show('')
    send({ type: 'musicCare', action: 'group', by, items: tracks.map(t => t.id), target, name })
  }
  const title = tr('曲库分组', 'Library grouping')
  const trimmed = name.trim()
  return <>
    <h3>{title} · {tracks.length}</h3>
    <small>{tr(
      '新建可拆分同名项，加入已有分组可合并不同署名。只调整专辑或第一位歌手的归属，保留文件标签和其他合作者。',
      'Create a group to separate namesakes, or join an existing group to merge aliases. File tags and other credited artists stay unchanged.'
    )}</small>
    <div className="music-ops">
      <Segments label={title} items={[tr('专辑', 'Album'), tr('主歌手', 'Primary artist')]}
        value={by === 'album' ? 0 : 1} change={i => { setBy(i ? 'artist' : 'album'); setName('') }} />
      <ClearField aria-label={tr('分组名称', 'Group name')} placeholder={tr('分组名称', 'Group name')}
        maxLength={100} value={name} change={setName} clearLabel={tr('清除名称', 'Clear name')} />
    </div>
    <small>{tr('当前归属', 'Current group')} · {current?.name ?? (tracks.some(t => t.libraryGroup?.[by])
      ? tr('多个分组', 'Multiple groups') : tr('按标签', 'From tags'))}</small>
    <div className="music-ops">
      <button className="pill" disabled={!trimmed} onClick={() => apply(undefined, trimmed)}>
        {tr('新建并移入', 'Move to new group')}
      </button>
      <MenuButton cls="pill" title={tr('加入已有分组', 'Join existing group')} disabled={!groups.length}
        content={groups.map(([id, group]) => (
          <button role="menuitem" key={id} disabled={current?.id === id} onClick={() => apply(id)}
            data-tip={group.name + ' · ' + group.example}>{group.name} · {group.count} · {group.example}</button>
        ))}>{tr('加入已有分组', 'Join existing group')}</MenuButton>
      <button className="pill" disabled={!current || !trimmed || current.name === trimmed}
        onClick={() => apply(current?.id, trimmed)}>{tr('整组改名', 'Rename group')}</button>
      <button className="pill" disabled={!tracks.some(t => t.libraryGroup?.[by])} onClick={() => apply()}>
        {tr('恢复按标签分组', 'Use original tags')}
      </button>
    </div>
  </>
}
