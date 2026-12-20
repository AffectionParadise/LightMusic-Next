import { openModal, closeModal } from './modalMotion'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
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
  ListMinus,
  ListMusic,
  PanelTopClose,
  Radio,
  RotateCw,
  Settings2,
  Trash2,
  X,
  XCircle
} from 'lucide-react'
import type { Decision, DecisionAnswer } from '../../../shared/decision'
import { describeBytes } from '../../../shared/download'
import './decision.css'

const symbols = {
  download: ListMinus,
  trash: Trash2,
  playlist: ListMusic,
  edit: FilePenLine,
  backup: ArchiveRestore,
  update: ArrowDownToLine,
  warning: CircleAlert,
  retry: RotateCw,
  cancel: XCircle,
  close: PanelTopClose,
  link: Link2,
  audio: Radio,
  settings: Settings2,
  remove: Trash2
}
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
  const [withLyrics, setLyrics] = useState(false)
  const [withInferred, setInferred] = useState(false)
  const linked = spec.lyrics?.filter((f) => !f.inferred) || []
  const inferred = spec.lyrics?.filter((f) => f.inferred) || []
  const offerLyrics = trash || kind === 'trash'
  const offerInferred = offerLyrics && (!linked.length || withLyrics) && inferred.length > 0
  const answer: DecisionAnswer =
    offerInferred && withInferred
      ? 'trashAllLyrics'
      : offerLyrics && withLyrics && linked.length
        ? 'trashLyrics'
        : trash
          ? 'trash'
          : spec.includeDesigns && !includeDesigns
            ? 'skipDesigns'
            : 'confirm'
  const [limit, show] = useState(50)
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const Icon = trash ? Trash2 : symbols[kind]
  const ConfirmIcon = trash || kind === 'trash' || kind === 'remove'
    ? Trash2
    : kind === 'download' || kind === 'cancel' || kind === 'retry' || kind === 'link'
      ? symbols[kind]
      : Check
  const CancelIcon = !confirm ? Check : kind === 'update' ? Clock : kind === 'cancel' ? ArrowDownToLine : X
  const danger = trash || spec.danger
  const cancel = () => finish('cancel')
  useLayoutEffect(() => {
    const node = dialog.current!
    openModal(node)
    safe.current?.focus({ preventScroll: true })
    return () => closeModal(node)
  }, [])
  const fileLabel = files?.count
    ? tr(
        files.count +
          ' 个文件 · ' +
          describeBytes(files.bytes) +
          (spec.lyrics?.length ? '，可另选附带歌词' : '，保留其他文件'),
        files.count +
          (files.count === 1 ? ' file' : ' files') +
          ' · ' +
          describeBytes(files.bytes) +
          (spec.lyrics?.length ? '. Companion lyrics are optional.' : '. Keep other files.')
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
          <ul>
            {entries.map((item) => (
              <li dir="auto" key={item.path} data-tip={item.path}>
                {prefix && item.path.startsWith(prefix) ? item.path.slice(prefix.length) : item.path}
              </li>
            ))}
          </ul>
        </details>
      </div>
    )
  }
  return (
    <dialog
      ref={dialog}
      className={kind === 'close' ? 'decision close-prompt' : 'decision'}
      data-kind={kind}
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
      <div className="decision-card">
        <div className="decision-top">
          <span className="decision-mark">
            <Icon aria-hidden size={22} />
          </span>
          <h2 id="decision-title">{title}</h2>
          <button
            type="button"
            className="decision-close"
            aria-label={tr('关闭', 'Close')}
            onClick={cancel}
          >
            <X />
          </button>
        </div>
        <div className="decision-body">
          <p id="decision-description">
            {kind === 'backup' && !danger && description.includes('\n')
              ? description.split('\n').map((line, i) => <span key={i}>{line}</span>)
              : description}
          </p>
          {children}
          {!!items?.length && (
            <ul className="decision-items" aria-label={tr('涉及的项目', 'Affected items')} tabIndex={0}>
              {items.slice(0, limit).map(({ title, detail, reason, badge }, i) => (
                <li key={i}>
                  {kind === 'playlist' ? (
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
            </ul>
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
                    setLyrics(false)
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
          {offerLyrics && linked.length > 0 && lyricOption(false)}
          {offerInferred && lyricOption(true)}
        </div>
        <div className="decision-actions">
          <button ref={safe} type="button" data-answer="cancel" onClick={cancel}>
            <CancelIcon size={15} aria-hidden="true" className="action-symbol" />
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
      </div>
    </dialog>
  )
}
