import { useState } from 'react'
import type { BiliDetails, BiliRankEntry } from '../../../../shared/bili'
import { leaderRank } from '../../../../shared/chartLeaders'
import { localizedCount } from '../../../../shared/playCount'
import { Icon } from '../../ui/Controls'
import { rangeStyle } from '../../ui/Inputs'
import './BiliPanel.css'

const roles: Record<number, [string, string]> = {
  0: ['合作成员', 'Contributors'],
  1: ['演唱', 'Vocals'],
  2: ['作词', 'Lyrics'],
  3: ['作曲', 'Music'],
  4: ['编曲', 'Arrangement'],
  5: ['混音', 'Mixing'],
  7: ['封面', 'Artwork'],
  10: ['演奏', 'Performance'],
  11: ['乐器', 'Instruments'],
  127: ['投稿', 'Uploader']
}
const messages = {
  incomplete: ['部分曲目已失效或暂不可用，已保留可读取的曲目。', 'Some playlist entries are unavailable.'],
  archive: [
    '投稿页暂不可用，当前展示公开稿件索引中的作品。',
    'Showing the public archive while the uploads page is unavailable.'
  ],
  snapshot: [
    '投稿接口暂时受限，当前显示近 10 分钟内获取的同一排序和页码。',
    'Uploads are temporarily limited. Showing this page in the same order from the last 10 minutes.'
  ],
  archiveFiltered: [
    '当前展示公开稿件索引中已核实的作品，部分投稿暂无法确认。',
    'Showing verified public uploads only. Some contributions could not be confirmed.'
  ],
  seasonPreview: [
    '合集暂时只提供部分公开视频。',
    'Only a public selection of this collection is available.'
  ],
  excerpt: ['仅展示榜单公开的曲目摘录，完整歌单暂不可用。', 'Only the public selection is available.'],
  missing: ['已找到歌单，暂时无法读取曲目。', 'The playlist exists, but its tracks are unavailable.'],
  filtered: ['部分条目失效或暂不支持，已保留可用内容。', 'Some items are unavailable or unsupported.'],
  ranking: [
    '近期投稿暂不可用，当前仅展示分区排行。',
    'Recent uploads are unavailable. Showing the category chart.'
  ],
  recent: [
    '分区排行暂不可用，当前仅展示近期投稿。',
    'The category chart is unavailable. Showing recent uploads.'
  ],
  unavailable: ['暂时无法读取部分资料。', 'Some details are unavailable.']
}
function clock(time: number) {
  return Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0')
}
function Preview({ data, en }: { data: NonNullable<BiliDetails['preview']>; en: boolean }) {
  const [index, setIndex] = useState(0)
  const { images, columns, rows, times, ratio } = data
  const image = images[Math.floor(index / (columns * rows))]
  const x = index % columns,
    y = Math.floor(index / columns) % rows
  const title = en ? 'Video preview' : '视频预览'
  return (
    <div className="bili-preview">
      <div
        aria-hidden
        style={{
          aspectRatio: ratio,
          backgroundImage: 'url("' + image + '")',
          backgroundSize: columns * 100 + '% ' + rows * 100 + '%',
          backgroundPosition:
            (100 * x) / Math.max(1, columns - 1) + '% ' + (100 * y) / Math.max(1, rows - 1) + '%'
        }}
      />
      <label>
        {title} · {clock(times[index])}
        <input
          type="range"
          style={rangeStyle(index / Math.max(1, times.length - 1))}
          aria-label={title}
          aria-valuetext={clock(times[index])}
          min="0"
          max={times.length - 1}
          value={index}
          onChange={(e) => setIndex(e.currentTarget.valueAsNumber)}
        />
      </label>
    </div>
  )
}

export function ChartVideos({ entry, en, open }: {
  entry: BiliRankEntry
  en: boolean
  open: (id: string, title: string) => void
}) {
  const { title, mv, creation } = entry
  return (
    <div className="bili-actions">
      {mv && (
        <button className="pill" aria-label={'MV · ' + title} onClick={() => open(mv, title)}>
          <Icon name="videoInfo" size={15} />
          MV
        </button>
      )}
      {creation && (
        <button className="pill" aria-label={(en ? 'Related video' : '相关创作') + ' · ' + title}
          onClick={() => open(creation, title)}>
          <Icon name="relatedVideos" size={15} />
          {en ? 'Related video' : '相关创作'}
        </button>
      )}
      {!mv && !creation && <small>{en ? 'No linked video' : '暂无关联视频'}</small>}
    </div>
  )
}

export function BiliPanel({
  details: d,
  en,
  matches,
  open
}: {
  details: BiliDetails
  en: boolean
  matches: (value: string) => boolean
  open: (id: string, title: string) => void
}) {
  const l = en ? 1 : 0
  const metrics = [
    [en ? 'Plays' : '播放', d.plays],
    [en ? 'Likes' : '点赞', d.likes],
    [en ? 'Saves' : '收藏', d.saves],
    [en ? 'Comments' : '评论', d.replies]
  ] as const
  const entries = d.chart?.filter((t) => matches([t.title, t.singer, t.album, t.musicId].join(' ')))
  return (
    <section className="bili-info" aria-label={en ? 'Bilibili details' : '哔哩哔哩详情'}>
      {d.partial && <p role="status">{messages[d.partial][l]}</p>}
      {entries && (
        <>
          <h3>
            {en ? 'Chart tracks' : '上榜曲目'} · {entries.length}
          </h3>
          <ol className="bili-chart">
            {entries.map((t) => (
              <li key={t.musicId} data-leader={leaderRank(t.rank)}>
                <strong className="chart-place">{String(t.rank).padStart(2, '0')}</strong>
                <div>
                  <b>{t.title}</b>
                  <small>{[t.singer, t.album].filter(Boolean).join(' · ')}</small>
                </div>
                {t.heat != null && (
                  <small>
                    {en ? 'Heat ' : '热度 '}
                    {localizedCount(t.heat, en)}
                  </small>
                )}
                <ChartVideos entry={t} en={en} open={open} />
              </li>
            ))}
          </ol>
        </>
      )}
      {d.preview && <Preview data={d.preview} en={en} />}
      {metrics.some(([, n]) => n != null) && (
        <div className="bili-metrics">
          {metrics.map(
            ([label, n]) =>
              n != null && (
                <span key={label}>
                  {label} <b>{localizedCount(n, en)}</b>
                </span>
              )
          )}
        </div>
      )}
      {d.description && <p dir="auto">{d.description}</p>}
      {!!d.tags?.length && (
        <div className="bili-tags">
          {[...new Set(d.tags)].map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      )}
      {d.bgm && (
        <p>
          <b>{en ? 'Background music' : '背景音乐'}</b>　{d.bgm}
        </p>
      )}
      {!!d.subtitles?.length && (
        <p>
          {en ? 'Captions' : '字幕'}　{d.subtitles.join(' · ')}
        </p>
      )}
      {!!d.credits?.length && (
        <dl>
          {d.credits.map((group, i) => (
            <div key={i}>
              <dt>{(roles[group.role] || roles[0])[l]}</dt>
              <dd>{group.names.join(' / ')}</dd>
            </div>
          ))}
        </dl>
      )}
      {!!d.chapters?.length && (
        <details>
          <summary>
            {en ? 'Chapters' : '章节'} · {d.chapters.length}
          </summary>
          {d.chapters.map((t, i) => (
            <p key={i}>
              {clock(t.seconds)}　{t.title}
            </p>
          ))}
        </details>
      )}
      {!!d.episodes?.length && (
        <details>
          <summary>
            {en ? 'Videos in this collection' : '本合集视频'} · {d.episodes.length}
          </summary>
          <div className="bili-actions">
            {d.episodes.map((t) => (
              <button key={t.id} className="pill" onClick={() => open(t.id, t.title)}>
                {t.title}
              </button>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
