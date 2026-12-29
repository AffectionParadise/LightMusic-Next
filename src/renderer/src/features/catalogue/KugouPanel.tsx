import { KugouSheetFilters } from './KugouSheetFilters'
import { ListViewport } from '../../ui/ListViewport'
import { recall, useRecord } from '../../ui/browseMemory'
import { useState } from 'react'
import type { KugouDetails } from '../../../../shared/kugou'
import { leaderRank } from '../../../../shared/chartLeaders'
import { FilterField } from './FilterField'
import { ClearField } from '../../ui/Inputs'
import { SegmentNav } from '../../ui/SegmentNav'
import { DetailNavigation } from './DetailNavigation'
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
  const artist = ['artistId', 'kgRecentId', 'kgCollaboratorsId'].includes(kind)
  const videos = kind === 'artistVideosId' || kind === 'kgVideosId'
  const scores = kind === 'kgSheetsId'
  const albums = kind === 'artistAlbumsId' || kind === 'kgAlbumsId'
  const chart = kind === 'rankId' || kind === 'kgChartsId' || kind === 'kgPeriodId'
  useRecord('filter', 'online.KG.instruments', term, scores && /^(rank|rec)_[1-4]_\d+$/.test(term))
  useRecord('filter', 'online.KG.category', term, books && kind === 'kgBooksId' && /^\d+$/.test(term))
  useRecord('filter', 'online.KG.rank', term, books && kind === 'kgBooksId' && term.startsWith('rank_'))
  if (!books && !artist && !albums && !videos && !scores && !chart && !data) return null
  const tags = data?.tags
  const tagOptions = () =>
    tags?.map(({ id, name }) => (
      <option key={id} value={id}>{name}</option>
    ))
  const ranks = data?.bookRanks ?? []
  const shelf = term.startsWith('rank_') ? 'rank' : /^\d+$/.test(term) ? 'category' : term
  const chartKey = term.replace(/^(wave|physical_(?:week|month|year))_\d+$/, '$1')
  const changeChart = (key: string, label: string) =>
    open(/^\d+$/.test(key) ? 'rankId' : 'kgChartsId', key, label)
  const [author, tag] = term.split('_')
  const index = data?.index
  const peak = Math.max(1, ...(data?.trend || []).map((r) => r.score))
  const format = (n: number) => n.toLocaleString(en ? 'en' : 'zh-CN')
  const button = (dest: string, id: string, label: string) => (
    <button className="pill" type="button" onClick={() => open(dest, id, label)}>
      {label}
    </button>
  )
  const hasNavigation =
    chart &&
    (['67149', 'salesAll', '33911', 'wave', '44687', '141931'].includes(chartKey) ||
      /^(rings_|physical_)/.test(term) ||
      !!data?.chartIssues?.length ||
      !!data?.periods?.length)
  const extras = (
    <section className="kg-extras" aria-label={cn('酷狗音乐', 'KuGou Music')}>
      {scores && (
        <KugouSheetFilters term={term} en={en} data={data} open={open} tagOptions={tagOptions} button={button} />
      )}
      {kind === 'kgBooksId' && (
        <SegmentNav en={en}
          level="primary"
          label={cn('听书栏目', 'Audiobook sections')}
          value={shelf}
          disabled={ranks.length ? undefined : ['rank']}
          options={[
            ['category', cn('分类听书', 'Categories')],
            ['week', cn('本周新书', 'New this week')],
            ['daily', cn('每日书单', 'Daily picks')],
            ['rank', cn('听书榜单', 'Book charts')]
          ]}
          onChange={(id, label) => {
            const rank = id === 'rank' && (ranks.find((r) => r.id === recall('filter', 'online.KG.rank')) ?? ranks[0])
            const category = tags?.find((t) => t.id === recall('filter', 'online.KG.category'))?.id ?? '906'
            open('kgBooksId', rank ? rank.id : id === 'category' ? category : id, rank ? rank.name : label)
          }}
        />
      )}
      {books && (
        <div className="catalogue-filters">
          {kind === 'kgBooksId' && shelf === 'category' && !!tags?.length && (
            <FilterField label={cn('听书分类', 'Category')}>
              <select
                aria-label={cn('免费听书分类', 'Free audiobook category')}
                value={tags.some((t) => t.id === term) ? term : ''}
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
                {tagOptions()}
              </select>
            </FilterField>
          )}
          {kind === 'kgBooksId' && shelf === 'rank' && ranks.length > 0 && (
            <FilterField label={cn('听书榜单', 'Book charts')} size="wide">
              <SegmentNav en={en}
                label={cn('听书榜单', 'Book charts')}
                value={term}
                options={ranks.map(({ id, name }) => [id, name])}
                onChange={(id, name) => open('kgBooksId', id, name)}
              />
            </FilterField>
          )}
          {kind === 'kgBookSearch' && button('kgBooksId', '906', cn('免费听书', 'Free audiobooks'))}
          <FilterField label={cn('听书搜索', 'Find audiobooks')} size="query">
            <form
              className="catalogue-query"
              onSubmit={(e) => {
                e.preventDefault()
                if (query.trim())
                  open('kgBookSearch', query.trim(), cn('听书搜索', 'Audiobooks') + ' · ' + query.trim())
              }}
            >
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
          </FilterField>
        </div>
      )}
      {artist && (
        <SegmentNav en={en}
          label={cn('歌手作品', 'Artist catalogue')}
          value={kind}
          options={[
            ['artistId', cn('热门歌曲', 'Popular songs')],
            ['kgRecentId', cn('最新歌曲', 'Latest songs')],
            ['kgCollaboratorsId', cn('合作歌手', 'Collaborators')]
          ]}
          onChange={(dest, label) => open(dest, term, label)}
        />
      )}
      {albums && (
        <SegmentNav en={en}
          label={cn('专辑排序', 'Album order')}
          value={tag || 'all'}
          options={[
            ['all', cn('全部专辑', 'All albums')],
            ['1', cn('最新专辑', 'Latest albums')],
            ['3', cn('热门专辑', 'Popular albums')]
          ]}
          onChange={(id, label) =>
            id === 'all'
              ? open('artistAlbumsId', author, label)
              : open('kgAlbumsId', author + '_' + id, label)
          }
        />
      )}
      {videos && (
        <SegmentNav en={en}
          label={cn('视频分类', 'Video categories')}
          value={tag || 'all'}
          options={[
            ['all', cn('全部视频', 'All videos')],
            ['18', cn('官方', 'Official')],
            ['20', cn('现场', 'Live')],
            ['23', cn('饭制', 'Fan videos')],
            ['42419', cn('歌手发布', 'Artist uploads')]
          ]}
          onChange={(id, label) =>
            id === 'all'
              ? open('artistVideosId', author, label)
              : open('kgVideosId', author + '_' + id, label)
          }
        />
      )}
      {chart && (term === '44687' || term.startsWith('rings_')) && (
        <small>
          {cn(
            '另列酷狗铃声分类中可核实的原曲，按分类顺序排列。',
            'These separate categories list verified original songs in ringtone catalogue order.'
          )}
        </small>
      )}
      {data?.chartSize && (
        <small>
          {data.partial ? cn('仅首屏 · ', 'Preview · ') : ''}
          {data.chartSize + cn(' 个榜位', ' positions')}
        </small>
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
          <ol className="kg-chart-list">
            {data.excerpt.map((t) => (
              <li key={t.rank} value={t.rank} data-leader={leaderRank(t.rank)}>
                <strong className="chart-place">{String(t.rank).padStart(2, '0')}</strong>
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
          <ListViewport en={en} className="kg-history" tabIndex={0}>
            {data.trend.map((t) => (
              <div key={t.date}>
                <time dateTime={t.date}>{t.date}</time>
                <meter aria-label={t.date} value={t.score} max={peak} />
                <span>{format(t.score)}</span>
              </div>
            ))}
          </ListViewport>
        </details>
      )}
      {!!data?.charts?.length && (
        <details>
          <summary>{cn('上榜记录', 'Chart history')}</summary>
          <ListViewport en={en} className="kg-history" tabIndex={0}>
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
          </ListViewport>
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
    </section>
  )
  if (!hasNavigation) return extras
  return (
    <>
      <DetailNavigation>
        <div className="kg-chart-controls">
          {chart && ['67149', 'salesAll'].includes(chartKey) && (
            <SegmentNav en={en}
              label={cn('数字专辑销量', 'Digital album sales')}
              value={chartKey}
              options={[
                ['67149', cn('数字专辑日榜', 'Daily album sales')],
                ['salesAll', cn('数字专辑总榜', 'All-time album sales')]
              ]}
              onChange={changeChart}
            />
          )}
          {chart && ['33911', 'wave'].includes(chartKey) && (
            <SegmentNav en={en}
              label={cn('音乐榜单', 'Music charts')}
              value={chartKey}
              options={[
                ['33911', cn('由你榜', 'UNI Chart')],
                ['wave', cn('浪潮榜', 'Wave Chart')]
              ]}
              onChange={changeChart}
            />
          )}
          {chart && (term === '44687' || term.startsWith('rings_')) && (
            <SegmentNav en={en}
              label={cn('铃声榜单', 'Ringtone charts')}
              value={term}
              options={[
                ['44687', cn('铃声榜', 'Highlights')],
                ['rings_920', cn('热门铃声原曲', 'Popular ringtones')],
                ['rings_936', cn('来电铃声原曲', 'Call ringtones')],
                ['rings_932', cn('短信铃声原曲', 'Message tones')]
              ]}
              onChange={changeChart}
            />
          )}
          {chart && (term === '141931' || term.startsWith('physical_')) && (
            <SegmentNav en={en}
              label={cn('实体榜单', 'Physical sales')}
              value={chartKey}
              options={[
                ['141931', cn('实体商品榜', 'Highlights')],
                ['physical_week', cn('实体专辑周榜', 'Weekly physical albums')],
                ['physical_month', cn('实体专辑月榜', 'Monthly physical albums')],
                ['physical_year', cn('实体专辑年榜', 'Annual physical albums')]
              ]}
              onChange={changeChart}
            />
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
        </div>
      </DetailNavigation>
      {extras}
    </>
  )
}
