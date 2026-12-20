import { useState } from 'react'
import type { KugouDetails } from '../../../../shared/kugou'
import { ClearField } from '../../ui/Inputs'
import './kugou.css'

type Props = {
  kind: string
  term: string
  data?: KugouDetails
  en: boolean
  open: (kind: string, term: string, title: string) => void
}

export function KugouPanel({ kind, term, data, en, open }: Props) {
  const [query, setQuery] = useState(kind === 'kgBookSearch' ? term : '')
  const cn = (zh: string, english: string) => (en ? english : zh)
  const books = kind === 'kgBooksId' || kind === 'kgBookSearch'
  const artist = kind === 'artistId' || kind === 'kgRecentId'
  const videos = kind === 'artistVideosId' || kind === 'kgVideosId'
  const scores = kind === 'kgSheetsId'
  const albums = kind === 'artistAlbumsId' || kind === 'kgAlbumsId'
  if (!books && !artist && !albums && !videos && !scores && !data) return null
  const [mode, instrument, genre] = term.split('_')
  const scoreTitle = cn('曲谱目录', 'Sheet music')
  const score = (value: string) => open('kgSheetsId', value, scoreTitle)
  const [author, tag] = term.split('_')
  const index = data?.index
  const peak = Math.max(1, ...(data?.trend || []).map((r) => r.score))
  const format = (n: number) => n.toLocaleString(en ? 'en' : 'zh-CN')
  const button = (dest: string, id: string, label: string, selected = false) => (
    <button
      className="pill"
      type="button"
      key={dest + id}
      aria-pressed={selected || undefined}
      disabled={selected}
      onClick={() => open(dest, id, label)}
    >
      {label}
    </button>
  )
  return (
    <section className="kg-extras" aria-label={cn('酷狗音乐', 'KuGou Music')}>
      {scores && (
        <div className="kg-score-tabs">
          {button('kgSheetsId', 'rank_1_0', cn('按乐器找谱', 'Instruments'), mode !== 'pick')}
          {[
            ['2', cn('精选谱单', 'Selections')],
            ['3', cn('钢琴教材', 'Piano courses')],
            ['4', cn('古典钢琴', 'Classical piano')]
          ].map(([id, label]) =>
            button(
              'kgSheetsId',
              'pick_' + id + '_0',
              label,
              mode === 'pick' && instrument === id && genre === '0'
            )
          )}
        </div>
      )}
      {scores && mode === 'pick' && !!data?.collections?.length && (
        <>
          <small>
            {instrument === '3'
              ? cn('仅提供教材目录。', 'Course titles only.')
              : cn(
                  '查看来源列出的示例曲目。谱面按歌曲单独核验。',
                  'Sample recordings only. Score access varies by song.'
                )}
          </small>
          <div className="kg-score-groups">
            {data.collections.map((c) => (
              <article key={c.id}>
                <strong>{c.title}</strong>
                {c.info && <p>{c.info}</p>}
                {genre === '0' && !!c.sample.length && (
                  <>
                    <ol>
                      {c.sample.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                    {button(
                      'kgSheetsId',
                      'pick_' + instrument + '_' + c.id,
                      cn('查看示例曲目', 'View songs')
                    )}
                  </>
                )}
              </article>
            ))}
          </div>
        </>
      )}
      {scores && mode !== 'pick' && (
        <>
          {button(
            'kgSheetsId',
            'rank_' + instrument + '_' + genre,
            cn('曲谱榜', 'Top scores'),
            mode === 'rank'
          )}
          {button(
            'kgSheetsId',
            'rec_' + instrument + '_' + genre,
            cn('推荐曲谱', 'Featured scores'),
            mode === 'rec'
          )}
          <select
            aria-label={cn('乐器', 'Instrument')}
            value={instrument}
            onChange={(e) => score(mode + '_' + e.target.value + '_' + genre)}
          >
            <option value="1">{cn('吉他', 'Guitar')}</option>
            <option value="2">{cn('尤克里里', 'Ukulele')}</option>
            <option value="3">{cn('钢琴', 'Piano')}</option>
            <option value="4">{cn('简谱', 'Numbered notation')}</option>
          </select>
          {!!data?.tags?.length && (
            <select
              aria-label={cn('曲谱风格', 'Score genre')}
              value={genre}
              onChange={(e) => score(mode + '_' + instrument + '_' + e.target.value)}
            >
              <option value="0">{cn('全部风格', 'All genres')}</option>
              {data.tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <small>
            {cn(
              '点击歌名旁的曲谱按钮查看版本，部分曲谱可预览片段。',
              'Use the score button by the song title to view editions and available excerpts.'
            )}
          </small>
        </>
      )}
      {kind === 'kgBooksId' && (
        <>
          {!!data?.tags?.length && (
            <select
              aria-label={cn('免费听书分类', 'Free audiobook category')}
              value={data.tags.some((t) => t.id === term) ? term : ''}
              onChange={(e) =>
                open(
                  'kgBooksId',
                  e.target.value,
                  cn('免费听书', 'Free audiobooks') + ' · ' + e.target.selectedOptions[0].text
                )
              }
            >
              <option value="" disabled>
                {cn('免费听书分类', 'Free audiobook category')}
              </option>
              {data.tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          {button('kgBooksId', 'week', cn('本周新书', 'New this week'), term === 'week')}
          {button('kgBooksId', 'daily', cn('每日书单', 'Daily picks'), term === 'daily')}
          {data?.bookRanks?.map((t) => button('kgBooksId', t.id, t.name, term === t.id))}
        </>
      )}
      {books && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (query.trim())
              open('kgBookSearch', query.trim(), cn('听书搜索', 'Audiobooks') + ' · ' + query.trim())
          }}
        >
          {kind === 'kgBookSearch' && button('kgBooksId', '906', cn('免费听书', 'Free audiobooks'))}
          <ClearField
            searchIcon="search"
            clearLabel={cn('清空搜索', 'Clear search')}
            maxLength={120}
            aria-label={cn('书名或主播', 'Title or narrator')}
            placeholder={cn('书名或主播', 'Title or narrator')}
            value={query}
            change={setQuery}
          />
          <button className="pill" disabled={!query.trim()} type="submit">
            {cn('搜索听书', 'Search audiobooks')}
          </button>
        </form>
      )}
      {artist && (
        <>
          {button('artistId', term, cn('热门歌曲', 'Popular songs'), kind === 'artistId')}
          {button('kgRecentId', term, cn('最新歌曲', 'Latest songs'), kind === 'kgRecentId')}
          {button('kgCollaboratorsId', term, cn('合作歌手', 'Collaborators'))}
        </>
      )}
      {albums && (
        <>
          {button('kgAlbumsId', author + '_1', cn('最新专辑', 'Latest albums'), tag === '1')}
          {button('kgAlbumsId', author + '_3', cn('热门专辑', 'Popular albums'), tag === '3')}
        </>
      )}
      {videos && (
        <>
          {button('artistVideosId', author, cn('全部视频', 'All videos'), !tag)}
          {[
            ['18', cn('官方', 'Official')],
            ['20', cn('现场', 'Live')],
            ['23', cn('饭制', 'Fan videos')],
            ['42419', cn('歌手发布', 'Artist uploads')]
          ].map(([id, label]) => button('kgVideosId', author + '_' + id, label, id === tag))}
        </>
      )}
      {!!data?.unavailable && (
        <div role="status">
          {en
            ? data.unavailable + ' unavailable entries in the loaded pages'
            : (kind === 'rankId' || data.special ? '已加载的榜单中有 ' : '已加载的歌单中有 ') +
              data.unavailable +
              ' 个位置暂不可用'}
          {!!data.unavailablePositions?.length && (
            <details>
              <summary>
                {cn(
                  kind === 'rankId' || data.special ? '查看原榜位' : '查看原歌单序号',
                  'Show original positions'
                )}
              </summary>
              <p>{data.unavailablePositions.join(en ? ', ' : '、')}</p>
            </details>
          )}
        </div>
      )}
      {(data?.special === 'salesDay' || data?.special === 'salesAll') && (
        <>
          {button('rankId', '67149', cn('数字专辑日榜', 'Daily album sales'), data.special === 'salesDay')}
          {button(
            'kgChartsId',
            'salesAll',
            cn('数字专辑总榜', 'All-time album sales'),
            data.special === 'salesAll'
          )}
        </>
      )}
      {(data?.special === 'uni' || data?.special === 'wave') && (
        <>
          {button('rankId', '33911', cn('由你榜', 'UNI Chart'), data.special === 'uni')}
          {button(
            'kgChartsId',
            'wave',
            cn('浪潮榜', 'Wave Chart'),
            data.special === 'wave' && term === 'wave'
          )}
        </>
      )}
      {!!data?.chartIssues?.length && (
        <select
          value={data.chartIssue}
          aria-label={cn('榜单期号', 'Chart issue')}
          onChange={(e) => open('kgChartsId', e.target.value, e.target.selectedOptions[0].text)}
        >
          {data.chartIssues.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      {data?.chartSize && (
        <small>
          {data.partial ? cn('仅首屏 · ', 'Preview · ') : ''}
          {data.chartSize + cn(' 个榜位', ' positions')}
        </small>
      )}
      {(data?.special === 'ringtones' || data?.special === 'ringSongs') && (
        <>
          {[
            ['920', cn('热门铃声原曲', 'Popular ringtones')],
            ['936', cn('来电铃声原曲', 'Call ringtones')],
            ['932', cn('短信铃声原曲', 'Message tones')]
          ].map(([id, label]) => button('kgChartsId', 'rings_' + id, label, term === 'rings_' + id))}
          <small>
            {cn(
              '另列酷狗铃声分类中可核实的原曲，按分类顺序排列。',
              'These separate categories list verified original songs in ringtone catalogue order.'
            )}
          </small>
        </>
      )}
      {(data?.special === 'merchandise' || data?.physical) && (
        <>
          {button(
            'kgChartsId',
            'physical_week',
            cn('实体专辑周榜', 'Weekly physical albums'),
            data.physical === 'week'
          )}
          {button(
            'kgChartsId',
            'physical_month',
            cn('实体专辑月榜', 'Monthly physical albums'),
            data.physical === 'month'
          )}
          {button(
            'kgChartsId',
            'physical_year',
            cn('实体专辑年榜', 'Annual physical albums'),
            data.physical === 'year'
          )}
        </>
      )}
      {data?.excerpt && (
        <div>
          <strong>
            {data.physical
              ? cn('腾讯音乐实体专辑榜', 'Tencent Music physical albums')
              : data.special === 'ringtones'
                ? cn('铃声榜摘要', 'Ringtone highlights')
                : cn('实体商品榜摘要', 'Merchandise highlights')}
          </strong>
          <span>{cn(' · 仅展示来源公开的名称', ' · Public listings only')}</span>
          <ol>
            {data.excerpt.map((t) => (
              <li key={t.rank} value={t.rank}>
                {[t.name, t.by].filter(Boolean).join(' · ')}
              </li>
            ))}
          </ol>
        </div>
      )}
      {index && (
        <>
          <strong>
            {cn('音乐指数', 'Music index')} {format(index.score)}
          </strong>
          <time dateTime={index.date}>{index.date}</time>
          {!!index.rank && (
            <span>
              {cn('排名', 'Rank')} {format(index.rank)}
            </span>
          )}
          {index.listeners != null && (
            <span>
              {cn('累计听众', 'Total listeners')} {format(index.listeners)}
            </span>
          )}
          {index.increase != null && (
            <span>
              {cn('新增听众', 'New listeners')} {format(index.increase)}
            </span>
          )}
        </>
      )}
      {data?.dynamicCover && <span>{cn('原站提供动态封面', 'Animated cover on KuGou')}</span>}
      {!!data?.trend?.length && (
        <details>
          <summary>{cn('音乐指数趋势', 'Music index history')}</summary>
          <div className="kg-history" tabIndex={0}>
            {data.trend.map((t) => (
              <div key={t.date}>
                <time dateTime={t.date}>{t.date}</time>
                <meter aria-label={t.date} value={t.score} max={peak} />
                <span>{format(t.score)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
      {!!data?.charts?.length && (
        <details>
          <summary>{cn('上榜记录', 'Chart history')}</summary>
          <div className="kg-history" tabIndex={0}>
            {data.charts.map((c) => (
              <div key={c.id}>
                <span>{c.name}</span>
                <span>
                  {cn('最高排名 ', 'Peak ')}
                  {format(c.highest)}
                </span>
                <span>
                  {cn('上榜次数 ', 'Appearances ')}
                  {format(c.times)}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
      {data?.downloadTiers && (
        <span>
          {data.downloadTiers.length
            ? cn('来源显示可下载 ', 'Listed for download · ') +
              data.downloadTiers.join(' / ') +
              cn('，下载时复核', ' · Checked again on download')
            : cn('来源未列出可下载音质', 'No downloadable quality listed')}
        </span>
      )}
      {data?.issue && <strong>{data.issue}</strong>}
      {data?.intro && (
        <details>
          <summary>{cn('榜单简介', 'About this chart')}</summary>
          <p>{data.intro}</p>
        </details>
      )}
      {!!data?.periods?.length && (
        <select
          value=""
          aria-label={cn('切换期号', 'Change issue')}
          onChange={(e) => open('kgPeriodId', e.target.value, e.target.selectedOptions[0].text)}
        >
          <option value="" disabled>
            {cn('切换期号', 'Change issue')}
          </option>
          {data.periods.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
    </section>
  )
}
