import { Icon } from '../../ui/Controls'
import { Disclosure } from '../../ui/Disclosure'
import { MenuButton } from '../../ui/Popups'
import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { api } from '../../audio/audio'
import type { Track } from '../../../../shared/model'
import type { MatchSelection, MatchStatus, NetEaseInfo } from '../../../../shared/netease'
import { sourceManifest } from '../../../../shared/sources'
import { EmptyState } from '../../ui/EmptyState'

type Props = Pick<Shared, 'en' | 'send'> & { track: Track }
const keep: MatchSelection = { metadata: 'keep', cover: 'keep', lyrics: 'keep' }
export function NetEasePanel({ track, en, send }: Props) {
  const [open, toggle] = useState(false)
  const [attempt, retry] = useState(0)
  const [info, set] = useState<NetEaseInfo>()
  const [status, update] = useState<MatchStatus | 'loading' | 'failed'>()
  const [selection, select] = useState(keep)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const id = track.id
  useEffect(() => {
    if (!open || track.source !== 'NC') return
    let live = true
    update('loading')
    api
      .neteaseInfo(id)
      .then((result) => {
        if (live) {
          set(result)
          update(undefined)
        }
      })
      .catch(() => {
        if (live) update('failed')
      })
    return () => {
      live = false
      api.cancelNetEase(id)
    }
  }, [id, open, attempt, track.source])
  useEffect(
    () => () => {
      if (!track.source) api.cancelNetEase(id)
    },
    [id, track.source]
  )
  const enabled = !!sourceManifest('NC')
  if (!enabled && track.source) return null
  const labels = {
    loading: cn('正在查询…', 'Loading…'),
    failed: cn('未能获取资料', 'Details unavailable'),
    updated: cn('已更新选择。手动载入的歌词保留至切歌。', 'Updated. Manually opened lyrics stay until the next track.'),
    partial: cn('资料已更新。未找到所选歌词，保留原歌词设置。', 'Updated available fields. Lyrics unavailable. Previous lyric choice kept.'),
    lyricsMissing: cn('未找到所选歌词，已保留原选择。', 'Lyrics unavailable. Previous choice kept.'),
    lyricsOff: cn('请先允许在线歌词并启用网易云歌词来源。', 'Enable online lyrics and the NetEase lyrics source first.'),
    cancelled: cn('已取消', 'Cancelled'),
    unmatched: cn('没有可补全的匹配项', 'No matching additions'),
    ineligible: cn(
      '请检查本地曲目和所选字段。联网匹配需要时长与歌手线索，文件最大 512 MiB。已有标签和封面不会被覆盖。',
      'Check the local track and chosen fields. Online matching needs duration and artist clues, up to 512 MiB. Existing tags and artwork are protected.'
    )
  }
  if (!track.source && !track.video && !track.missing) {
    const online = Object.values(selection).includes('online')
    const busy = status === 'loading'
    const label = cn('保留当前', 'Keep current')
    const lyrics = {
      automatic: cn('自动选择', 'Automatic'), embedded: cn('内嵌歌词', 'Embedded'),
      sidecar: cn('同名歌词文件', 'Sidecar file'), online: cn('网易云歌词', 'NetEase lyrics')
    }
    function field<K extends keyof MatchSelection>(key: K, title: string, labels: Record<MatchSelection[K], string>) {
      const selected = selection[key]
      const items = Object.keys(labels) as MatchSelection[K][]
      return <MenuButton title={title + ' · ' + labels[selected]} disabled={busy} align="end"
        content={items.map(value => (
          <button key={value} type="button" role="menuitemradio" aria-checked={selected === value}
            disabled={!enabled && value === 'online'}
            onClick={() => { select({ ...selection, [key]: value }); update(undefined) }}>
            <span>{labels[value]}</span>
            {selected === value && <Icon name="apply" cls="menu-check" />}
          </button>
        ))}>
        <span>{title} · {labels[selected]}</span>
        <ChevronDown size={14} />
      </MenuButton>
    }
    return (
      <div className="nc-details">
        <div className="nc-match-fields">
          {field('metadata', cn('资料', 'Metadata'), {
            keep: label, imported: cn('原始标签', 'Original tags'), online: cn('网易云补缺', 'Fill from NetEase')
          })}
          {field('cover', cn('封面', 'Cover'), {
            keep: label, embedded: cn('原始封面', 'Original cover'), online: cn('网易云补缺', 'Fill from NetEase')
          })}
          {field('lyrics', cn('歌词', 'Lyrics'), {
            keep: label + ' · ' + lyrics[track.localLyricChoice || 'automatic'], ...lyrics
          })}
        </div>
        <button
          type="button"
          aria-busy={busy}
          disabled={busy || Object.values(selection).every(v => v === 'keep')}
          onClick={() => {
            update('loading')
            api
              .neteaseMatch(id, selection)
              .then(result => {
                if (result === 'updated' || result === 'partial') select(keep)
                update(result)
              })
              .catch(() => update('failed'))
          }}
        >
          {status === 'loading' ? <BusyIcon /> : <Icon name="matchTrackInfo" />}
          <span>{online ? cn('用网易云匹配这首歌…', 'Match this song with NetEase…') : cn('应用本地选择…', 'Apply local choices…')}</span>
        </button>
        {status && <p role="status">{labels[status]}</p>}
      </div>
    )
  }
  if (track.source !== 'NC') return null
  const version = info?.version
  const fields: [string, string | number | undefined][] = [
    [cn('收听人数', 'Listeners'), info?.listeners ?? track.listenerCount],
    [cn('介绍', 'Description'), info?.intro],
    [cn('语种', 'Language'), info?.language],
    ['BPM', info?.bpm],
    [cn('标签', 'Tags'), info?.tags?.join(' · ')],
    [cn('获奖', 'Awards'), info?.awards?.join(' · ')],
    [cn('红心', 'Hearts'), info?.hearts],
    [cn('点赞', 'Likes'), info?.likes],
    [cn('分享', 'Shares'), info?.shares],
    [cn('评论', 'Comments'), info?.comments]
  ]
  for (const group of info?.creators || []) fields.push([group.role, group.names.join(' / ')])
  const visible = fields.filter(([, v]) => v != null && v !== '')
  return (
    <details className="info-output nc-details" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        {cn('网易云资料', 'NetEase details')}
        <span>{cn('来源标注', 'Provider data')}</span>
        <ChevronDown />
      </summary>
      <Disclosure>{open && (
        <>
          {status && <p role="status">{status === 'loading' && <BusyIcon />}{labels[status]}</p>}
          {!!visible.length && (
            <dl>
              {visible.map(([label, value], i) => (
                <div className="info-long" key={i}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {!!info?.levels?.length && (
            <>
              <p>
                {cn(
                  '目录标称音质，实际播放和下载以来源授权及返回文件为准。',
                  'Catalogue specifications. Playback and downloads depend on access and the delivered file.'
                )}
              </p>
              <dl>
                {info.levels.map((l) => (
                  <div className="info-long" key={l.name}>
                    <dt>{l.name}</dt>
                    <dd>
                      {[
                        l.rate && l.rate / 1000 + ' kHz',
                        l.bitrate && Math.round(l.bitrate / 1000) + ' kbps',
                        l.bytes && (l.bytes / 1048576).toFixed(1) + ' MiB'
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {version && (
            <button type="button" onClick={() => send({ type: 'play', ids: [version.id], index: 0 })}>
              <Icon name="playAlternate" />
              <span>
                {cn('播放其他版本', 'Play another version')}
                <small>{version.title} · {version.artist} · {Math.round(version.duration)} s</small>
              </span>
            </button>
          )}
          {!status && !visible.length && !info?.levels?.length && !version && (
            <EmptyState
              compact
              title={cn('暂时没有更多资料', 'No additional details')}
              description={cn('当前曲目暂时没有可补充的网易云资料。', 'There are no additional NetEase details for this track.')}
            />
          )}
          {(status === 'failed' || (info?.partial && status !== 'loading')) && (
            <button type="button" onClick={() => retry((n) => n + 1)}>
              <Icon name="retryTrackInfo" />
              {cn('重试', 'Retry')}
            </button>
          )}
        </>
      )}</Disclosure>
    </details>
  )
}
