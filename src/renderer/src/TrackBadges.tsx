import type { CSSProperties } from 'react'
import { qualityMark, qualityMarks, audioNames } from '../../shared/quality'
import { channels } from '../../shared/sources'
import type { Track } from '../../shared/model'

// Keep the paths and original colors of TrackBadges, including the light variants.
const badges = import.meta.glob<string>('../../../resources/icon/{source,format,quality}/**/*.svg', {
  eager: true,
  import: 'default',
  query: '?inline'
})
// Pseudo-elements keep the native option text intact for keyboard search.
export function sourceIcon(source: string, group: 'source' | 'quality' = 'source') {
  const file = source.toLowerCase() + '.svg'
  const dir = '../../../resources/icon/' + group + '/'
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
  const dir = '../../../resources/icon/' + group + '/'
  const file = name.toLowerCase().replace(/^\./, '') + '.svg'
  const dark = badges[dir + file]
  if (!dark) return <span className="unknown-mark">{label}</span>
  return (
    <span className="track-mark" role="img" aria-label={label} data-tip={label}>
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

export function QualityBadge({ track, quality, en }: { track: Track; quality?: string; en: boolean }) {
  const tier = qualityMark(track, quality)
  if (!tier) return null
  return (
    <Mark
      group="quality"
      name={tier}
      label={tier.toUpperCase() + ' · ' + audioNames[qualityMarks.indexOf(tier)][en ? 1 : 0]}
    />
  )
}

export function TrackBadges({ track, quality, en }: { track: Track; quality?: string; en: boolean }) {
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
      {format && <Mark group="format" name={format} label={format} />}
      {track.missing && <span className="missing-mark">{en ? 'Missing' : '文件丢失'}</span>}
      {track.restricted && <span>{en ? 'Authorization required' : '需授权'}</span>}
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
