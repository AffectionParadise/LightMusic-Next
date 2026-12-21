import { Icon } from '../../ui/Controls'
import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Shared } from '../../App'
import { api } from '../../audio/audio'
import type { Track } from '../../../../shared/model'
import type { MatchStatus, NetEaseInfo } from '../../../../shared/netease'
import { sourceManifest } from '../../../../shared/sources'

type Props = Pick<Shared, 'en' | 'send'> & { track: Track }
export function NetEasePanel({ track, en, send }: Props) {
  const [open, toggle] = useState(false)
  const [attempt, retry] = useState(0)
  const [info, set] = useState<NetEaseInfo>()
  const [status, update] = useState<MatchStatus | 'loading' | 'failed'>()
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
  if (!sourceManifest('NC')) return null
  const labels = {
    loading: cn('正在查询…', 'Loading…'),
    failed: cn('未能获取资料', 'Details unavailable'),
    updated: cn('已补全曲库资料', 'Library updated'),
    cancelled: cn('已取消', 'Cancelled'),
    unmatched: cn('没有可补全的匹配项', 'No matching additions'),
    ineligible: cn(
      '需为曲库内有时长和歌手线索、缺少标签或封面的本地歌曲，最大 512 MiB。',
      'Requires a library song with duration, artist clues and missing metadata or artwork. Maximum 512 MiB.'
    )
  }
  if (!track.source && !track.video && !track.missing)
    return (
      <div className="nc-details">
        <button
          type="button"
          aria-busy={status === 'loading'}
          disabled={status === 'loading'}
          onClick={() => {
            update('loading')
            api
              .neteaseMatch(id)
              .then(update)
              .catch(() => update('failed'))
          }}
        >
          {status === 'loading' ? <BusyIcon /> : <Icon name="matchTrackInfo" />}
          <span>{cn('用网易云匹配这首歌…', 'Match this song with NetEase…')}</span>
        </button>
        {status && <p role="status">{labels[status]}</p>}
      </div>
    )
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
      {open && (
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
            <p>{cn('暂时没有更多资料', 'No additional details')}</p>
          )}
          {(status === 'failed' || (info?.partial && status !== 'loading')) && (
            <button type="button" onClick={() => retry((n) => n + 1)}>
              <Icon name="retryTrackInfo" />
              {cn('重试', 'Retry')}
            </button>
          )}
        </>
      )}
    </details>
  )
}
