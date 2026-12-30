import { type Track, duration } from '../../../../shared/model'
import { musicBytes } from '../../../../core/localMusic'
import type { Send } from '../../lib/appContract'
import { listPrimary, rowDestination } from '../../ui/listKeys'
import { isRowContent } from '../../ui/rowActions'
import { selectedTextIn } from '../../ui/textSelection'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { Icon } from '../../ui/Controls'
import { Btn } from '../../ui/Btn'

function quality(t: Track) {
  return [
    t.format,
    t.sampleRate && t.sampleRate / 1000 + ' kHz',
    t.bitDepth && t.bitDepth + ' bit',
    t.bitrate && Math.round(t.bitrate / 1000) + ' kbps',
    duration(t.duration),
    t.bytes && musicBytes(t.bytes)
  ]
    .filter(Boolean)
    .join(' · ')
}

type Selection = {
  group: string[]
  picked: ReadonlySet<string>
  selectFile: (id: string, shift: boolean, add: boolean, origin?: string) => void
  mark: (ids: string[]) => void
  anchor: { current: string }
}

export function MusicCareFile({ t, en, links, send, selection }: {
  t: Track
  en: boolean
  links: string[]
  send: Send
  selection?: Selection
}) {
  const tr = (zh: string, english: string) => en ? english : zh
  const issues = {
    missing: tr('路径不存在', 'Not found'),
    denied: tr('没有访问权限', 'Access denied'),
    offline: tr('设备不可用', 'Device unavailable'),
    other: tr('无法访问', 'Unavailable')
  }
  return (
    <div
      className="music-file"
      onClick={selection ? (e) => {
        if (!isRowContent(e) || selectedTextIn(e)) return
        e.currentTarget.querySelector('input')?.focus({ preventScroll: true })
        selection.selectFile(t.id, e.shiftKey, e.ctrlKey || e.metaKey)
      } : undefined}
      onKeyDown={selection ? (e) => {
        if (!(e.target instanceof HTMLInputElement) || e.nativeEvent.isComposing || e.keyCode === 229) return
        const { group, picked, mark, anchor, selectFile } = selection
        const key = e.key.toLowerCase()
        if (listPrimary(e.nativeEvent) && (key === 'a' || key === 'i')) {
          if (!e.repeat) {
            anchor.current = t.id
            mark(key === 'a' ? group : group.filter((id) => !picked.has(id)))
          }
        } else if (e.key === 'Escape' && picked.size) mark([])
        else {
          if (e.ctrlKey || e.metaKey || e.altKey) return
          const to = rowDestination(e.key, group.indexOf(t.id), group.length)
          if (to === undefined) return
          if (e.shiftKey) selectFile(group[to], true, false, t.id)
          else anchor.current = group[to]
          e.currentTarget.parentElement?.querySelectorAll<HTMLInputElement>('.music-file input[data-multi]')[to]?.focus()
        }
        e.preventDefault()
        e.stopPropagation()
      } : undefined}
    >
      {selection && (
        <ListCheckbox
          title={t.filename || t.title}
          checked={selection.picked.has(t.id)}
          toggle={(_, shift) => selection.selectFile(t.id, shift, true)}
        />
      )}
      <div>
        <strong>{t.title}</strong>
        <small>{[t.folder, t.filename].filter(Boolean).join(' / ')}</small>
        <small>{quality(t)}</small>
        {t.missing && <small>{issues[t.unavailable ?? 'other']}</small>}
        <small>
          {tr('其他歌单', 'Other playlists')} · {links.length} {links.join('、')}
        </small>
      </div>
      <Btn
        title={tr('播放此曲', 'Play this track')}
        disabled={!!t.missing}
        click={() => send({ type: 'play', ids: [t.id] })}
      >
        <Icon name="playSolid" />
      </Btn>
      <Btn title={tr('打开文件位置', 'Show in folder')} click={() => send({ type: 'reveal', id: t.id })}>
        <Icon name="locateFile" />
      </Btn>
    </div>
  )
}
