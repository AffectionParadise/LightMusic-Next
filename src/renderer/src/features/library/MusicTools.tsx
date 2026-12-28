import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { MusicNumber, useMusicValidation, type MusicValidation } from './MusicFields'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Shared } from '../../lib/appContract'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { Layer, MenuButton, useDialogFocus } from '../../ui/Popups'
import { LayoutForm } from './MusicLayoutForm'
import { Columns3, ListFilter } from 'lucide-react'
import type { MusicState } from './useMusic'
import type { ImportOptions, ImportState } from '../../../../shared/localLibrary'
import { musicBytes, shuffledIds, type MusicFilter } from '../../../../core/localMusic'
import './music.css'

export type MusicProps = Shared & {
  music: MusicState
  reset: () => void
  search: (value: string) => void
  query: string
}
export function MusicDialog({
  title,
  close,
  children,
  en,
  cls = ''
}: {
  title: string
  close: () => void
  children: ReactNode
  en: boolean
  cls?: string
}) {
  const ref = useDialogFocus<HTMLElement>('music', '.local-music .filter input')
  return (
    <div
      className="backdrop music-dialog"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) {
          if (e.currentTarget.querySelector('select:open')) return
          e.stopPropagation()
          close()
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        tabIndex={-1}
        className={'dialog ' + cls}
      >
        <div className="music-title">
          <h2>{title}</h2>
          <Btn title={en ? 'Close' : '关闭'} click={close}>
            <Icon name="close" />
          </Btn>
        </div>
        {children}
      </section>
    </div>
  )
}
export function MusicAdd({ en, music, send, open }: MusicProps) {
  const title = en ? 'Add music' : '添加音乐'
  return (
    <MenuButton
      title={title}
      cls="music-add"
      content={
        <>
          <button role="menuitem" onClick={() => send({ type: 'files', list: 'local' })}>
            <Icon name="file" />
            {en ? 'Add files' : '添加歌曲文件'}
          </button>
          <button role="menuitem" onClick={() => music.show('import')}>
            <Icon name="addFolder" />
            {en ? 'Add folder' : '添加文件夹'}
          </button>
          <button role="menuitem" onClick={() => open('settings:local')}>
            <Icon name="librarySettings" />
            {en ? 'Manage folders' : '管理音乐目录'}
          </button>
          <button role="menuitem" onClick={() => open('settings:guide-storage')}>
            <Icon name="restoreLibrary" />
            {en ? 'Import old library' : '导入旧版曲库'}
          </button>
        </>
      }
    >
      <Icon name="addMusic" />
      <span>{title}</span>
    </MenuButton>
  )
}
export function MusicActions({ music, en, send, playable }: MusicProps & { playable: () => string[] }) {
  return (
    <>
      <Btn
        title={en ? 'Shuffle results' : '随机播放'}
        click={() => {
          const ids = shuffledIds(playable())
          if (ids.length) send({ type: 'play', ids })
        }}
      >
        <Icon name="shufflePlay" />
      </Btn>
      <Btn
        title={en ? 'Filter music' : '筛选音乐'}
        pressed={Object.values(music.conditions).some(Boolean)}
        click={() => music.show('filter')}
      >
        <ListFilter aria-hidden="true" />
      </Btn>
      {!music.browsing && (
        <Btn title={en ? 'Table layout' : '列表布局'} click={() => music.show('layout')}>
          <Columns3 aria-hidden="true" />
        </Btn>
      )}
    </>
  )
}
export function MusicSummary({ music, en }: Pick<MusicProps, 'music' | 'en'>) {
  const { rows, bytes, albums, artists } = music.source
  return (
    <div className="music-summary">
      {rows.length.toLocaleString()} {en ? 'tracks' : '首'}
      {!!albums && (
        <span>
          {albums} {en ? 'albums' : '张专辑'}
        </span>
      )}
      {!!artists && (
        <span>
          {artists} {en ? 'artists' : '位歌手'}
        </span>
      )}
      <span>{musicBytes(bytes)}</span>
    </div>
  )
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
function Filters({ music, en, reset }: MusicProps) {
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
function FolderImport({ music, en, send, s }: MusicProps) {
  const [draft, update] = useState<ImportOptions>({
    recursive: s.prefs.recursive,
    minimum: s.prefs.minimum,
    audioOnly: false,
    register: false,
    watch: false
  })
  const [minimum, setMinimum] = useState(s.prefs.minimum ? String(s.prefs.minimum) : '')
  const validation = useMusicValidation(en)
  const tr = (a: string, b: string) => (en ? b : a)
  const check = (field: Exclude<keyof ImportOptions, 'minimum'>, text: string, note?: string) => (
    <label className="music-toggle">
      <span>
        {text}
        {note && <small>{note}</small>}
      </span>
      <input
        type="checkbox"
        aria-label={text}
        checked={draft[field]}
        disabled={field === 'watch' && !draft.register}
        onChange={(e) =>
          update({
            ...draft,
            [field]: e.target.checked,
            ...(field === 'register' && !e.target.checked ? { watch: false } : {})
          })
        }
      />
    </label>
  )
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!validation.check(e.currentTarget)) return
        music.show('')
        send({ type: 'musicImport', action: 'start', options: { ...draft, minimum: Number(minimum) } })
      }}
    >
      <div className="music-body music-import">
        <div className="music-option-group">
          {check('recursive', tr('包含子文件夹', 'Include subfolders'))}
          {check('audioOnly', tr('仅导入音频文件', 'Audio files only'))}
          <MusicNumber
            label={tr('最短时长（秒）', 'Minimum length (s)')}
            en={en}
            name="minimum"
            limit={3600}
            value={minimum}
            change={setMinimum}
            validation={validation}
          />
        </div>
        <div className="music-option-group">
          {check('register', tr('登记到常用音乐目录', 'Register selected folders'))}
          {check(
            'watch',
            tr('监听文件变化并自动更新', 'Watch for changes and update automatically'),
            draft.register
              ? tr('目录有变化时自动复扫', 'Rescan when files change.')
              : tr('先登记目录，即可开启监听', 'Register the folders to enable monitoring.')
          )}
        </div>
        <small>
          {tr(
            '扫描会跳过已忽略的文件和重复路径。取消时，列表与原文件保持不变。',
            'Excluded files and duplicate paths are skipped. Cancelling leaves your list and files unchanged.'
          )}
        </small>
      </div>
      <div className="music-end">
        <button type="button" className="pill" onClick={() => music.show('')}>
          <Icon name="cancelEdit" size={15} />
          {tr('取消', 'Cancel')}
        </button>
        <button className="pill primary">
          <Icon name="folderScan" />
          {tr('选择目录并扫描', 'Choose folders and scan')}
        </button>
      </div>
    </form>
  )
}
export function MusicPanels(props: MusicProps) {
  const { en, music, send } = props
  const [job, report] = useState<ImportState>()
  useEffect(() => {
    let live = true,
      timer: number
    async function poll() {
      try {
        const text = await window.light.send({ type: 'musicImport', action: 'status' })
        if (!live) return
        const result: ImportState = JSON.parse(text)
        report((prev) => (JSON.stringify(prev) === text ? prev : result))
        if (['picking', 'running', 'paused'].includes(result.state)) timer = window.setTimeout(poll, 300)
      } catch {
        if (live) timer = window.setTimeout(poll, 3000)
      }
    }
    void poll()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [music.panel])
  const close = () => music.show('')
  const paused = job?.state === 'paused',
    busy = paused || job?.state === 'running'
  return (
    <>
      <Reveal>
        {job && job.state !== 'idle' && job.state !== 'picking' && (
          <div className="music-progress">
            <span role="status" data-tip={job.current}>
              {busy && !paused && <BusyIcon />}
              {busy
                ? (paused ? (en ? 'Paused' : '已暂停') : en ? 'Scanning' : '扫描中') +
                  ' · ' +
                  job.scanned +
                  ' ' +
                  (job.current || '')
                : job.state === 'done'
                  ? (en ? 'Added ' : '新增 ') +
                    job.added +
                    (en ? ' · existing / skipped ' : ' · 已有或跳过 ') +
                    job.skipped +
                    (en ? ' · read errors ' : ' · 读取失败 ') +
                    job.failed
                  : job.state === 'cancelled'
                    ? en
                      ? 'Import cancelled'
                      : '导入已取消'
                    : en
                      ? 'Import failed'
                      : '导入失败'}
            </span>
            {busy ? (
              <>
                <button
                  onClick={() => {
                    send({ type: 'musicImport', action: paused ? 'resume' : 'pause' })
                    report({ ...job, state: paused ? 'running' : 'paused' })
                  }}
                >
                  <Icon name={paused ? 'importResume' : 'importPause'} size={15} />
                  {paused ? (en ? 'Resume' : '继续') : en ? 'Pause' : '暂停'}
                </button>
                <button onClick={() => send({ type: 'musicImport', action: 'cancel' })}>
                  <Icon name="importCancel" size={15} />
                  {en ? 'Cancel' : '取消'}
                </button>
              </>
            ) : (
              <>
                {!!job.issues?.length && (
                  <button onClick={() => music.show('issues')}><Icon name="importIssues" size={15} />{en ? 'Details' : '查看明细'}</button>
                )}
                {(job.failed > 0 || job.state !== 'done') && (
                  <button onClick={() => music.show('import')}><Icon name="importRetry" size={15} />{en ? 'Retry' : '重试'}</button>
                )}
                <Btn
                  title={en ? 'Dismiss' : '收起结果'}
                  click={() => {
                    send({ type: 'musicImport', action: 'dismiss' })
                    report(undefined)
                  }}
                >
                  <Icon name="close" />
                </Btn>
              </>
            )}
          </div>
        )}
      </Reveal>
      <Layer portal>
        {['layout', 'filter', 'issues', 'import'].includes(music.panel) && (
          <MusicDialog
            en={en}
            title={
              music.panel === 'layout'
                ? en
                  ? 'Table layout'
                  : '列表布局'
                : music.panel === 'filter'
                  ? en
                    ? 'Filter music'
                    : '筛选音乐'
                  : music.panel === 'issues'
                    ? en
                      ? 'Read errors'
                      : '读取失败'
                    : en
                      ? 'Add folder'
                      : '添加文件夹'
            }
            cls={'music-panel-' + music.panel}
            close={close}
          >
            {music.panel === 'layout' ? (
              <LayoutForm {...props} />
            ) : music.panel === 'filter' ? (
              <Filters {...props} />
            ) : music.panel === 'issues' ? (
              <ListViewport en={en} className="music-body">
                {job?.issues?.map((text, i) => (
                  <p key={i}>{text}</p>
                ))}
              </ListViewport>
            ) : (
              <FolderImport {...props} />
            )}
          </MusicDialog>
        )}
      </Layer>
    </>
  )
}
