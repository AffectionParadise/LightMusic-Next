import { Icon as ControlIcon } from '../../ui/Controls'
import { FieldClear } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, LoaderCircle, Search, type LucideIcon } from 'lucide-react'
import type { PodcastCommand } from '../../../../shared/podcast'
import type { HomeCommand } from '../../../../shared/home'
import { Btn } from '../../ui/Btn'
import { useDialogFocus } from '../../ui/Popups'
import { MediaLandscape } from './MediaLandscape'
import './mediaDialog.css'

// 表单错误显示在操作旁，下载沿用应用的成功和失败提示。
export function useMediaTask(en: boolean, busy = false) {
  const running = useRef(false)
  const cancelled = useRef(false)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const working = busy || !!pending
  // 短暂的本地变化和快速翻页不应移动指针下的列表。
  useEffect(() => {
    if (!working) {
      setWaiting(false)
      return
    }
    const timer = window.setTimeout(() => setWaiting(true), 200)
    return () => window.clearTimeout(timer)
  }, [working])
  const clear = () => setError('')
  async function run(command: PodcastCommand | HomeCommand, status: string, done?: () => void) {
    if (busy || running.current) return
    running.current = true
    cancelled.current = false
    clear()
    setPending(status)
    try {
      const message = await window.light.send(command)
      if (cancelled.current) return
      if (message) setError(message)
      else done?.()
    } catch {
      // 取消既可能返回错误文本，也可能令原调用拒绝，两条路径都不能重新弹出错误。
      if (!cancelled.current) setError(en ? 'Could not complete the request. Try again.' : '操作未完成，请重试。')
    } finally {
      running.current = false
      setPending('')
    }
  }
  return {
    busy: working,
    waiting: working && waiting,
    error,
    pending,
    clear,
    run,
    cancel: () => {
      cancelled.current = true
    }
  }
}

type MediaProps = {
  en: boolean
  title: string
  icon: LucideIcon | 'podcast'
  choices: [LucideIcon, string][]
  active: number
  choose: (index: number) => void
  close: () => void
  task: ReturnType<typeof useMediaTask>
  children: ReactNode
}

export function MediaFeedback({
  en,
  task,
  cancel
}: Pick<MediaProps, 'en' | 'task'> & { cancel: () => void }) {
  return (
    <>
      <Reveal className="hub-feedback">
        {task.waiting && (
          <div role="status" className="hub-notice">
            <LoaderCircle className="hub-spinner" size={16} aria-hidden="true" />
            {task.pending || (en ? 'Working…' : '处理中…')}
            <button
              onClick={() => {
                task.cancel()
                cancel()
              }}
            >
              <ControlIcon name="processingStop" size={15} />
              {en ? 'Cancel' : '取消'}
            </button>
          </div>
        )}
      </Reveal>
      <Reveal className="hub-feedback">
        {task.error && (
          <div role="alert" className="hub-notice">
            <CircleAlert size={16} aria-hidden="true" />
            {task.error}
            <button aria-label={en ? 'Dismiss error' : '关闭提示'} onClick={task.clear}>
              <ControlIcon name="close" />
            </button>
          </div>
        )}
      </Reveal>
    </>
  )
}

export function MediaDialog({
  en,
  title,
  icon: Icon,
  choices,
  active,
  choose,
  close,
  task,
  children
}: MediaProps) {
  // 翻译和协议名都会变化，焦点约束与导航节点按固定入口保持身份。
  const ref = useDialogFocus<HTMLElement>('media', 'header button:has([data-icon="menu"])')
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.closest('[inert]')) return
    const focused = document.activeElement
    if (focused !== document.body && !(focused?.closest('.hub-feedback[inert]') && dialog.contains(focused))) return
    // 返回连接页、请求结束或关闭提示时，原按钮可能已卸载。只接回丢失的焦点。
    const notice = task.error ? 'alert' : task.waiting ? 'status' : ''
    const action = notice && dialog.querySelector<HTMLButtonElement>(`[role="${notice}"].hub-notice button`)
    if (action) action.focus()
    else if (!task.busy) dialog.querySelector<HTMLButtonElement>('.hub-nav [aria-pressed="true"]')?.focus()
  }, [ref, active, task.error, task.waiting, task.busy])
  return (
    <div
      className="backdrop media-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        ref={ref}
        aria-label={title}
        className="dialog media-hub"
      >
        <div className="hub-header">
          <h2>
            {typeof Icon === 'string' ? <ControlIcon name={Icon} /> : <Icon aria-hidden="true" />}
            {title}
          </h2>
          <div className="page-tabs hub-nav" role="group" aria-label={title} onKeyDown={moveTabFocus}>
            <SlidingMark />
            {choices.map(([Symbol, name], index) => (
              <button
                key={index}
                aria-pressed={active === index}
                disabled={task.busy && active !== index}
                onClick={() => {
                  if (active === index) return
                  task.clear()
                  choose(index)
                }}
              >
                <Symbol aria-hidden="true" />
                {name}
              </button>
            ))}
          </div>
          <Btn title={en ? 'Close' : '关闭'} click={close}>
            <ControlIcon name="close" />
          </Btn>
        </div>
        {children}
      </section>
    </div>
  )
}

export function MediaIntro({
  homeAction,
  children,
  caption,
  hint,
  icon: Icon
}: {
  homeAction?: ReactNode
  caption: string
  hint: string
  icon: LucideIcon
  children: ReactNode
}) {
  const home = Boolean(homeAction)
  const viewport = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const view = viewport.current
    if (!view) return
    const form = view.querySelector<HTMLElement>('.hub-form')!
    // 双栏和单栏的滚动容器不同。只在焦点进入或尺寸改变时校正，避免打断手动滚动。
    const reveal = () => {
      const field = document.activeElement
      if (!field || !form.contains(field)) return
      const target = field.closest('.hub-input, .hub-remember, .hub-notice') ?? field
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(view)
    observer.observe(form)
    form.addEventListener('focusin', reveal)
    return () => {
      observer.disconnect()
      form.removeEventListener('focusin', reveal)
    }
  }, [])
  const content = (
    <>
      <div className="hub-poster">
        <MediaLandscape home={home} />
        <div>
          <strong>
            <Icon size={18} aria-hidden="true" />
            {caption}
          </strong>
          {hint}
        </div>
      </div>
      <div className={home ? 'hub-form scroll' : 'hub-form'}>{children}</div>
    </>
  )
  if (!home) return <div className="hub-intro scroll">{content}</div>
  return (
    <div className="hub-intro hub-connect">
      <div className="hub-connect-scroll scroll" ref={viewport}>{content}</div>
      {homeAction}
    </div>
  )
}

export function MediaSearch({
  en,
  value,
  label,
  edit,
  reset
}: {
  en: boolean
  value: string
  label: string
  edit: (value: string) => void
  reset?: () => void
}) {
  return (
    <div className="hub-input">
      <Search aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={240}
        value={value}
        onChange={(e) => edit(e.target.value)}
      />
      <FieldClear
        visible={!!value}
        label={en ? 'Clear search' : '清空搜索'}
        onClear={() => {
          edit('')
          reset?.()
        }}
      />
    </div>
  )
}

export function MediaEmpty({
  icon: Icon,
  title,
  children
}: {
  icon: LucideIcon
  title: string
  children?: ReactNode
}) {
  return (
    <div className="hub-empty">
      <Icon aria-hidden="true" size={34} strokeWidth={1.5} />
      <h3>{title}</h3>
      {children}
    </div>
  )
}
