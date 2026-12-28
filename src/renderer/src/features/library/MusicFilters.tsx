import type { Shared } from '../../lib/appContract'
import type { MusicState } from './useMusic'
import type { MusicFilter } from '../../../../core/localMusic'
import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { type MusicValidation, MusicNumber, useMusicValidation } from './MusicFields'
import { useMemo, useState } from 'react'
import { ListViewport } from '../../ui/ListViewport'

export type MusicProps = Shared & {
  music: MusicState
  reset: () => void
  search: (value: string) => void
  query: string
}
export const criteria = (en: boolean): [keyof MusicFilter, string, [string, string][]?][] => [
  [
    'quality',
    en ? 'Quality' : '音质',
    [
      ['lossless', en ? 'Lossless' : '无损'],
      ['hires', 'Hi-Res'],
      ['lossy', en ? 'Lossy' : '有损']
    ]
  ],
  ['format', en ? 'Format' : '格式', []],
  ['genre', en ? 'Genre' : '流派', []],
  [
    'media',
    en ? 'Media' : '媒体',
    [
      ['audio', en ? 'Audio' : '音频'],
      ['video', en ? 'Video' : '视频']
    ]
  ],
  [
    'cover',
    en ? 'Artwork' : '封面',
    [
      ['yes', en ? 'Has artwork' : '有封面'],
      ['no', en ? 'No artwork' : '无封面']
    ]
  ],
  [
    'lyrics',
    en ? 'Local lyrics' : '本地歌词',
    [
      ['any', en ? 'Present' : '有歌词'],
      ['none', en ? 'Missing' : '未找到'],
      ['embedded', en ? 'Embedded only' : '仅内嵌'],
      ['sidecar', en ? 'Sidecar only' : '仅同名文件'],
      ['both', en ? 'Both' : '两者都有']
    ]
  ],
  [
    'state',
    en ? 'File' : '文件状态',
    [
      ['ok', en ? 'Not marked missing' : '未标为失效'],
      ['missing', en ? 'Unavailable' : '失效文件']
    ]
  ],
  [
    'played',
    en ? 'Library' : '收听记录',
    [
      ['liked', en ? 'Favorites' : '已收藏'],
      ['yes', en ? 'In history' : '在播放历史中'],
      ['no', en ? 'Outside history' : '不在播放历史中']
    ]
  ],
  [
    'tags',
    en ? 'Information' : '资料',
    [
      ['incomplete', en ? 'Incomplete tags' : '标签不全'],
      ['matched', en ? 'Online additions' : '在线补全'],
      ['unchecked', en ? 'Lyrics unchecked' : '歌词未检查']
    ]
  ],
  ['yearFrom', en ? 'From year' : '起始年份'],
  ['yearTo', en ? 'To year' : '结束年份'],
  ['min', en ? 'Min length (s)' : '最短时长（秒）'],
  ['max', en ? 'Max length (s)' : '最长时长（秒）'],
  ['minBpm', en ? 'Min BPM' : '最低 BPM'],
  ['maxBpm', en ? 'Max BPM' : '最高 BPM']
]
export function MusicChips({ music, en, reset }: MusicProps) {
  const active = criteria(en).filter(([key]) => music.conditions[key])
  return (
    <Reveal>
      {!!active.length && (
        <div className="music-chips">
          {active.map(([key, title, opts]) => {
            const value = music.conditions[key]
            const label = title + ' · ' + (opts?.find(([id]) => id === value)?.[1] || value)
            const remove = (en ? 'Remove filter · ' : '移除筛选 · ') + label
            return (
              <button
                key={key}
                aria-label={remove}
                data-tip={remove}
                onClick={() => {
                  music.setConditions({ ...music.conditions, [key]: '' })
                  reset()
                }}
              >
                <span>{label}</span>
                <Icon name="removeFilter" size={12} />
              </button>
            )
          })}
          <button
            onClick={() => {
              music.setConditions({})
              reset()
            }}
          >
            <Icon name="clearFilters" size={15} />
            {en ? 'Clear filters' : '清除筛选'}
          </button>
        </div>
      )}
    </Reveal>
  )
}
export function FilterFields({
  music,
  en,
  draft,
  update,
  validation
}: {
  music: MusicState
  en: boolean
  draft: MusicFilter
  update: (f: MusicFilter) => void
  validation: MusicValidation
}) {
  const choices = useMemo(() => {
    const values = (id: 'genre' | 'format') =>
      [
        ...new Set(
          music.source.rows
            .map(({ t }) => (id === 'format' ? t.format.toUpperCase() : t.genre || ''))
            .filter(Boolean)
        )
      ]
        .sort()
        .map((v) => [v, v])
    return { genre: values('genre'), format: values('format') }
  }, [music.source.rows])
  const fields = criteria(en)
  return (
    <>
      <div className="music-fields music-choices">
        {fields
          .filter(([, , opts]) => opts)
          .map(([id, name, opts]) => {
            const options = id === 'format' || id === 'genre' ? choices[id] : opts!
            const value = draft[id] || ''
            return (
              <label key={id}>
                {name}
                <select
                  name={id}
                  data-tip={options.find(([k]) => k === value)?.[1] || String(value || (en ? 'All' : '全部'))}
                  value={value}
                  onChange={(e) => update({ ...draft, [id]: e.target.value })}
                >
                  <option value="">{en ? 'All' : '全部'}</option>
                  {value && !options.some(([k]) => k === value) && <option value={value}>{value}</option>}
                  {options.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            )
          })}
      </div>
      <div className="music-fields music-ranges">
        {fields
          .filter(([, , opts]) => !opts)
          .map(([id, name]) => (
            <MusicNumber
              key={id}
              en={en}
              name={id}
              label={name}
              validation={validation}
              value={draft[id] ?? ''}
              change={(v) => update({ ...draft, [id]: v })}
            />
          ))}
      </div>
    </>
  )
}
export function Filters({ music, en, reset }: MusicProps) {
  const [draft, update] = useState<MusicFilter>(music.conditions)
  const validation = useMusicValidation(en)
  const count = Object.values(draft).filter(Boolean).length
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!validation.check(e.currentTarget)) return
        music.setConditions(draft)
        reset()
        music.show('')
      }}
    >
      <ListViewport en={en} className="music-body">
        <FilterFields music={music} en={en} draft={draft} update={update} validation={validation} />
      </ListViewport>
      <div className="music-end">
        <small className="music-foot-note">
          {count ? (en ? count + ' active' : '已选 ' + count + ' 项') : en ? 'No filters' : '未设筛选条件'}
        </small>
        <button
          type="button"
          className="pill"
          onClick={() => {
            update({})
            validation.clear()
          }}
        >
          <Icon name="clearFilters" size={15} />
          {en ? 'Reset' : '重置'}
        </button>
        <button className="pill primary"><Icon name="filterApply" size={15} />{en ? 'Apply filters' : '应用筛选'}</button>
      </div>
    </form>
  )
}
