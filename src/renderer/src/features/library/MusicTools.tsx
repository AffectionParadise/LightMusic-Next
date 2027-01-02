import { type ReactNode, useState, useEffect } from 'react'
import { useDialogFocus, MenuButton, Layer } from '../../ui/Popups'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { type MusicProps, Filters } from './MusicFilters'
import { shuffledIds, musicBytes } from '../../../../core/localMusic'
import { ListFilter, Columns3 } from 'lucide-react'
import type { ImportOptions, ImportState } from '../../../../shared/localLibrary'
import { useMusicValidation, MusicNumber } from './MusicFields'
import { Reveal } from '../../ui/Disclosure'
import { BusyIcon } from '../../ui/BusyIcon'
import { LayoutForm } from './MusicLayoutForm'
import { ListViewport } from '../../ui/ListViewport'
import './music.css'
export { type MusicProps, criteria, MusicChips, FilterFields } from './MusicFilters'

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
          {cls === 'music-smart-dialog' && <span className="list-return-slot" aria-hidden />}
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
function FolderImport({ music, en, send, s }: MusicProps) {
  const [draft, update] = useState<ImportOptions>({
    recursive: s.prefs.recursive,
    minimum: s.prefs.minimum,
    audioOnly: s.prefs.newFolderAudioOnly,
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
