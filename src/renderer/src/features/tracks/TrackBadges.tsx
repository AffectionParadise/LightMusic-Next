import type { CSSProperties } from 'react'
import { audioLevels, audioNames, qualityInfo, qualityMarks, type AudioLevel } from '../../../../shared/quality'
import { channels } from '../../../../shared/sources'
import type { Track } from '../../../../shared/model'

// Keep the paths and original colors of TrackBadges, including the light variants.
const badges = import.meta.glob<string>('../../../../../resources/icon/{source,format,quality}/**/*.svg', {
  eager: true,
  import: 'default',
  query: '?inline'
})
// Pseudo-elements keep the native option text intact for keyboard search.
export function sourceIcon(source: string, group: 'source' | 'quality' = 'source') {
  const file = source.toLowerCase() + '.svg'
  const dir = '../../../../../resources/icon/' + group + '/'
  const icon = badges[dir + file]
  if (!icon) return
  return {
    '--source-icon': 'url("' + icon + '")',
    '--source-light': 'url("' + (badges[dir + 'light/' + file] || icon) + '")'
  } as CSSProperties
}
function Mark({
  group,
  name,
  label
}: {
  group: 'source' | 'format' | 'quality'
  name: string
  label: string
}) {
  const dir = '../../../../../resources/icon/' + group + '/'
  const file = name.toLowerCase().replace(/^\./, '') + '.svg'
  const dark = badges[dir + file]
  if (!dark) return <span className="unknown-mark">{label}</span>
  return (
    <span
      className="track-mark"
      data-quality={group === 'quality' ? name : undefined}
      role="img"
      aria-label={label}
      data-tip={label}
    >
      <img src={dark} alt="" />
      <img src={badges[dir + 'light/' + file] || dark} alt="" />
    </span>
  )
}

export function SourceBadge({ source = 'local', en }: { source?: string; en: boolean }) {
  if (source === 'ALL') return null
  const label =
    source === 'local'
      ? en
        ? 'Local music'
        : '本地音乐'
      : Object.hasOwn(channels, source)
        ? channels[source as keyof typeof channels]
        : source
  return <Mark group="source" name={source} label={label} />
}

export function PreferredQuality({ level, en }: { level: AudioLevel; en: boolean }) {
  const index = audioLevels.indexOf(level)
  const name = audioNames[index][en ? 1 : 0]
  return (
    <>
      <Mark group="quality" name={qualityMarks[index]} label={level === 'hires' ? 'Hi-Res' : name} />
      {name}
    </>
  )
}

export function QualityBadge({
  track,
  quality,
  en,
  probe = false,
  download = false
}: {
  track: Partial<Track>
  quality?: string
  en: boolean
  probe?: boolean
  download?: boolean
}) {
  if (track.video) return null
  const info = qualityInfo(track, quality)
  if (!info) {
    const label = en ? 'Audio quality unknown' : '音质未知'
    return (
      <span
        className="quality-unknown"
        data-quality="unknown"
        data-tip={label}
        role="img"
        aria-label={label}
      >
        {en ? 'Quality –' : '音质 –'}
      </span>
    )
  }
  const { tier, origin } = info
  const meaning = {
    playing: probe
      ? ['实际检测', 'Measured']
      : download
        ? ['下载音质', 'Download']
        : ['当前播放', 'Playing'],
    catalogue: ['音源标注的最高音质', 'Highest listed quality'],
    previous: ['上次播放', 'Last playback'],
    file: ['本地文件', 'Local file'],
    estimated: ['根据文件大小和时长估算', 'Estimated from file size and duration']
  }[origin][en ? 1 : 0]
  const detail = origin === 'playing' ? quality : origin === 'previous' ? track.lastQuality : undefined
  const name = audioNames[qualityMarks.indexOf(tier)][en ? 1 : 0]
  const title =
    tier === 'hr'
      ? 'Hi-Res'
      : tier === 'atmosphere' || tier === 'master'
        ? name
        : tier.toUpperCase() + ' · ' + name
  return <Mark group="quality" name={tier} label={[title, meaning, detail].filter(Boolean).join(' · ')} />
}

export function TrackBadges({
  track,
  quality,
  en,
  playMv
}: {
  track: Track
  quality?: string
  en: boolean
  playMv?: () => void
}) {
  // Only show resolved formats for online tracks.
  const resolved = quality?.split(' · ')[0]
  const format = track.source
    ? resolved && /^[a-z0-9]{2,5}$/i.test(resolved)
      ? resolved
      : ''
    : track.format
  return (
    <span className="track-badges">
      <SourceBadge source={track.source} en={en} />
      <QualityBadge track={track} quality={quality} en={en} />
      {track.mvId && !track.video && playMv && (
        <button
          className="bound-mv"
          title={en ? 'Play linked MV' : '播放歌曲 MV'}
          aria-label={(en ? 'Play linked MV · ' : '播放歌曲 MV · ') + track.title}
          onClick={(event) => {
            event.stopPropagation()
            playMv()
          }}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <svg width="9" height="10" viewBox="0 0 9 10" fill="currentColor" aria-hidden="true">
            <path d="M1 1v8l7-4z" />
          </svg>
          MV
        </button>
      )}
      {format && <Mark group="format" name={format} label={format} />}
      {track.missing && <span className="missing-mark">{en ? 'Missing' : '文件丢失'}</span>}
      {track.catalogueMatch && track.source === 'BI' && (
        <span
          title={
            en
              ? 'Playlist unavailable. Only tracks listed on the chart are shown.'
              : '完整歌单暂不可用，仅展示排行榜列出的曲目'
          }
        >
          {en ? 'Chart selection' : '榜单节选'}
        </span>
      )}
      {track.catalogueMatch && track.source !== 'BI' && (
        <span
          title={
            en
              ? 'Matched in public listings. Results may be incomplete.'
              : '仅在公开目录中匹配，可能未列出全部曲目'
          }
        >
          {en ? 'Catalogue match' : '目录匹配'}
        </span>
      )}
      {track.suggestion && <span>{en ? 'Suggestion' : '联想结果'}</span>}
    </span>
  )
}

export function PlayingMark({ playing }: { playing: boolean }) {
  return (
    <span aria-hidden="true" className={'playing-mark' + (playing ? ' moving' : '')}>
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}
