import { ListViewport } from './ListViewport'
import { openModal, closeModal } from './modalMotion'
import { Reveal, useDisclosureViewport } from './Disclosure'
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArchiveRestore,
  ArrowDownToLine,
  Check,
  ChevronDown,
  CircleAlert,
  Clock,
  FilePenLine,
  FileText,
  FolderOpen,
  Link2,
  ListMusic,
  PanelTopClose,
  Radio,
  RotateCw,
  Settings2,
  Trash2,
  XCircle
} from 'lucide-react'
import type { Decision, DecisionAnswer } from '../../../shared/decision'
import type { ReleaseInfo } from '../../../shared/update'
import { describeBytes } from '../../../shared/download'
import { Icon as ControlIcon } from './Controls'
import './decision.css'
import './releaseNotes.css'

export const ReleaseNotes = lazy(async () => {
  try {
    return await import('./ReleaseNotes')
  } catch {
    // 渲染资源块缺失不能阻止用户更新应用。
    return { default: ({ notes }: ReleaseInfo) => <p>{notes}</p> }
  }
})

function RemoveRecords({ size, className }: { size: number; className?: string }) {
  return <ControlIcon name="listRemove" size={size} cls={className} />
}

const symbols = {
  download: ({ size, className }: { size: number; className?: string }) => (
    <ControlIcon name="downloadRemove" size={size} cls={className} />
  ),
  trash: ({ size, className }: { size: number; className?: string }) => (
    <ControlIcon name="remove" size={size} cls={className} />
  ),
  playlist: ListMusic,
  edit: FilePenLine,
  backup: ArchiveRestore,
  update: ArrowDownToLine,
  install: RotateCw,
  warning: CircleAlert,
  retry: RotateCw,
  cancel: XCircle,
  close: PanelTopClose,
  link: Link2,
  audio: Radio,
  settings: Settings2,
  remove: RemoveRecords
}
import { fileBit } from '../../../shared/decision'
type Prompt = { token: string; decision: Decision; reply: (answer: DecisionAnswer) => void }
let enqueue: ((item: Prompt) => void) | undefined

export function askUser(decision: Decision) {
  return new Promise<DecisionAnswer>((reply) => {
    if (!enqueue) return reply('cancel')
    enqueue({ token: crypto.randomUUID(), decision, reply })
  })
}

export function DecisionHost({ en, paused }: { en: boolean; paused: boolean }) {
  const [current, setCurrent] = useState<Prompt>()
  const queue = useRef<Prompt[]>([])
  useLayoutEffect(() => {
    const pending = queue.current
    enqueue = (item) => {
      if (pending.some((p) => p.token === item.token)) return
      pending.push(item)
      setCurrent(pending[0])
    }
    const stop = window.light.onDecision(({ token, decision }) => {
      if (decision)
        enqueue?.({ token, decision, reply: (answer) => window.light.answerDecision(token, answer) })
      else {
        const i = pending.findIndex((p) => p.token === token)
        if (i >= 0) pending.splice(i, 1)
        setCurrent(pending[0])
      }
    })
    return () => {
      stop()
      enqueue = undefined
      for (const p of pending.splice(0)) p.reply('cancel')
    }
  }, [])
  if (!current || paused) return null
  return (
    <DecisionDialog
      key={current.token}
      en={en}
      spec={current.decision}
      finish={(answer) => {
        if (queue.current[0] !== current) return
        queue.current.shift()
        setCurrent(queue.current[0])
        current.reply(answer)
      }}
    />
  )
}

type Props = { spec: Decision; en: boolean; finish: (answer: DecisionAnswer) => void; children?: ReactNode }
export function DecisionDialog({ spec, en, finish, children }: Props) {
  const { items, files, kind, title, description, confirm } = spec
  const dialog = useRef<HTMLDialogElement>(null)
  const safe = useRef<HTMLButtonElement>(null)
  const [includeDesigns, setDesigns] = useState(true)
  const [trash, choose] = useState(false)
  const [mask,setMask]=useState(0)
  const [withInferred,setInferred]=useState(false)
  const linked=spec.lyrics?.filter(f=>!f.inferred&&fileBit(f)!==8)||[]
  const covers=spec.lyrics?.filter(f=>!f.inferred&&fileBit(f)===8)||[]
  const inferred=spec.lyrics?.filter(f=>f.inferred)||[]
  const available=linked.reduce((all,f)=>all|fileBit(f),0)
  const withLyrics=!!available&&(mask&7)===available
  const setLyrics=(on:boolean)=>setMask((mask&8)|(on?available:0))
  const offerLyrics=trash||kind==='trash'
  const offerInferred=offerLyrics&&(!linked.length||withLyrics)&&inferred.length>0
  const selectedMask=offerLyrics?mask|(offerInferred&&withInferred?16:0):0
  const extras=spec.lyrics?.filter(f=>selectedMask&(f.inferred?16:fileBit(f)))||[]
  const answer:DecisionAnswer=selectedMask?
    selectedMask===(available|16)?'trashAllLyrics':selectedMask===available?'trashLyrics':`companions:${selectedMask}`:
    trash?'trash':spec.includeDesigns&&!includeDesigns?'skipDesigns':'confirm'
  const [limit, show] = useState(50)
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const Icon = trash ? symbols.trash : kind === 'remove' && spec.danger ? Trash2 : symbols[kind]
  const updating = kind === 'update' || kind === 'install'
  const release = updating ? spec.release : undefined
  const ConfirmIcon =
    updating || ['trash', 'remove', 'download', 'cancel', 'retry', 'link'].includes(kind) ? Icon : Check
  const CancelIcon = !confirm ? Check : updating ? Clock : kind === 'cancel' ? ArrowDownToLine : null
  const danger = trash || spec.danger
  const cancel = () => finish('cancel')
  useLayoutEffect(() => {
    const node = dialog.current!
    openModal(node)
    // 多行页脚可能需要滚动才能显示安全选项。
    safe.current?.focus()
    return () => closeModal(node)
  }, [])
  const body = useRef<HTMLDivElement>(null)
  const hasFileOptions = !!files || (kind === 'trash' && !!spec.lyrics?.length)
  useDisclosureViewport(body, hasFileOptions ? 'files' : undefined)
  const fileLabel = files?.count
    ? tr(
        files.count +
          ' 个文件 · ' +
          describeBytes(files.bytes) +
          (spec.lyrics?.length ? '，可另选附属文件' : '，保留其他文件'),
        files.count +
          (files.count === 1 ? ' file' : ' files') +
          ' · ' +
          describeBytes(files.bytes) +
          (spec.lyrics?.length ? '. Companion files are optional.' : '. Keep other files.')
      )
    : tr('没有可安全移除的下载文件', 'No verified files to move')
  const lyricOption = (legacy: boolean) => {
    const entries = legacy ? inferred : linked
    const parent = items?.length === 1 ? items[0].detail : undefined
    const prefix = parent?.slice(0, Math.max(parent.lastIndexOf('/'), parent.lastIndexOf('\\')) + 1)
    const label = legacy
      ? tr('也移除旧记录旁的同名歌词', 'Include other lyrics found by name')
      : tr('一并移除歌词', 'Also move companion lyrics to trash')
    return (
      <div className="decision-lyrics">
        <label>
          <input
            type="checkbox"
            aria-label={label}
            checked={legacy ? withInferred : withLyrics}
            onChange={(e) => {
              if (legacy) setInferred(e.target.checked)
              else {
                setLyrics(e.target.checked)
                setInferred(false)
              }
            }}
          />
          <strong>{label}</strong>
        </label>
        {!legacy&&[1,2,4].filter(bit=>available&bit).length>1&&<div className="decision-companion-grid">{([1,2,4] as const).map(bit=>available&bit?<label key={bit}>
         <input type="checkbox" checked={!!(mask&bit)} onChange={()=>{setMask(mask^bit);setInferred(false)}}/>
         {{1:tr('原文','Original'),2:tr('翻译','Translation'),4:tr('音译','Romanization')}[bit]} · {linked.filter(f=>fileBit(f)===bit).length}
        </label>:null)}</div>}
        {legacy && (
          <small>
            {tr(
              '旧记录未标明这些文件的来源，请先核对路径。',
              'These older records do not verify ownership. Check the paths first.'
            )}
          </small>
        )}
        <details open={legacy}>
          <summary>
            {tr('查看 ' + entries.length + ' 份歌词', 'Review lyric files (' + entries.length + ')')}
            {' · '}
            {describeBytes(entries.reduce((sum, item) => sum + item.bytes, 0))}
          </summary>
          <ListViewport as="ul" en={en}>
            {entries.map((item) => (
              <li dir="auto" key={item.path} data-tip={item.path}>
                {prefix && item.path.startsWith(prefix) ? item.path.slice(prefix.length) : item.path}
              </li>
            ))}
          </ListViewport>
        </details>
      </div>
    )
  }
  return (
    <dialog
      ref={dialog}
      className={kind === 'close' ? 'decision close-prompt' : 'decision'}
      data-kind={kind}
      data-file-options={hasFileOptions || undefined}
      data-release={release ? '' : undefined}
      data-danger={!!danger}
      aria-modal="true"
      aria-labelledby="decision-title"
      aria-describedby="decision-description"
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          cancel()
        }
      }}
      onDrop={(e) => {
        e.stopPropagation()
        e.preventDefault()
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) cancel()
      }}
    >
      <div className="decision-card" data-modal-scroll>
        <div className="decision-top">
          <span className="decision-mark">
            <Icon aria-hidden size={22} />
          </span>
          {release ? (
            <div className="release-title">
              <span>
                {kind === 'install' ? tr('可以安装', 'Ready to install') : tr('发现新版本', 'Update available')}
                {release.channel === 'preview' && tr(' · 测试版', ' · Preview')}
                {' · '}
                {describeBytes(release.size)}
              </span>
              <h2 id="decision-title">{title}</h2>
            </div>
          ) : (
            <h2 id="decision-title">{title}</h2>
          )}
          <button
            type="button"
            className="decision-close"
            aria-label={tr('关闭', 'Close')}
            onClick={cancel}
          >
            <ControlIcon name="close" />
          </button>
        </div>
        {release && (
          <p id="decision-description" className="release-hint">{description}</p>
        )}
        <div className="decision-body" ref={body} data-modal-scroll hidden={!!release && !release.notes}>
          {release && release.notes && (
            <ListViewport as="article" en={en} className="release-notes" data-modal-scroll aria-label={tr('更新说明', 'Release notes')} tabIndex={0}>
              <Suspense fallback={<p>{tr('正在加载更新说明…', 'Loading release notes…')}</p>}>
                <ReleaseNotes {...release} />
              </Suspense>
            </ListViewport>
          )}
          {!release && (
            <p id="decision-description">
              {kind === 'backup' && !danger && description.includes('\n')
                ? description.split('\n').map((line, i) => <span key={i}>{line}</span>)
                : description}
            </p>
          )}
          {children}
          {!!items?.length && (
            <ListViewport as="ul" en={en} className="decision-items" data-modal-scroll aria-label={tr('涉及的项目', 'Affected items')} tabIndex={0}>
              {items.slice(0, limit).map(({ title, detail, reason, badge }, i) => (
                <li key={i}>
                  {kind === 'settings' ? (
                    <Settings2 size={16} aria-hidden="true" />
                  ) : kind === 'playlist' ? (
                    <ListMusic size={17} />
                  ) : detail ? (
                    <FolderOpen size={17} />
                  ) : (
                    <FileText size={16} />
                  )}
                  <div>
                    <strong dir="auto">{title}</strong>
                    {detail && <span dir="auto">{detail}</span>}
                    {reason && <small>{reason}</small>}
                  </div>
                  {badge && <span className="decision-badge">{badge}</span>}
                </li>
              ))}
              {items.length > limit && (
                <li>
                  <button type="button" onClick={() => show(limit + 50)}>
                    <ChevronDown size={15} aria-hidden="true" className="action-symbol" />
                    {tr(
                      '显示更多（剩余 ' + (items.length - limit) + ' 项）',
                      'Show more (' + (items.length - limit) + ' left)'
                    )}
                  </button>
                </li>
              )}
            </ListViewport>
          )}
          {spec.includeDesigns && (
            <label className="decision-designs">
              <input
                type="checkbox"
                checked={includeDesigns}
                onChange={(e) => setDesigns(e.target.checked)}
              />
              {tr(
                '完整导入时添加自定义主题和均衡器预设',
                'Include custom themes and EQ presets in full import'
              )}
            </label>
          )}
          {files && (
            <div
              className="decision-choices"
              role="radiogroup"
              aria-label={tr('文件处理方式', 'Downloaded files')}
            >
              <label>
                <input
                  type="radio"
                  name="files"
                  checked={!trash}
                  onChange={() => {
                    choose(false)
                    setMask(0)
                    setInferred(false)
                  }}
                />
                <span>
                  <strong>
                    {tr('仅移除记录', items?.length === 1 ? 'Remove record only' : 'Remove records only')}
                  </strong>
                  <small>{tr('保留磁盘上的所有文件', 'Keep all files on disk')}</small>
                </span>
              </label>
              <label>
                <input
                  type="radio"
                  name="files"
                  disabled={!files.count}
                  checked={trash}
                  onChange={() => choose(true)}
                />
                <span>
                  <strong>
                    {tr(
                      '同时将文件移到回收站',
                      files.count === 1 ? 'Also move the file to the trash' : 'Also move files to the trash'
                    )}
                  </strong>
                  <small>{fileLabel}</small>
                </span>
              </label>
            </div>
          )}
          <Reveal>{offerLyrics && linked.length > 0 && lyricOption(false)}</Reveal>
          <Reveal>
            {offerLyrics && covers.length > 0 && (
              <div className="decision-lyrics">
                <label>
                  <input type="checkbox" checked={!!(mask & 8)} onChange={() => setMask(mask ^ 8)} />
                  <strong>
                    {tr('一并移除独立封面', 'Also move cover files to trash')} · {covers.length}
                  </strong>
                </label>
                <details>
                  <summary>{tr('查看封面路径', 'Review cover paths')}</summary>
                  <ListViewport as="ul" en={en}>
                    {covers.map((c) => (
                      <li key={c.path}>{c.path} · {describeBytes(c.bytes)}</li>
                    ))}
                  </ListViewport>
                </details>
              </div>
            )}
          </Reveal>
          <Reveal>
            {trash && files && (
              <div className="decision-total">
                {tr('预计移入回收站 ', 'Move to trash ')}
                {files.count + extras.length}
                {tr(' 个文件', ' files')} · {describeBytes(extras.reduce((n, f) => n + f.bytes, files.bytes))}
              </div>
            )}
          </Reveal>
          <Reveal>{offerInferred && lyricOption(true)}</Reveal>
        </div>
      </div>
      <div className="decision-actions" data-modal-scroll>
        {release && (
          <>
            <button type="button" onClick={() => finish('skipUpdate')}>
              {tr('跳过此版本', 'Skip this version')}
            </button>
            <button type="button" onClick={() => finish('remindUpdate')}>
              {tr('明天提醒', 'Remind tomorrow')}
            </button>
          </>
        )}
        <button ref={safe} type="button" data-answer="cancel" onClick={cancel}>
          {CancelIcon ? <CancelIcon size={15} aria-hidden="true" className="action-symbol" /> : <ControlIcon name="cancelEdit" size={15} cls="action-symbol" />}
          {spec.cancel || (confirm ? tr('取消', 'Cancel') : tr('知道了', 'OK'))}
        </button>
        {spec.alternate && (
          <button type="button" data-answer="alternate" onClick={() => finish('alternate')}>
            <ArchiveRestore size={15} aria-hidden="true" className="action-symbol" />
            {spec.alternate}
          </button>
        )}
        {confirm && (
          <button
            type="button"
            data-answer={answer === 'skipDesigns' ? 'confirm' : answer}
            aria-live="polite"
            onClick={() => finish(answer)}
          >
            <ConfirmIcon size={15} aria-hidden="true" className="action-symbol" />
            {trash ? tr('移到回收站', 'Move to trash') : confirm}
          </button>
        )}
      </div>
    </dialog>
  )
}
