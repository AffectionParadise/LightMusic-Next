import { ArrowLeftRight, CircleAlert, CircleCheck, FolderInput, Info, LoaderCircle } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Icon } from '../../ui/Controls'
import { active, entityKey, type Prefs, type Command } from '../../../../shared/model'
import { api, role } from '../../audio/audio'
import { modes } from './playerCommands'
import type { Shared, Send } from '../../lib/appContract'
import type { Guide } from '../library/useQuickStart'

const toastIcons = {
  playback: CircleAlert,
  error: CircleAlert,
  info: Info,
  success: CircleCheck,
  loading: LoaderCircle,
  import: FolderInput,
  source: ArrowLeftRight
}
export type Toast =
  | { message: string; kind: keyof typeof toastIcons; sourceId?: string; update?: boolean; shortcut?: string }
  | { message: string; kind: 'mode'; icon: (typeof modes)[number] }
export function commandToast(type: Command['type'], message: string): Toast {
  if (type === 'playDirectory' && /^(已跳过|Skipped) /.test(message)) return { message, kind: 'info' }
  switch (type) {
    case 'play':
    case 'playDirectory':
    case 'playDownload':
    case 'select':
    case 'previous':
    case 'next':
      return { message, kind: 'error' }
    case 'switchSource':
      return { message, kind: 'source' }
    case 'files':
    case 'folder':
    case 'legacy':
    case 'legacyFolder':
    case 'themeFolder':
      return { message, kind: 'import' }
    case 'clearCache':
    case 'refreshTracks':
      return { message, kind: 'success' }
    default:
      return { message, kind: 'info' }
  }
}
export function ToastIcon({ toast }: { toast: Toast }) {
  if (toast.kind === 'mode') return <Icon name={toast.icon} />
  const Symbol = toastIcons[toast.kind]
  return <Symbol size={18} />
}

type FeedbackOptions = Pick<Shared, 's' | 'en'> & {
  guide: Guide
  suspended: boolean
  expand: (full: boolean) => void
  setBrowse: (browse: boolean) => void
  toast?: Toast
  note: React.Dispatch<React.SetStateAction<Toast | undefined>>
}

export function useCommandFeedback({
  s, en, guide, suspended, expand, setBrowse, toast, note
}: FeedbackOptions) {
  const p = s.prefs
  const t = active(s)
  const cn = (a: string, b: string) => (en ? b : a)
  const requestedView = useRef<{ id: string; session: number; view: string } | undefined>(undefined)
  useEffect(() => {
    const pending = requestedView.current
    if (!pending || pending.session === s.session) return
    requestedView.current = undefined
    if (t?.id === pending.id && !t.video && !s.mini && !suspended && p.clickView === pending.view) {
      expand(true)
      setBrowse(p.clickView === 'covers')
    }
  }, [s.session])
  const send: Send = (c) => {
    // 即使两次点击发生在重新渲染前，也发送预期状态。
    if (c.type === 'like' && c.value === undefined) {
      const saved = new Set(s.lists.find((l) => l.id === 'liked')?.ids)
      c = { ...c, value: !c.ids.every((id) => saved.has(id)) }
    }
    if (c.type === 'favorite' && c.value === undefined) {
      const key = c.key
      c = { ...c, value: !s.favorites.some((e) => entityKey(e) === key) }
    }
    if (c.type === 'closeVideo') expand(false)
    const target =
      c.type === 'play'
        ? s.tracks[c.ids[c.index || 0]]
        : c.type === 'select'
          ? s.tracks[s.queue.find((e) => e.key === c.id)?.id || '']
          : undefined
    const viewRequest =
      role === 'main' &&
      target &&
      !guide.active &&
      !target.video &&
      p.clickView !== 'stay' &&
      !s.mini &&
      !suspended
        ? { id: target.id, session: s.session, view: p.clickView }
        : undefined
    if (c.type === 'play' || c.type === 'select' || c.type === 'playDirectory')
      requestedView.current = viewRequest
    const failure = target && guide.active ? guide.onPlayFailure(target.id) : undefined
    const loading: Toast | undefined =
      c.type === 'playDirectory'
        ? { message: en ? 'Loading songs…' : '正在读取目录歌曲…', kind: 'loading' }
        : c.type === 'downloadDirectory'
          ? { message: en ? 'Preparing downloads…' : '正在整理下载清单…', kind: 'loading' }
          : c.type === 'playMv' || (c.type === 'play' && target?.video)
            ? { message: en ? 'Loading video…' : '正在载入视频…', kind: 'loading' }
            : undefined
    if (loading) note(loading)
    else if (c.type === 'play') note((current) => (current?.kind === 'loading' ? undefined : current))
    void api
      .send(c)
      .then((m) => {
        if (viewRequest && requestedView.current === viewRequest) {
          if (m) requestedView.current = undefined
          else {
            // 取消队列确认也可能正常返回却未启动会话，不能把该视图用于之后的自动切歌。
            window.setTimeout(() => {
              if (requestedView.current === viewRequest) requestedView.current = undefined
            }, 1500)
          }
        }
        if (m) failure?.(m)
        if (m && target?.video && target.source === 'LZ')
          note({ message: m, kind: 'error', sourceId: target.id })
        else if (m) note(commandToast(c.type, m))
        else if (loading) note((current) => (current === loading ? undefined : current))
        else if (c.type === 'queueEdit' || c.type === 'insert' || c.type === 'append') {
          const action = c.type === 'queueEdit' ? c.action : c.type
          const message: Record<string, string> = {
            next: cn('已设为下一首', 'Playing next'),
            insert: cn('已设为下一首', 'Playing next'),
            pinLast: cn('已加到点播末尾', 'Added to requests'),
            addLast: cn('已加到点播末尾', 'Added to requests'),
            append: cn('已追加到队尾', 'Appended'),
            tail: cn('已移至队尾', 'Moved to end'),
            keep: cn('已清空待播', 'Cleared upcoming'),
            undo: cn('已撤销队列修改', 'Queue edit undone'),
            redo: cn('已重做队列修改', 'Queue edit redone')
          }
          if (message[action]) note(commandToast(c.type, message[action]))
        }
      })
      .catch(() => {
        const message = en ? 'Action failed' : '操作失败'
        failure?.(message)
        note({ message, kind: 'error' })
      })
  }
  const set = (patch: Partial<Prefs>) => send({ type: 'settings', patch })
  // 播放器保留错误以便重试，仅在新失败或新会话时再次通知。
  useEffect(() => {
    if (s.error) note({ message: s.error, kind: 'playback', sourceId: s.playbackErrorId })
    else note((current) => (current?.kind === 'playback' ? undefined : current))
  }, [s.error, s.session])
  // 每次更新事件仅提示一次，连续检查结果相同也分别处理。关于页和确认框各自反馈。
  useEffect(() => {
    const feedback = s.updateFeedback
    if (role !== 'main' || !feedback?.manual) return
    // 请求中的提示在关于页后保持挂载，即使网络尚无新事件，退出设置后也能继续显示。
    if (
      feedback.kind === 'prompt' ||
      (feedback.kind !== 'loading' && document.querySelector('.about-music:not([inert] *)'))
    ) {
      note((current) => (current && 'update' in current && current.update ? undefined : current))
      return
    }
    note({ message: s.updateMessage, kind: feedback.kind, update: true })
  }, [s.updateFeedback?.id])
  useEffect(() => {
    if (s.favoriteNotice)
      note((current) => (current && 'update' in current && current.update ? current : undefined))
  }, [s.favoriteNotice?.id])
  useEffect(() => {
    if (!toast) return
    if (toast.kind === 'loading' && toast.update) return
    const handle = setTimeout(
      () => note((current) => (current === toast ? undefined : current)),
      ('sourceId' in toast && toast.sourceId) || (toast.kind === 'error' && toast.update) ? 8000 : 3500
    )
    return () => clearTimeout(handle)
  }, [toast])
  return { send, set }
}
