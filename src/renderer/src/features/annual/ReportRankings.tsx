import { useState } from 'react'
import { Disc3 } from 'lucide-react'
import type { ListeningReport } from '../../../../core/listening'
import { SegmentNav } from '../../ui/SegmentNav'
import { Choice } from '../../ui/Popups'
import { Icon as Glyph } from '../../ui/Controls'
import { useItemMenu } from '../../ui/useItemMenu'
import { Reveal } from '../../ui/Disclosure'
import { timeLabel } from './annualArt'
import { share, TopFive } from './ReportPatterns'
import { daysHeard, InsightTrack, type InsightActions } from './InsightTracks'
import { WeekdayDistribution } from './WeekdayDistribution'
import type { ReportBookmark } from './reportBookmark'

export function ReportRankings({
  report: r,
  bookmark,
  actions,
  coverOf,
  playTracks
}: {
  report: ListeningReport
  bookmark: ReportBookmark
  actions: InsightActions
  coverOf: (id: string) => string | undefined
  playTracks: (ids: string[], index: number) => void
}) {
  const { playable, visitHistory, en } = actions
  const t = (zh: string, eng: string) => (en ? eng : zh)
  const menu = useItemMenu()
  const [artists, setArtist] = useState(!!bookmark.artists)
  const tab = (next: boolean) => {
    bookmark.artists = next
    setArtist(next)
  }
  const [ranking, sort] = useState(bookmark.ranking ?? 'time')
  const [artistName, expandArtist] = useState(bookmark.artistName)
  const data = r.insights
  const patterns = data?.patterns
  const months = patterns?.months
  const options: ['time' | 'days' | 'months', string][] = [['time', t('总时长', 'Time')]]
  if (data && data.dayRange.min !== data.dayRange.max) options.push(['days', t('听歌天数', 'Days heard')])
  if (months) options.push(['months', t('跨月常听', 'Months heard')])
  const order = options.some(([key]) => key === ranking) ? ranking : 'time'
  const byDays = order === 'days'
  const byMonth = order === 'months'
  const tied = (byMonth ? months?.tied : byDays ? data?.dayRange.tied : 0) ?? 0
  const tracks = byMonth && months ? months.leaders : byDays && data ? data.dayLeaders : r.tracks
  const ids = tracks.map((row) => row.id).filter(playable)
  const play = (index: number) => playTracks(ids, index)
  return (
    <div className="annual-top">
      <div className="annual-heading">
        <SegmentNav
          en={en}
          label={t('收听排行', 'Listening charts')}
          value={artists ? 'artists' : 'tracks'}
          options={[
            ['tracks', t('单曲榜', 'Tracks')],
            ['artists', t('歌手榜', 'Artists')]
          ]}
          icons={[
            <Glyph key="tracks" name="trackRanking" size={15} cls="action-symbol" />,
            <Glyph key="artists" name="artistRanking" size={15} cls="action-symbol" />
          ]}
          onChange={(key) => tab(key === 'artists')}
        />
        {!artists && (
          <button className="annual-play" disabled={!ids.length} onClick={() => play(0)}>
            <Glyph name="chartPlay" />
            {t('播放榜单', 'Play top tracks')}
          </button>
        )}
        {artists && (
          <span>
            {r.artistCount} {t('组署名', r.artistCount === 1 ? 'artist' : 'artists')}
          </span>
        )}
      </div>
      <Reveal>
        {!artists && options.length > 1 && (
          <div className="annual-order">
            <SegmentNav
              en={en}
              label={t('单曲榜排序', 'Rank tracks by')}
              value={order}
              options={options}
              onChange={(key) => {
                bookmark.ranking = key
                sort(key)
              }}
            />
            <span>
              {tied > 1
                ? t(tied + ' 首并列第一', tied + ' tied for first')
                : byMonth
                  ? t('按年月去重', 'Distinct months')
                  : byDays
                    ? t('按日期去重', 'Distinct dates')
                    : t('按时长累计', 'Total time')}
            </span>
          </div>
        )}
      </Reveal>
      <ol>
        {(artists ? r.artists : tracks).map((row, i) => {
          const track = 'id' in row
          const monthTrack = track && byMonth ? months?.leaders[i] : undefined
          const monthLabel =
            monthTrack && monthTrack.months + t(' 个月', monthTrack.months === 1 ? ' month' : ' months')
          const days =
            track && data ? (monthTrack?.days ?? (byDays ? data.dayLeaders : data.timeLeaders)[i]?.days) : 0
          const credit = !track && patterns?.artists.find((a) => a.name === row.name)
          const expanded = !!credit && artistName === credit.name
          const toggle = () => {
            bookmark.artistName = !expanded && credit ? credit.name : undefined
            expandArtist(bookmark.artistName)
          }
          const index = track ? ids.indexOf(row.id) : -1
          const title = track ? row.title : row.name
          const itemKey = track ? 'track:' + row.id : 'artist:' + row.name
          const details = () => {
            bookmark.anchor = itemKey
            visitHistory?.({
              range: r.query,
              track: track ? row.id : undefined,
              artist: track ? undefined : row.name,
              total: row.ms
            })
          }
          const desc = track ? row.artist : row.count + t(' 首', row.count === 1 ? ' track' : ' tracks')
          const cover = track ? coverOf(row.id) : undefined
          const body = (
            <>
              <span className="annual-rank">{String(i + 1).padStart(2, '0')}</span>
              <span className="annual-tile">
                <Disc3 />
                {cover && (
                  <img
                    alt=""
                    loading="lazy"
                    src={cover}
                    onError={(e) => {
                      e.currentTarget.hidden = true
                    }}
                  />
                )}
              </span>
              <span className="annual-title">
                <b>{title}</b>
                <small>{desc}</small>
              </span>
              <span className="annual-length">
                {monthLabel ?? (byDays && !!days ? daysHeard(days, en) : timeLabel(row.ms, en))}
                {!!days && <small>{byDays ? timeLabel(row.ms, en) : daysHeard(days, en)}</small>}
              </span>
            </>
          )
          return (
            <li
              key={itemKey}
              className="annual-history-rank"
              onKeyDownCapture={(e) => {
                if (
                  expanded &&
                  e.key === 'Escape' &&
                  !e.defaultPrevented &&
                  e.currentTarget.contains(e.target as Node)
                ) {
                  e.stopPropagation()
                  toggle()
                  e.currentTarget.querySelector<HTMLButtonElement>('.artist-toggle')?.focus()
                }
              }}
              {...((track || visitHistory) && menu.bind(itemKey))}
            >
              {menu.render(itemKey, title, () => (
                <>
                  {track && (
                    <Choice icon="play" disabled={index < 0} click={() => play(index)}>
                      {t('播放', 'Play')}
                    </Choice>
                  )}
                  {visitHistory && (
                    <Choice icon="rangeHistory" click={details}>
                      {t('查看播放明细', 'View plays')}
                    </Choice>
                  )}
                </>
              ))}
              {track ? (
                <button
                  className="annual-row"
                  disabled={index < 0}
                  onClick={() => play(index)}
                  aria-label={
                    monthTrack
                      ? [
                          title,
                          desc,
                          monthLabel,
                          daysHeard(monthTrack.days, en),
                          timeLabel(row.ms, en)
                        ].join(' · ')
                      : undefined
                  }
                  data-tip={
                    index < 0
                      ? t('曲库中已无可播放版本', 'No playable version in your library')
                      : title + ' · ' + desc + (monthTrack ? ' · ' + timeLabel(row.ms, en) : '')
                  }
                >
                  {body}
                </button>
              ) : credit ? (
                <button
                  className="annual-row artist-toggle"
                  aria-expanded={expanded}
                  onClick={toggle}
                  data-tip={
                    title +
                    ' · ' +
                    (expanded ? t('收起代表曲', 'Hide top track') : t('展开代表曲', 'Show top track'))
                  }
                >
                  {body}
                  <Glyph name="down" size={14} />
                </button>
              ) : (
                <div className="annual-row" data-tip={title}>
                  {body}
                </div>
              )}
              {visitHistory && (
                <button
                  className="annual-history"
                  aria-label={t('查看播放明细', 'View plays') + ' · ' + title}
                  data-tip={t('查看播放明细', 'View plays')}
                  data-visit={itemKey}
                  onClick={details}
                >
                  <Glyph name="rangeHistory" size={16} />
                </button>
              )}
              {credit && (
                <Reveal className="artist-reveal">
                  {expanded && (
                    <InsightTrack
                      {...actions}
                      track={credit.lead}
                      anchor="credit"
                      caption={
                        (credit.tied > 1 ? t('并列代表曲', 'Joint top track') : t('代表曲', 'Top track')) +
                        ' · ' +
                        timeLabel(credit.lead.ms, en) +
                        ' · ' +
                        t('占该署名 ', 'Share ') +
                        share(credit.lead.ms, credit.ms)
                      }
                      drill={{ range: r.query }}
                    />
                  )}
                </Reveal>
              )}
            </li>
          )
        })}
      </ol>
      <Reveal>
        {!artists && patterns?.topFiveMs !== undefined && (
          <TopFive en={en} total={r.ms} ms={patterns.topFiveMs} />
        )}
      </Reveal>
      <Reveal>
        {artists && !r.artists.length && <p>{t('还没有标注歌手的曲目', 'No artist credits yet')}</p>}
      </Reveal>
      {r.daily.length >= 7 && <WeekdayDistribution report={r} bookmark={bookmark} {...actions} />}
    </div>
  )
}
