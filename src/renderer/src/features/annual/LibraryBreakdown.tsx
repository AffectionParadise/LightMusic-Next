import { useState } from 'react'
import type { LibraryDimension, ListeningLibrary } from '../../../../core/listeningLibrary'
import { SegmentNav } from '../../ui/SegmentNav'
import { sourceName } from '../history/useHistory'
import type { ReportBookmark } from './AnnualReport'
import { timeLabel } from './annualArt'
import { share } from './ReportPatterns'
import { ReportPanel, TimeBar, type PanelControls } from './ReportPanel'

type Props = {
  library?: ListeningLibrary
  total: number
  bookmark: ReportBookmark
  en: boolean
  controls: PanelControls
}

const tempos: Record<string, string> = {
  low: '< 80',
  '80': '80–99',
  '100': '100–119',
  '120': '120–139',
  high: '≥ 140'
}

export function LibraryBreakdown({ library, total, bookmark, en, controls }: Props) {
  const [view, select] = useState<LibraryDimension>(bookmark.libraryView ?? 'genre')
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const notes = {
    album: t(
      '按来源和发行编号区分专辑。缺少编号时，可在播放明细统计中按专辑名查看。',
      'Albums use platform and release ID. For missing IDs, see Album name in Playback insights.'
    ),
    genre: t(
      '每首曲目只取第一个曲风标签，避免重复计算。',
      'Only the first genre tag counts for each track.'
    ),
    decade: t(
      '按发行年份分组，缺少年份的曲目单列。',
      'Grouped by release year. Missing years are shown separately.'
    ),
    tempo: t(
      '按曲目的每分钟节拍数分组，与播放倍速无关。',
      'Uses the track tempo in beats per minute, independent of playback speed.'
    ),
    liked: t(
      '按现在的收藏状态计算，无法确定听歌时是否已收藏。',
      'Uses favorites as they are now. The status at playback is unknown.'
    )
  }
  const data = library?.[view]
  const label = ({
    name,
    other,
    source,
    releaseId
  }: ListeningLibrary[LibraryDimension]['groups'][number]) => {
    if (other) return t('其他', 'Other')
    switch (view) {
      case 'album':
        return (
          (name || t('未命名专辑', 'Untitled album')) + ' · ' + sourceName(source!, en) + ' #' + releaseId
        )
      case 'decade':
        return name + t(' 年代', 's')
      case 'tempo':
        return tempos[name] + ' BPM'
      case 'liked':
        return name === 'yes' ? t('已收藏', 'In favorites') : t('未收藏', 'Not in favorites')
      default:
        return name
    }
  }
  return (
    <ReportPanel
      kind="library"
      en={en}
      heading={t('曲库分布', 'Library breakdown')}
      note={t('按当前曲库信息统计', 'Based on the current library')}
      controls={controls}
      error={
        controls.failed
          ? t(
              '未能读取曲库分布，仍可查看汇总。',
              'Could not load the breakdown. Totals are still available.'
            )
          : undefined
      }
    >
      <SegmentNav
        label={t('曲库分组', 'Group library by')}
        en={en}
        value={view}
        options={[
          ['genre', t('曲风', 'Genre')],
          ['album', t('专辑', 'Album')],
          ['decade', t('年代', 'Decade')],
          ['tempo', t('速度', 'Tempo')],
          ['liked', t('收藏', 'Favorites')]
        ]}
        onChange={(key) => {
          bookmark.libraryView = key
          select(key)
        }}
      />
      {data ? (
        <div className="library-distribution">
          <div>
            <strong>{t('已知时长', 'Known time')}</strong>
            <div className="play-sample">
              <b>{share(data.knownMs, total)}</b>
              <span>
                {data.knownMs ? timeLabel(data.knownMs, en) : t('0 分钟', '0 min')} / {timeLabel(total, en)}
              </span>
            </div>
            <p>{notes[view]}</p>
            <p>
              {t(
                '各项占本期总时长的比例，包含仅有汇总的记录。',
                'Shares use all credited time, including totals without play details.'
              )}
            </p>
          </div>
          <ul className="report-bars">
            {data.groups.map((row) => (
              <TimeBar
                key={JSON.stringify([view, row.source, row.releaseId, row.name, row.other])}
                label={label(row)}
                ms={row.ms}
                total={total}
                en={en}
              />
            ))}
            {data.knownMs < total && (
              <TimeBar label={t('未知', 'Unknown')} ms={total - data.knownMs} total={total} en={en} />
            )}
          </ul>
        </div>
      ) : (
        <p role="status">{t('正在整理曲库信息…', 'Reading library…')}</p>
      )}
    </ReportPanel>
  )
}
