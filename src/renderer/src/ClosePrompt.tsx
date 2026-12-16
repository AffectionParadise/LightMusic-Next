import { useState } from 'react'
import { Check, PanelBottomClose, PictureInPicture2, Power, X } from 'lucide-react'
import { useDialogFocus } from './Popups'
import type { Shared } from './App'
import './closePrompt.css'

export function ClosePrompt({
  en,
  tray,
  send,
  cancel
}: Pick<Shared, 'send' | 'en'> & { tray: boolean; cancel: () => void }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const dialog = useDialogFocus<HTMLElement>('closePrompt')
  const choices = [
    [
      'hide',
      PanelBottomClose,
      cn('隐藏到托盘', 'Hide to tray'),
      cn('在后台继续播放，可从托盘恢复窗口。', 'Keep playing in the background. Reopen from the tray.')
    ],
    [
      'mini',
      PictureInPicture2,
      cn('切换到迷你模式', 'Switch to mini player'),
      cn('保留播放控制，让窗口少占一些空间。', 'Keep playback controls in a smaller window.')
    ],
    [
      'exit',
      Power,
      cn('退出应用', 'Quit LightMusic'),
      cn('停止播放并关闭所有窗口。', 'Stop playback and close all windows.')
    ]
  ] as const
  const [action, select] = useState<(typeof choices)[number][0]>(tray ? 'hide' : 'mini')
  const [remember, setRemember] = useState(false)
  const title = cn('关闭主窗口', 'Close the main window')
  return (
    <div
      className="backdrop close-prompt"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cancel()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          cancel()
        }
      }}
    >
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={dialog}
      >
        <div className="row">
          <h2 className="grow">{title}</h2>
          <button className="btn" aria-label={cn('取消', 'Cancel')} onClick={cancel}>
            <X size={19} />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            cancel()
            send({ type: 'closeChoice', action, remember })
          }}
        >
          <div className="exit-choices" role="radiogroup" aria-label={title}>
            {choices.map(([id, Icon, label, hint]) =>
              id === 'hide' && !tray ? null : (
                <label key={id}>
                  <input
                    type="radio"
                    name="window-close"
                    value={id}
                    checked={id === action}
                    onChange={() => select(id)}
                  />
                  <Icon size={21} />
                  <span>
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </span>
                  <i>{action === id && <Check size={14} />}</i>
                </label>
              )
            )}
          </div>
          <label className="remember-close">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            {cn('记住选择，下次不再询问', 'Remember my choice')}
          </label>
          <p>
            {cn(
              '可在「设置 → 常规 → 关闭主窗口」中更改。',
              'Change this in Settings → General → On close.'
            )}
          </p>
          <div className="end">
            <button type="button" className="pill" onClick={cancel}>
              {cn('取消', 'Cancel')}
            </button>
            <button className={'pill primary' + (action === 'exit' ? ' quit-app' : '')} type="submit">
              {choices.find((c) => c[0] === action)?.[2]}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
