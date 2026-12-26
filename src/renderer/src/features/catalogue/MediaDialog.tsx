import { Icon as ControlIcon } from '../../ui/Controls'
import { FieldClear } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, LoaderCircle, Search, type LucideIcon } from 'lucide-react'
import type { PodcastCommand } from '../../../../shared/podcast'
import type { HomeCommand } from '../../../../shared/home'
import { Btn } from '../../ui/Btn'
import { useDialogFocus } from '../../ui/Popups'
import { MediaLandscape } from './MediaLandscape'
import './mediaDialog.css'

// Keep form errors next to the action. Downloads use the app's regular success/error toasts.
export function useMediaTask(en: boolean, busy = false) {
  const running = useRef(false)
  const cancelled = useRef(false)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const working = busy || !!pending
  // Short local changes and quick page loads should not shift the list under the pointer.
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
      setError(en ? 'Could not complete the request. Try again.' : '操作未完成，请重试。')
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
  cancel?: () => void
  children: ReactNode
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
  cancel,
  children
}: MediaProps) {
  const ref = useDialogFocus<HTMLElement>(
    'media',
    'header button[data-tip="' + (en ? 'Main menu' : '主菜单') + '"]'
  )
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
                key={name}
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
        <Reveal className="hub-feedback">
          {task.waiting && (
            <div role="status" className="hub-notice">
              <LoaderCircle className="hub-spinner" size={16} aria-hidden="true" />
              {task.pending || (en ? 'Working…' : '处理中…')}
              {cancel && (
                <button
                  onClick={() => {
                    task.cancel()
                    cancel()
                  }}
                >
                  <ControlIcon name="processingStop" size={15} />
                  {en ? 'Cancel' : '取消'}
                </button>
              )}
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
        {children}
      </section>
    </div>
  )
}

export function MediaIntro({
  home = false,
  children,
  caption,
  hint,
  icon: Icon
}: {
  home?: boolean
  caption: string
  hint: string
  icon: LucideIcon
  children: ReactNode
}) {
  return (
    <div className={home ? 'hub-intro scroll hub-connect' : 'hub-intro scroll'}>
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
      <div className="hub-form">{children}</div>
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
