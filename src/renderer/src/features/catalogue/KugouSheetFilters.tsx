import { recall } from '../../ui/browseMemory'
import type { KugouDetails } from '../../../../shared/kugou'
import { FilterField } from './FilterField'
import { SegmentNav } from '../../ui/SegmentNav'

type Props = {
  term: string
  en: boolean
  data?: KugouDetails
  tagOptions: () => React.ReactNode
  button: (dest: string, id: string, label: string) => React.ReactNode
  open: (kind: string, term: string, title: string) => void
}

export function KugouSheetFilters({ term, en, data, open, tagOptions, button }: Props) {
  const tags = data?.tags
  const cn = (zh: string, english: string) => en ? english : zh
  const [mode, instrument, genre] = term.split('_')
  const scoreTitle = cn('曲谱目录', 'Sheet music')
  const score = (value: string) => open('kgSheetsId', value, scoreTitle)
  return (
    <>
      <SegmentNav en={en}
        level="primary"
        label={cn('曲谱分类', 'Sheet music sections')}
        value={mode === 'pick' ? instrument : 'instruments'}
        onReselect={
          mode === 'pick' && genre !== '0' ? () => score('pick_' + instrument + '_0') : undefined
        }
        options={[
          ['instruments', cn('按乐器找谱', 'Instruments')],
          ['2', cn('精选谱单', 'Selections')],
          ['3', cn('钢琴教材', 'Piano courses')],
          ['4', cn('古典钢琴', 'Classical piano')]
        ]}
        onChange={(id) => {
          const prior = recall('filter', 'online.KG.instruments') ?? ''
          const instrument = /^(rank|rec)_[1-4]_\d+$/.test(prior) ? prior : 'rank_1_0'
          score(id === 'instruments' ? instrument : 'pick_' + id + '_0')
        }}
      />
      {mode === 'pick' && !!data?.collections?.length && (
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
      {mode !== 'pick' && (
        <>
          <div className="catalogue-filters">
            <FilterField label={cn('曲谱排序', 'Score order')} size="switch">
              <SegmentNav en={en}
                label={cn('曲谱排序', 'Score order')}
                value={mode}
                options={[
                  ['rank', cn('曲谱榜', 'Top scores')],
                  ['rec', cn('推荐曲谱', 'Featured scores')]
                ]}
                onChange={(id) => score(id + '_' + instrument + '_' + genre)}
              />
            </FilterField>
            <FilterField label={cn('乐器', 'Instrument')}>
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
            </FilterField>
            {!!tags?.length && (
              <FilterField label={cn('曲谱风格', 'Score genre')}>
                <select
                  aria-label={cn('曲谱风格', 'Score genre')}
                  value={genre}
                  onChange={(e) => score(mode + '_' + instrument + '_' + e.target.value)}
                >
                  <option value="0">{cn('全部风格', 'All genres')}</option>
                  {tagOptions()}
                </select>
              </FilterField>
            )}
          </div>
          <small>
            {cn(
              '点击歌名旁的曲谱按钮查看版本，部分曲谱可预览片段。',
              'Use the score button by the song title to view editions and available excerpts.'
            )}
          </small>
        </>
      )}
    </>
  )
}
